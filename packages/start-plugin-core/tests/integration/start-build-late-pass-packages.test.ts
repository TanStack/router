/**
 * An installed package's module another plugin compiles to JavaScript (`.mdx`,
 * a Vue SFC) goes through the late pass by the main pass's rule: its handler
 * stays on the server.
 */
import { createRequire } from 'node:module'
import mdx from '@mdx-js/rollup'
import vue from '@vitejs/plugin-vue'
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { appManifest, installPackage } from '../package-layouts'
import type { StartBuildOptions } from '../build-harness'
import type { StartDeclaration } from '../package-layouts'

const require = createRequire(import.meta.url)

const mdxConfig = {
  viteConfig: { plugins: [{ enforce: 'pre', ...mdx() }] },
  rsbuildConfig: {
    tools: {
      rspack: {
        module: {
          rules: [
            {
              test: /\.mdx$/,
              use: [{ loader: require.resolve('@mdx-js/loader') }],
            },
          ],
        },
      },
    },
  },
} satisfies Pick<StartBuildOptions, 'viteConfig' | 'rsbuildConfig'>

function app(
  declaration: StartDeclaration,
  page: string,
  files: Record<string, string> = { 'index.js': `export {}\n` },
) {
  const kit = installPackage('npm', {
    name: 'mdx-kit',
    declaration,
    files: { 'page.mdx': page, ...files },
  })
  return {
    files: {
      ...kit.files,
      'src/entry.ts': `export * from 'mdx-kit/page.mdx'\n`,
      'src/ssr-entry.ts': `export * from 'mdx-kit/page.mdx'\n${callByIdExports}`,
    },
    symlinks: kit.symlinks,
    packageJson: appManifest([kit]),
    entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
  }
}

describe.each(startBundlers)('%s build', (bundler) => {
  test.each<StartDeclaration>(['none', 'peer'])(
    "an installed package's MDX module using a Start factory (Start declared: %s): its handler stays on the server",
    async (declaration) => {
      const build = await buildStart({
        bundler,
        ...app(
          declaration,
          `# A page

import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_PKG_HANDLER')
`,
        ),
        ...mdxConfig,
      })
      expect(build.client.where('MARK_PKG_HANDLER')).toBe('nowhere')
      expect(
        typeof (await build.client.run('return entry.fn.url')).result,
      ).toBe('string')
    },
  )

  test("a Start-declaring package's MDX module calling a renamed createServerOnlyFn: its body stays off the client", async () => {
    const build = await buildStart({
      bundler,
      ...app(
        'peer',
        `import { so } from './index.js'
export const only = so(() => 'MARK_PKG_ONLY')
`,
        {
          'index.js': `export { createServerOnlyFn as so } from '@tanstack/react-start'\n`,
        },
      ),
      ...mdxConfig,
    })
    expect(build.client.where('MARK_PKG_ONLY')).toBe('nowhere')
  })

  test("a Start-declaring package's MDX module finishing an imported builder by an optional call: the server answers it, the client has no handler", async () => {
    const build = await buildStart({
      bundler,
      ...app(
        'peer',
        `import { base } from './b.js'
export const fn = base.handler?.(async () => 'MARK_PKG_OPTIONAL')
`,
        {
          'index.js': `export {}\n`,
          'b.js': `import { createServerFn } from '@tanstack/react-start'\nexport const base = createServerFn()\n`,
        },
      ),
      ...mdxConfig,
    })
    expect(build.client.where('MARK_PKG_OPTIONAL')).toBe('nowhere')
    const url = (await build.client.run('return entry.fn.url')).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_PKG_OPTIONAL')
  })

  test("an installed package's MDX module naming no Start API is left as it is", async () => {
    const build = await buildStart({
      bundler,
      ...app('none', `# A page\n\nexport const note = 'MARK_PKG_NOTE'\n`),
      ...mdxConfig,
    })
    expect((await build.client.run('return entry.note')).result).toBe(
      'MARK_PKG_NOTE',
    )
  })
})

describe('vite build, a Vue SFC of a package that declares Start', () => {
  test('calling a renamed createServerOnlyFn: its body stays off the client', async () => {
    const kit = installPackage('npm', {
      name: 'vue-kit',
      manifest: { peerDependencies: { '@tanstack/vue-start': '*' } },
      files: {
        'index.js': `export { createServerOnlyFn as so } from '@tanstack/vue-start'\n`,
        'Comp.vue': `<template>
  <p>kit</p>
</template>

<script setup>
import { so } from './index.js'
const only = so(() => 'MARK_VUE_KIT_ONLY')
defineExpose({ only })
</script>
`,
      },
    })
    const build = await buildStart({
      bundler: 'vite',
      framework: 'vue',
      files: {
        ...kit.files,
        'src/entry.ts': `export { default as Comp } from 'vue-kit/Comp.vue'\n`,
      },
      symlinks: kit.symlinks,
      packageJson: appManifest([kit]),
      entry: 'src/entry.ts',
      viteConfig: { plugins: [vue()] },
    })
    expect(build.client.where('MARK_VUE_KIT_ONLY')).toBe('nowhere')
  })
})

test('vite build: a <script lang="ts"> block of an installed package\'s SFC is compiled as the app\'s: the same isomorphic fn implementation, the handler on the server', async () => {
  const sfc = `<script lang="ts">
import { createIsomorphicFn, createServerFn } from '@tanstack/vue-start'
export const fn = createServerFn().handler(async () => 'MARK_SFC_HANDLER')
export const color = createIsomorphicFn()
  .server(() => 'RED')
  .client(() => 'BLUE')
export default {}
</script>

<template>
  <p>color</p>
</template>
`
  const kit = installPackage('npm', {
    name: 'vue-kit',
    manifest: { peerDependencies: { '@tanstack/vue-start': '*' } },
    files: { 'index.js': `export {}\n`, 'Comp.vue': sfc },
  })
  const entry = `export { color as app, fn as appFn } from './Comp.vue'
export { color as kit, fn as kitFn } from 'vue-kit/Comp.vue'
`
  const build = await buildStart({
    bundler: 'vite',
    framework: 'vue',
    files: {
      ...kit.files,
      'src/Comp.vue': sfc,
      'src/entry.ts': entry,
      'src/ssr-entry.ts': entry,
    },
    symlinks: kit.symlinks,
    packageJson: appManifest([kit]),
    entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
    viteConfig: { plugins: [vue()] },
  })
  const colors = 'return [entry.app(), entry.kit()]'
  expect((await build.client.run(colors)).result).toEqual(['BLUE', 'BLUE'])
  expect((await build.ssr.run(colors)).result).toEqual(['RED', 'RED'])
  expect(build.client.where('MARK_SFC_HANDLER')).toBe('nowhere')
  expect(
    (
      await build.client.run(
        'return [typeof entry.appFn.url, typeof entry.kitFn.url]',
      )
    ).result,
  ).toEqual(['string', 'string'])
})

test("vite build: an installed package's file under a script-looking asset query is its text", async () => {
  const source = `import { createIsomorphicFn } from '@tanstack/vue-start'
export const color = createIsomorphicFn().client(() => 'BLUE')
`
  const note = `createIsomorphicFn().server(() => 'RED')\n`
  const kit = installPackage('npm', {
    name: 'vue-kit',
    manifest: { peerDependencies: { '@tanstack/vue-start': '*' } },
    files: { 'index.js': `export {}\n`, 'source.ts': source, 'note.txt': note },
  })
  const build = await buildStart({
    bundler: 'vite',
    framework: 'vue',
    files: {
      ...kit.files,
      'src/entry.ts': `export { default as source } from 'vue-kit/source.ts?raw'
export { default as note } from 'vue-kit/note.txt?raw&lang.ts'
`,
    },
    symlinks: kit.symlinks,
    packageJson: appManifest([kit]),
    entry: 'src/entry.ts',
    viteConfig: { plugins: [vue()] },
  })
  expect(
    (await build.client.run('return [entry.source, entry.note]')).result,
  ).toEqual([source, note])
})
