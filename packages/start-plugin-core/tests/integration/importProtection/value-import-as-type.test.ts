/**
 * A value import used only as a type is an edge iff the bundler's own
 * TypeScript transform keeps it (SPEC J6.2, J6.4): Vite's oxc reads
 * `verbatimModuleSyntax` from the nearest tsconfig (`references`, `extends`),
 * Rsbuild's SWC only from `tools.swc`. Dev reports a kept import; a build
 * reports nothing (no chunk holds the mock), and the client never loads it.
 */
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  rejection,
  startProtectedDevServer,
  violationRecorder,
} from '../../importProtection/start-apps'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { importersIn } from './hosts'
import type { InlineConfig } from 'vite'
import type { RsbuildConfig } from '@rsbuild/core'

const compileTimeout = 60_000

const typesServer = `;(globalThis as any).typesLoaded = 'MARK_TYPES_LOADED'
export type Secret = { value: string }
export const secret = (): Secret => ({ value: 'MARK_SECRET' })
`
const typePosition = (target: string) => `import { secret } from '${target}'
export const typePosition = (value: typeof secret) => value
`
const base = {
  target: 'ES2022',
  module: 'ESNext',
  moduleResolution: 'Bundler',
  jsx: 'react-jsx',
}
const entryFiles = (importer: string) => ({
  'src/entry.ts': `export { typePosition } from './${importer}'\n`,
  'src/router.ts': `import './entry'
export const getRouter = () => undefined
`,
})

interface Layout {
  name: string
  files: Record<string, string>
  importer: string
  oxcKeeps: boolean
}

const layouts: Array<Layout> = [
  {
    name: 'solution-style root (stock Vite template): tsconfig.app.json has verbatimModuleSyntax',
    importer: 'src/forms/type-position.ts',
    oxcKeeps: true,
    files: {
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [
          { path: './tsconfig.app.json' },
          { path: './tsconfig.node.json' },
        ],
      }),
      'tsconfig.app.json': `{ "compilerOptions": { ${JSON.stringify(base).slice(1, -1)}, "verbatimModuleSyntax": true, /* comment */ }, "include": ["src"] }`,
      'tsconfig.node.json': JSON.stringify({
        compilerOptions: { verbatimModuleSyntax: false },
        include: ['vite.config.ts'],
      }),
    },
  },
  {
    name: 'extends a base with verbatimModuleSyntax',
    importer: 'src/forms/type-position.ts',
    oxcKeeps: true,
    files: {
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: { ...base, verbatimModuleSyntax: true },
      }),
      'tsconfig.json': JSON.stringify({
        extends: './tsconfig.base.json',
        include: ['src'],
      }),
    },
  },
  {
    name: 'no verbatimModuleSyntax',
    importer: 'src/forms/type-position.ts',
    oxcKeeps: false,
    files: {
      'tsconfig.json': JSON.stringify({
        compilerOptions: base,
        include: ['src'],
      }),
    },
  },
  {
    name: 'monorepo: the nearest tsconfig (src/pkg) says true, the root false',
    importer: 'src/pkg/type-position.ts',
    oxcKeeps: true,
    files: {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { ...base, verbatimModuleSyntax: false },
        include: ['src'],
      }),
      'src/pkg/tsconfig.json': JSON.stringify({
        extends: '../../tsconfig.json',
        compilerOptions: { verbatimModuleSyntax: true },
        include: ['.'],
      }),
    },
  },
  {
    name: 'monorepo: a directory without its own tsconfig, the root false',
    importer: 'src/forms/type-position.ts',
    oxcKeeps: false,
    files: {
      'tsconfig.json': JSON.stringify({
        compilerOptions: { ...base, verbatimModuleSyntax: false },
        include: ['src'],
      }),
      'src/pkg/tsconfig.json': JSON.stringify({
        extends: '../../tsconfig.json',
        compilerOptions: { verbatimModuleSyntax: true },
        include: ['.'],
      }),
    },
  },
]

function appOf(layout: Layout): Record<string, string> {
  const depth = layout.importer.split('/').length - 2
  const target = `${'../'.repeat(depth)}types.server`
  return {
    ...layout.files,
    'src/types.server.ts': typesServer,
    [layout.importer]: typePosition(target),
    ...entryFiles(layout.importer.slice('src/'.length).replace(/\.ts$/, '')),
  }
}

const expected = (layout: Layout, kept: boolean) => ({
  typesLoaded: null,
  reported: kept ? [layout.importer] : [],
})

const expectedBuild = (_layout: Layout) => ({
  typesLoaded: null,
  reported: [],
})

async function build(
  options: Pick<
    Parameters<typeof buildStart>[0],
    'bundler' | 'files' | 'viteConfig' | 'rsbuildConfig'
  >,
) {
  const built = await buildStart({
    ...options,
    entry: 'src/entry.ts',
    start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
  })
  const { result } = await built.client.run(
    `return globalThis.typesLoaded ?? null`,
  )
  return {
    typesLoaded: result,
    reported: importersIn(built, 'client'),
  }
}
const viteBuild = (files: Record<string, string>, viteConfig?: InlineConfig) =>
  build({ bundler: 'vite', files, viteConfig })
const rsbuildBuild = (
  files: Record<string, string>,
  rsbuildConfig?: RsbuildConfig,
) => build({ bundler: 'rsbuild', files, rsbuildConfig })

async function viteDev(
  files: Record<string, string>,
  config?: InlineConfig,
  importProtection?: Parameters<typeof violationRecorder>[0],
) {
  const recorder = violationRecorder(importProtection)
  const server = await startDevServer({
    browser: true,
    start: { importProtection: recorder.importProtection },
    files,
    config,
  })
  const { result: typesLoaded } = await runViteClient(
    server,
    '/src/router.ts',
    'return globalThis.typesLoaded ?? null',
  )
  await server.idle()
  return {
    typesLoaded,
    reported: importersIn({ root: server.root, ...recorder }, 'client'),
  }
}

/** `typesLoaded`: the denied file's marker when the client bundle holds its code. */
async function viteBundledDev(
  files: Record<string, string>,
  config?: InlineConfig,
  importProtection?: Parameters<typeof violationRecorder>[0],
) {
  const server = await startProtectedDevServer(files, importProtection, {
    router: 'src/router.ts',
    bundledDev: { entry: 'src/router.ts' },
    config,
  })
  const bundle = Object.values(await server.clientBundle()).join('\n')
  return {
    typesLoaded: bundle.includes('MARK_TYPES_LOADED')
      ? 'MARK_TYPES_LOADED'
      : null,
    reported: importersIn(server, 'client'),
  }
}

async function rsbuildDev(
  files: Record<string, string>,
  config?: RsbuildConfig,
  importProtection?: Parameters<typeof violationRecorder>[0],
) {
  const recorder = violationRecorder(importProtection)
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    browser: true,
    hmr: false,
    files,
    config,
    start: { importProtection: recorder.importProtection },
  })
  expectNoDiagnostic(server.diagnostics, { severity: 'error' })
  const { result } = await captureDiagnostics(() =>
    runInClient(server, 'return globalThis.typesLoaded ?? null'),
  )
  return {
    typesLoaded: (result as { result: unknown }).result,
    reported: importersIn({ root: server.root, ...recorder }, 'client'),
  }
}

describe.each(layouts)('tsconfig layout: $name', (layout) => {
  const files = appOf(layout)
  test('vite build: no violation, kept or erased', async () => {
    expect(await viteBuild(files)).toEqual(expectedBuild(layout))
  })
  test('vite dev: reported iff oxc keeps the import', async () => {
    expect(await viteDev(files)).toEqual(expected(layout, layout.oxcKeeps))
  })
  test('vite bundledDev: reported iff oxc keeps the import', async () => {
    expect(await viteBundledDev(files)).toEqual(
      expected(layout, layout.oxcKeeps),
    )
  })
  test('rsbuild build: SWC never reads tsconfig, no violation', async () => {
    expect(await rsbuildBuild(files)).toEqual(expectedBuild(layout))
  })
  test('rsbuild dev: SWC never reads tsconfig, the import is erased', async () => {
    expect(await rsbuildDev(files)).toEqual(expected(layout, false))
  })
})

describe('the transformer option wins over tsconfig', () => {
  const solution = layouts[0]!
  const off = layouts[2]!
  const oxcErases: InlineConfig = {
    oxc: { typescript: { onlyRemoveTypeImports: false } },
  }
  const swcKeeps: RsbuildConfig = {
    tools: { swc: { jsc: { transform: { verbatimModuleSyntax: true } } } },
  }
  test('vite build, oxc onlyRemoveTypeImports: false erases despite the solution-style verbatimModuleSyntax', async () => {
    expect(await viteBuild(appOf(solution), oxcErases)).toEqual(
      expectedBuild(solution),
    )
  })
  test('vite dev, oxc onlyRemoveTypeImports: false erases despite the solution-style verbatimModuleSyntax', async () => {
    expect(await viteDev(appOf(solution), oxcErases)).toEqual(
      expected(solution, false),
    )
  })
  test('vite bundledDev, oxc onlyRemoveTypeImports: false erases despite the solution-style verbatimModuleSyntax', async () => {
    expect(await viteBundledDev(appOf(solution), oxcErases)).toEqual(
      expected(solution, false),
    )
  })
  test('rsbuild build, tools.swc verbatimModuleSyntax keeps the import without any tsconfig setting', async () => {
    expect(await rsbuildBuild(appOf(off), swcKeeps)).toEqual(expectedBuild(off))
  })
  test('rsbuild dev, tools.swc verbatimModuleSyntax keeps the import without any tsconfig setting', async () => {
    expect(await rsbuildDev(appOf(off), swcKeeps)).toEqual(expected(off, true))
  })
})

describe('behavior "error" in dev', () => {
  const solution = layouts[0]!
  test('vite dev: an import oxc keeps fails to load on every request', async () => {
    const server = await startProtectedDevServer(
      appOf(solution),
      { behavior: 'error' },
      { router: 'src/router.ts' },
    )
    await rejection(server.load('/src/router.ts'))
    await rejection(server.load('/src/router.ts'))
  })
})

describe('allowImport returning true in dev', () => {
  const solution = layouts[0]!
  const off = layouts[2]!
  const swcKeeps: RsbuildConfig = {
    tools: { swc: { jsc: { transform: { verbatimModuleSyntax: true } } } },
  }
  const allow = { allowImport: () => true }
  test('vite dev: the import oxc keeps gets the real module', async () => {
    expect((await viteDev(appOf(solution), undefined, allow)).typesLoaded).toBe(
      'MARK_TYPES_LOADED',
    )
  })
  test('vite bundledDev: the import oxc keeps gets the real module', async () => {
    expect(
      (await viteBundledDev(appOf(solution), undefined, allow)).typesLoaded,
    ).toBe('MARK_TYPES_LOADED')
  })
  test('rsbuild dev: the import SWC keeps gets the real module', async () => {
    expect((await rsbuildDev(appOf(off), swcKeeps, allow)).typesLoaded).toBe(
      'MARK_TYPES_LOADED',
    )
  })
})
