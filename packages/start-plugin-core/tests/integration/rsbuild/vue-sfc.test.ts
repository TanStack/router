/**
 * Vue SFC script blocks on Start's Rsbuild plugin with `@rsbuild/plugin-vue`,
 * with and without vue-loader's inline match resource, built and in dev:
 * Start compiles them like any module (SPEC J4.12, G5).
 */
// Known bug: dev hands a JS `<script setup>` block's imports to the template, so a factory import is refused (KNOWN-BUGS.md, `start-vue-script-setup`).
import { pluginVue } from '@rsbuild/plugin-vue'
import { beforeAll, describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../../file-end'
import { rootRouteFile } from '../../request-probe'
import { buildStartShared, callByIdPrelude } from '../../build-harness'
import {
  clientPage,
  runInClient,
  startRsbuildStartDevServerShared,
} from '../../rsbuild-dev-server'
import type { StartBuild } from '../../build-harness'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const timeout = 120_000

const setupServerFn = (
  lang: 'js' | 'ts',
  mark: string,
) => `<script setup${lang === 'ts' ? ' lang="ts"' : ''}>
import { createServerFn } from '@tanstack/vue-start'
const fn = createServerFn().handler(async () => '${mark}')
defineExpose({ fn })
</script>

<template>
  <p>server fn</p>
</template>
`

const setupIsomorphic = (
  lang: 'js' | 'ts',
  mark: string,
) => `<script setup${lang === 'ts' ? ' lang="ts"' : ''}>
import { createIsomorphicFn } from '@tanstack/vue-start'
const iso = createIsomorphicFn()
  .server(() => '${mark}')
  .client(() => 'client implementation')
defineExpose({ iso })
</script>

<template>
  <p>isomorphic</p>
</template>
`

const files = {
  'src/routes/__root.tsx': rootRouteFile('@tanstack/vue-router'),
  'src/SetupJs.vue': setupServerFn('js', 'MARK_SETUP_JS'),
  'src/SetupTs.vue': setupServerFn('ts', 'MARK_SETUP_TS'),
  'src/IsoJs.vue': setupIsomorphic('js', 'MARK_ISO_JS'),
  'src/IsoTs.vue': setupIsomorphic('ts', 'MARK_ISO_TS'),
  'src/Plain.vue': `<script>
import { createServerFn } from '@tanstack/vue-start'
export const fn = createServerFn().handler(async () => 'MARK_PLAIN')
export default {}
</script>

<template>
  <p>plain</p>
</template>
`,
}

const mountExport = `import { createApp } from 'vue'
export const mount = (component) =>
  createApp(component).mount(document.createElement('div'))
`

const vueOptions = [
  { name: 'inline match resource', inlineMatchResource: true },
  { name: 'no inline match resource', inlineMatchResource: false },
] as const

const vuePlugin = (inlineMatchResource: boolean) =>
  pluginVue({
    vueLoaderOptions: { experimentalInlineMatchResource: inlineMatchResource },
  })

describe.each(vueOptions)('rsbuild build, $name', ({ inlineMatchResource }) => {
  let build: StartBuild
  const openBuild = closeAfterAll()
  beforeAll(async () => {
    build = await openBuild(() =>
      buildStartShared({
        bundler: 'rsbuild',
        framework: 'vue',
        files: {
          ...files,
          'src/entry.ts': `${mountExport}export { default as IsoJs } from './IsoJs.vue'
export { default as IsoTs } from './IsoTs.vue'
export { fn as plainFn } from './Plain.vue'
`,
          'src/ssr-entry.ts': `import './entry'
export { default as startServerEntry } from '@tanstack/vue-start/server-entry'
export { createClientRpc } from '@tanstack/vue-start/client-rpc'
`,
        },
        entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        rsbuildConfig: { plugins: [vuePlugin(inlineMatchResource)] },
      }),
    )
  }, timeout)

  test('a server fn a plain <script> exports keeps its handler on the server, and the client calls it by id', async () => {
    expect(build.client.where('MARK_PLAIN')).toBe('nowhere')
    expect(build.ssr.where('MARK_PLAIN')).not.toBe('nowhere')
    const url = (await build.client.run(`return entry.plainFn.url`)).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
    )
    expect(result).toBe('MARK_PLAIN')
  })

  test.each([
    { name: '<script setup>', component: 'IsoJs', mark: 'MARK_ISO_JS' },
    {
      name: '<script setup lang="ts">',
      component: 'IsoTs',
      mark: 'MARK_ISO_TS',
    },
  ])(
    'an isomorphic fn of a $name block runs its client implementation in the client',
    async ({ component, mark }) => {
      expect(build.client.where(mark)).toBe('nowhere')
      const { result } = await build.client.run(
        `return entry.mount(entry.${component}).iso()`,
      )
      expect(result).toBe('client implementation')
    },
  )
})

describe.each(vueOptions)('rsbuild dev, $name', ({ inlineMatchResource }) => {
  let server: RsbuildDevServer
  const openServer = closeAfterAll()
  beforeAll(async () => {
    server = await openServer(() =>
      startRsbuildStartDevServerShared({
        ...clientPage,
        framework: 'vue',
        config: { plugins: [vuePlugin(inlineMatchResource)] },
        files: {
          ...files,
          // The refused blocks sit behind an import the page never runs.
          'src/entry.ts': `${mountExport}import IsoTs from './IsoTs.vue'
import { fn as plainFn } from './Plain.vue'
globalThis.__vueRows = {
  mount,
  IsoTs,
  plainFn,
  refused: () => [
    import('./SetupJs.vue'),
    import('./SetupTs.vue'),
    import('./IsoJs.vue'),
  ],
}
`,
        },
      }),
    )
  }, timeout)

  const outputsWith = async (env: 'client' | 'ssr', mark: string) =>
    Object.values(await server.outputs(env)).some((code) => code.includes(mark))

  test('a server fn a plain <script> exports keeps its handler on the server, and the page calls it', async () => {
    expect(await outputsWith('client', 'MARK_PLAIN')).toBe(false)
    expect(await outputsWith('ssr', 'MARK_PLAIN')).toBe(true)
    expect(
      await runInClient(server, `return await globalThis.__vueRows.plainFn()`),
    ).toEqual({ result: 'MARK_PLAIN' })
  })

  test('an isomorphic fn of a <script setup lang="ts"> block runs its client implementation on the page', async () => {
    expect(await outputsWith('client', 'MARK_ISO_TS')).toBe(false)
    expect(
      await runInClient(
        server,
        `const rows = globalThis.__vueRows\nreturn rows.mount(rows.IsoTs).iso()`,
      ),
    ).toEqual({ result: 'client implementation' })
  })

  test.each([
    { component: 'SetupJs.vue', mark: 'MARK_SETUP_JS' },
    { component: 'IsoJs.vue', mark: 'MARK_ISO_JS' },
  ])(
    'a JavaScript <script setup> block importing a factory ($component) is refused at the import, and its server code does not reach the client',
    async ({ component, mark }) => {
      expectDiagnostic(server.diagnostics, {
        severity: 'error',
        file: `src/${component}`,
        root: server.root,
        position: { line: 2 },
      })
      expect(await outputsWith('client', mark)).toBe(false)
    },
  )
})
