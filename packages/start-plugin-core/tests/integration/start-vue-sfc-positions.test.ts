/**
 * Refusals in a Vue SFC's `<script setup>` block are reported at their line and
 * column in the SFC (SPEC §5.7), in Vite and Rsbuild builds and dev servers;
 * the fixes the messages give build with the handler on the server only, and
 * import protection reports a denied import at its SFC position too.
 */
import vue from '@vitejs/plugin-vue'
import { pluginVue } from '@rsbuild/plugin-vue'
import { describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../file-end'
import { StartBuildError } from '../build-harness'
import { buildStart } from '../build-start'
import { clientPage, startRsbuildStartDevServer } from '../rsbuild-dev-server'
import { compileError, createStartHost } from '../regression-helpers'
import { expectViolationsAt, rejection } from '../importProtection/start-apps'
import type { StartHost } from '../regression-helpers'

const sfc = (setup: string, pre = '') => `<template>
  <p>page</p>${pre ? `\n  <pre>${pre}</pre>` : ''}
</template>

<!-- the script -->
<script setup lang="ts">
import { createServerFn } from '@tanstack/vue-start'
${setup}
defineExpose({ getX })
</script>
`

const refused: Array<{ name: string; sfc: string; at: string }> = [
  {
    name: 'a server fn built on a builder the block keeps in a const',
    sfc: sfc(`const base = createServerFn()
const label = 'page'
const getX = base.handler(async () => 'MARK_SERVER_SECRET')`),
    at: 'base.handler',
  },
  {
    name: 'a server fn reading the props',
    sfc: sfc(`const props = defineProps<{ t?: string }>()
const getX = createServerFn().handler(async () => 'MARK_SERVER_SECRET' + props.t)`),
    at: 'props.t',
  },
  {
    name: 'a factory the block returns from a getter',
    sfc: sfc(`const own = { get make() { return createServerFn } }
const getX = () => own`),
    at: 'createServerFn } }',
  },
  // A production Vite build compiles a JavaScript block into the SFC's module
  // without a source map; in development the template is handed the import too.
  {
    name: 'a server fn of a JavaScript block',
    sfc: `<template>
  <p>page</p>
</template>

<!-- the script -->
<script setup>
import { createServerFn } from '@tanstack/vue-start'
const label = 'page'
const getX = createServerFn().handler(async () => 'MARK_SERVER_SECRET')
defineExpose({ getX, label })
</script>
`,
    at: 'createServerFn().handler',
  },
]

const builders = `import { createServerFn } from '@tanstack/vue-start'
export const base = createServerFn()
export const label = 'x'
`

const refusedInDev = [
  {
    name: 'a factory a JavaScript block imports',
    sfc: `<template>
  <p>page</p>
</template>

<script setup>
import { createServerFn } from '@tanstack/vue-start'
const label = 'page'
defineExpose({ label })
</script>
`,
    at: 'createServerFn }',
  },
  {
    name: 'a builder a <script> block next to <script setup> keeps in a const',
    sfc: `<template>
  <p>page</p>
</template>

<script lang="ts">
import { createServerFn } from '@tanstack/vue-start'
const base = createServerFn()
export const getX = base.handler(async () => 'MARK_SERVER_SECRET')
</script>

<script setup lang="ts">
defineExpose({ getX })
</script>
`,
    at: 'base = createServerFn',
  },
  {
    name: 'a namespace of a module with a builder a JavaScript block imports',
    sfc: `<template>
  <p>page</p>
</template>

<script setup>
import * as builders from './builders'
const label = 'page'
defineExpose({ label })
</script>
`,
    at: 'builders from',
  },
]

const moduleSfc = (module: string, setup: string) => `<template>
  <p>page</p>
</template>

<script lang="ts">
import { createServerFn } from '@tanstack/vue-start'
${module}
</script>

<script setup lang="ts">
${setup}
defineExpose({ getX })
</script>
`

const fixes = [
  {
    name: 'one chain',
    sfc: moduleSfc(
      `export const getX = createServerFn().handler(async () => 'MARK_FIX_CHAIN')`,
      '',
    ),
    mark: 'MARK_FIX_CHAIN',
  },
  {
    name: 'the props passed in the input',
    sfc: moduleSfc(
      `export const getX0 = createServerFn()
  .validator((t?: string) => t)
  .handler(async ({ data }) => 'MARK_FIX_INPUT' + data)`,
      `const props = defineProps<{ t?: string }>()
const getX = () => getX0({ data: props.t })`,
    ),
    mark: 'MARK_FIX_INPUT',
  },
]

function expectAtRefusal(
  diagnostics: unknown,
  file: string,
  row: (typeof refused)[number],
  root?: string,
) {
  const { line, column } = diagnosticPosition(row.sfc, row.at)
  expectDiagnostic(diagnostics, {
    severity: 'error',
    file,
    root,
    position: { line, column },
  })
  for (const other of [line - 1, line + 1]) {
    expectNoDiagnostic(
      diagnostics,
      {
        severity: 'error',
        file,
        root,
        position: { line: other },
      },
      `a diagnostic at line ${other}`,
    )
  }
}

const root = `import { createRootRoute } from '@tanstack/vue-router'
export const Route = createRootRoute()
`

const build = (
  bundler: 'vite' | 'rsbuild',
  sfcs: Record<string, string>,
  sourcemap = false,
  files: Record<string, string> = {},
) =>
  buildStart({
    bundler,
    sourcemap,
    framework: 'vue',
    files: {
      ...files,
      'src/routes/__root.tsx': root,
      ...Object.fromEntries(
        Object.entries(sfcs).map(([name, text]) => [`src/${name}.vue`, text]),
      ),
      'src/entry.ts': Object.keys(sfcs)
        .map((name) => `export { default as ${name} } from './${name}.vue'\n`)
        .join(''),
    },
    entry: 'src/entry.ts',
    ...(bundler === 'vite'
      ? { viteConfig: { plugins: [vue()] } }
      : { rsbuildConfig: { plugins: [pluginVue()] } }),
  })

describe.each([
  { bundler: 'vite', sourcemap: false },
  { bundler: 'vite', sourcemap: true },
  { bundler: 'rsbuild', sourcemap: false },
  { bundler: 'rsbuild', sourcemap: true },
] as const)(
  '$bundler build, source maps $sourcemap',
  ({ bundler, sourcemap }) => {
    test.each(refused)(
      '$name fails the build at its position in the SFC',
      async (row) => {
        const error = await build(bundler, { Page: row.sfc }, sourcemap).then(
          () => expect.fail('the build succeeded'),
          (e: unknown) => e,
        )
        if (!(error instanceof StartBuildError)) {
          throw error
        }
        expectAtRefusal(error.diagnostics, 'src/Page.vue', row, error.root)
      },
    )

    test('a refused statement whose text the template shows too fails the build at no other line', async () => {
      const statement = `const getX = base.handler(async () => 'MARK_SERVER_SECRET')`
      const text = sfc(`const base = createServerFn()\n${statement}`, statement)
      const error = await build(bundler, { Page: text }, sourcemap).then(
        () => expect.fail('the build succeeded'),
        (e: unknown) => e,
      )
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      expectDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/Page.vue',
        root: error.root,
      })
      const template = diagnosticPosition(text, statement).line
      expectNoDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/Page.vue',
        root: error.root,
        position: { line: template },
      })
    })

    test('a denied import of the script fails the build at its position in the SFC', async () => {
      const text = `<template>
  <p>{{ shown }}</p>
</template>

<!-- the script -->
<script setup lang="ts">
import { ref } from 'vue'


import { secret } from './db.server'
const shown = ref(secret)
</script>
`
      const error = await rejection(
        build(bundler, { Page: text }, sourcemap, {
          'src/db.server.ts': `export const secret = 'MARK_DB'\n`,
        }),
      )
      const { line, column } = diagnosticPosition(text, "'./db.server'")
      expectViolationsAt(error, [
        { environment: 'client', use: `src/Page.vue:${line}:${column}` },
      ])
    })

    test('the fixes build, and their handlers stay on the server', async () => {
      const built = await build(
        bundler,
        Object.fromEntries(fixes.map((fix, i) => [`Fix${i}`, fix.sfc])),
        sourcemap,
      )
      for (const { mark } of fixes) {
        expect(built.client.where(mark), mark).toBe('nowhere')
      }
    })
  },
)

describe('vite dev', () => {
  let devHost: Promise<StartHost> | undefined
  const openDevHost = closeAfterAll()
  const sfcCase = async (text: string) => {
    devHost ??= openDevHost(() => createStartHost({ framework: 'vue' }))
    return (await devHost).case({
      'Page.vue': text,
      'builders.ts': builders,
      'module.ts': `export { default } from './Page.vue'\n`,
    })
  }

  test.each([...refused, ...refusedInDev])(
    '$name is refused at its position in the SFC',
    async (row) => {
      const startCase = await sfcCase(row.sfc)
      const failure = await compileError(startCase, 'client', 'Page.vue')
      expect(failure).toBeInstanceOf(Error)
      expectAtRefusal(
        [...diagnosticsOf(failure!.error), ...failure!.reported],
        startCase.file('Page.vue'),
        row,
      )
    },
  )

  test("a refusal in an installed package's SFC is at its position in the SFC", async () => {
    devHost ??= createStartHost({ framework: 'vue' })
    const row = refusedInDev[0]!
    const file = 'node_modules/kit/Page.vue'
    const startCase = await (
      await devHost
    ).case({
      [file]: row.sfc,
      'node_modules/kit/package.json': JSON.stringify({
        name: 'kit',
        version: '1.0.0',
        type: 'module',
        peerDependencies: { '@tanstack/vue-start': '*' },
      }),
      'module.ts': `export { default } from './${file}'\n`,
    })
    const failure = await compileError(startCase, 'client', file)
    expect(failure).toBeInstanceOf(Error)
    const diagnostics = [...diagnosticsOf(failure!.error), ...failure!.reported]
    expectAtRefusal(diagnostics, startCase.file(file), row)
    expect(
      diagnostics.some((d) => d.text.includes('installed package `kit`')),
    ).toBe(true)
  })

  test.each(fixes)('$name compiles', async ({ sfc: text, mark }) => {
    const startCase = await sfcCase(text)
    expect(await compileError(startCase, 'client', 'Page.vue')).toBeUndefined()
    expect(await startCase.served('Page.vue', 'client')).not.toContain(mark)
  })
})

describe('rsbuild dev', () => {
  test('each refusal is at its position in the SFC, and the fixes compile', async () => {
    const files = {
      ...Object.fromEntries(
        [...refused, ...refusedInDev].map((row, i) => [
          `src/Refused${i}.vue`,
          row.sfc,
        ]),
      ),
      ...Object.fromEntries(
        fixes.map((fix, i) => [`src/Fix${i}.vue`, fix.sfc]),
      ),
    }
    const server = await startRsbuildStartDevServer({
      ...clientPage,
      framework: 'vue',
      config: { plugins: [pluginVue()] },
      files: {
        'src/routes/__root.tsx': root,
        'src/builders.ts': builders,
        ...files,
        'src/entry.ts': `${fixes.map((_, i) => `import Fix${i} from './Fix${i}.vue'\n`).join('')}globalThis.__fixes = [${fixes.map((_, i) => `Fix${i}`).join(', ')}]
globalThis.__refused = () => [${[...refused, ...refusedInDev].map((_, i) => `import('./Refused${i}.vue')`).join(', ')}]
`,
      },
    })
    for (const [i, row] of [...refused, ...refusedInDev].entries()) {
      expectAtRefusal(
        server.diagnostics,
        `src/Refused${i}.vue`,
        row,
        server.root,
      )
    }
    for (const [i] of fixes.entries()) {
      expectNoDiagnostic(server.diagnostics, {
        severity: 'error',
        file: `src/Fix${i}.vue`,
        root: server.root,
      })
    }
  })
})
