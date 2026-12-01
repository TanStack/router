/**
 * One content per module id on the dev servers (SPEC J6.6, J6.7, J6.13): an exempt importer's plain
 * import gets the real module and a pattern import the shared module's mock, through edits of the
 * denied file's marker; a shared module whose imports get different answers fails an Rsbuild dev
 * compilation and is a warning on Vite dev, checked at the environment's next compile.
 */
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { startProtectedDevServer } from '../../importProtection/start-apps'
import { openTestPage } from '../../test-page'
import { pageApp, settledAcrossTurn } from './hosts'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { StartBundler } from '../../build-harness'

const compileTimeout = 120_000

const denied = 'src/lib/db.server.ts'

const deniedModule = `;(globalThis as any).loads = ((globalThis as any).loads ?? 0) + 1
export const secret = () => 'MARK_SECRET'
`

const marker = `import '@tanstack/react-start/server-only'\n`

const text = `const text = (value: unknown) =>
  typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
`

const plainImporter = (from: string) => `${text}import { secret } from '${from}'
export const read = () => text(secret())
`

function patternImporter(bundler: StartBundler, depth: string): string {
  const reach =
    bundler === 'vite'
      ? `const modules = import.meta.glob('${depth}lib/*.server.ts', { eager: true }) as Record<string, any>
const all = () => Object.values(modules)
`
      : `const context = (import.meta as any).webpackContext('${depth}lib', { recursive: false, regExp: /\\.server\\.ts$/ })
const all = () => context.keys().map((key: string) => context(key))
`
  return `${text}${reach}export const read = () => all().map((m: any) => text(m.secret()))
`
}

function entryOf(modules: Record<string, string>): string {
  const names = Object.keys(modules)
  return `${names.map((name) => `import { read as ${name} } from '${modules[name]}'`).join('\n')}
;(globalThis as any).uses = { ${names.join(', ')} }
`
}

const router = `import './entry'
export const getRouter = () => undefined
`

const readScript = `const values = {}
for (const [name, use] of Object.entries(globalThis.uses)) {
  try {
    values[name] = use()
  } catch {
    values[name] = 'throws'
  }
}
return values`

const options = (
  extra: ImportProtectionOptions = {},
): ImportProtectionOptions => ({
  behavior: 'mock',
  mockAccess: 'off',
  ignoreImporters: ['src/exempt/**'],
  ...extra,
})

/** A dev server of `files`: what the client reads now, and `edit` (settled). */
async function devApp(
  bundler: StartBundler,
  files: Record<string, string>,
  importProtection: ImportProtectionOptions,
) {
  const all = { ...files, 'src/router.ts': router }
  if (bundler === 'vite') {
    const server = await startDevServer({
      browser: true,
      start: { importProtection },
      files: all,
    })
    return {
      server,
      idle: () => server.idle(),
      read: async () =>
        (await runViteClient(server, '/src/router.ts', readScript)).result,
      edit: async (edits: Record<string, string>) => {
        await server.edit(edits)
        await server.idle()
      },
    }
  }
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    browser: true,
    hmr: false,
    files: all,
    start: { importProtection },
  })
  return {
    server,
    idle: () => settledAcrossTurn(server),
    read: async () => {
      await settledAcrossTurn(server)
      return (
        (await captureDiagnostics(() => runInClient(server, readScript)))
          .result as { result: unknown }
      ).result
    },
    edit: async (edits: Record<string, string>) => {
      await settledAcrossTurn(server)
      await server.edit(edits)
      await settledAcrossTurn(server)
    },
  }
}

describe.each(['vite', 'rsbuild'] as const)('%s dev', (bundler) => {
  // Row A.
  test('an exempt plain importer and a checked pattern importer: the exempt one gets the real module, the pattern one its mock', async () => {
    const app = await devApp(
      bundler,
      {
        [denied]: deniedModule,
        'src/exempt/plain.ts': plainImporter('../lib/db.server'),
        'src/glob.ts': patternImporter(bundler, './'),
        'src/entry.ts': entryOf({ plain: './exempt/plain', glob: './glob' }),
      },
      options(),
    )
    expect(await app.read()).toEqual({
      plain: 'MARK_SECRET',
      glob: ['mock'],
    })
  })

  // Row E.
  test('a marker added then removed: the exempt importer keeps the real module, a checked one gets the mock while it is marked, as a cold start', async () => {
    const lib = `export const secret = () => 'MARK_LIB'\n`
    const app = await devApp(
      bundler,
      {
        'src/lib/m.ts': lib,
        'src/exempt/plain.ts': plainImporter('../lib/m'),
        'src/app/checked.ts': plainImporter('../lib/m'),
        'src/entry.ts': entryOf({
          exempt: './exempt/plain',
          checked: './app/checked',
        }),
      },
      options(),
    )
    expect(await app.read()).toEqual({
      exempt: 'MARK_LIB',
      checked: 'MARK_LIB',
    })
    await app.edit({ 'src/lib/m.ts': `${marker}${lib}` })
    expect(await app.read()).toEqual({ exempt: 'MARK_LIB', checked: 'mock' })
    await app.edit({ 'src/lib/m.ts': lib })
    expect(await app.read()).toEqual({
      exempt: 'MARK_LIB',
      checked: 'MARK_LIB',
    })
  })

  // Row E.
  test('the exempt import removed: the pattern importer keeps the mock', async () => {
    const app = await devApp(
      bundler,
      {
        [denied]: deniedModule,
        'src/exempt/plain.ts': plainImporter('../lib/db.server'),
        'src/glob.ts': patternImporter(bundler, './'),
        'src/entry.ts': entryOf({ plain: './exempt/plain', glob: './glob' }),
      },
      options(),
    )
    expect(await app.read()).toEqual({
      plain: 'MARK_SECRET',
      glob: ['mock'],
    })
    await app.edit({
      'src/exempt/plain.ts': `export const read = () => 'none'\n`,
    })
    expect(await app.read()).toEqual({ plain: 'none', glob: ['mock'] })
  })
})

// Row R on Rsbuild dev.
test("rsbuild dev, behavior 'error': one allowed and one denied importer of a shared module fail the compilation, naming the file", async () => {
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    browser: true,
    hmr: false,
    files: {
      [denied]: deniedModule,
      'src/a/glob.ts': patternImporter('rsbuild', '../'),
      'src/b/glob.ts': patternImporter('rsbuild', '../'),
      'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob' }),
      'src/router.ts': router,
    },
    start: {
      importProtection: options({
        behavior: 'error',
        allowImport: (info) => info.importer.endsWith('/src/a/glob.ts'),
      }),
    },
  })
  await settledAcrossTurn(server)
  expectDiagnostic(server.diagnostics, { severity: 'error', file: denied })
})

// Row R on Rsbuild dev: every importer allowed.
test('rsbuild dev: every importer of a shared module allowed: the real module, once', async () => {
  const app = await devApp(
    'rsbuild',
    {
      [denied]: deniedModule,
      'src/a/glob.ts': patternImporter('rsbuild', '../'),
      'src/b/glob.ts': patternImporter('rsbuild', '../'),
      'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob' }),
    },
    options({ allowImport: () => true }),
  )
  expect(await app.read()).toEqual({
    a: ['MARK_SECRET'],
    b: ['MARK_SECRET'],
  })
})

// Row E, Vite dev (ip-design-v6 (b)): checked at the environment's next compile.
test('vite dev: an allowed and a denied pattern importer: the mock and a warning; the denied one edited out: the real module', async () => {
  const app = await devApp(
    'vite',
    {
      [denied]: deniedModule,
      'src/a/glob.ts': patternImporter('vite', '../'),
      'src/b/glob.ts': patternImporter('vite', '../'),
      'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob' }),
    },
    options({
      allowImport: (info) => info.importer.endsWith('/src/a/glob.ts'),
    }),
  )
  // (a dev server links an import after its importer's compile: the check
  // reads the graph at the environment's next compile)
  await expect
    .poll(async () => app.read(), { timeout: 20_000 })
    .toEqual({ a: ['mock'], b: ['mock'] })
  expectDiagnostic(app.server.diagnostics, {
    severity: 'warning',
    file: denied,
  })
  await app.edit({ 'src/b/glob.ts': `export const read = () => ['none']\n` })
  // (the next compile of the environment checks the graph the edit left)
  await app.edit({
    'src/entry.ts': `${entryOf({ a: './a/glob', b: './b/glob' })}\n`,
  })
  await expect
    .poll(async () => app.read(), { timeout: 20_000 })
    .toEqual({ a: ['MARK_SECRET'], b: ['none'] })
})

// Round-2 review rows (ip-impl-review-astra.md, ip-impl-review-gemini.md).

// Astra 6, Neon: a bundled dev server's full build reads the graph its loads scanned, as a build does.
test('vite bundled dev: every importer of a shared module allowed: the real module, no error', async () => {
  const server = await startProtectedDevServer(
    {
      [denied]: deniedModule,
      'src/glob.ts': patternImporter('vite', './'),
      'src/entry.ts': entryOf({ glob: './glob' }),
      'src/router.ts': router,
    },
    options({ allowImport: () => true }),
    { router: 'src/router.ts', bundledDev: { entry: 'src/router.ts' } },
  )
  const bundle = Object.values(await server.clientBundle()).join('\n')
  expect(bundle.includes('MARK_SECRET')).toBe(true)
  expectNoDiagnostic(server.diagnostics, { severity: 'error' })
})

// Neon: a unanimous answer warns of nothing, and a check's decision lasts until the graph changes it.
describe('vite dev, every importer allowed', () => {
  const files = {
    [denied]: deniedModule,
    'src/a/glob.ts': patternImporter('vite', '../'),
    'src/b/glob.ts': patternImporter('vite', '../'),
    'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob' }),
  }
  const grant = options({
    allowImport: (info) => !info.importer.endsWith('/src/c/glob.ts'),
  })

  test('the real module, and no warning', async () => {
    const app = await devApp('vite', files, grant)
    await expect
      .poll(async () => app.read(), { timeout: 20_000 })
      .toEqual({ a: ['MARK_SECRET'], b: ['MARK_SECRET'] })
    await app.idle()
    expectNoDiagnostic(app.server.diagnostics, {
      severity: 'warning',
      file: denied,
    })
  })

  test('a denied importer added: the mock', async () => {
    const app = await devApp('vite', files, grant)
    await expect
      .poll(async () => app.read(), { timeout: 20_000 })
      .toEqual({ a: ['MARK_SECRET'], b: ['MARK_SECRET'] })
    await app.edit({
      'src/c/glob.ts': patternImporter('vite', '../'),
      'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob', c: './c/glob' }),
    })
    await expect
      .poll(async () => app.read(), { timeout: 20_000 })
      .toEqual({ a: ['mock'], b: ['mock'], c: ['mock'] })
  })
})

// Row J (ip-design v1): React Refresh on a vouched component, Vite bundled dev.
test('vite bundled dev: React Refresh of a component an exempt importer vouches for keeps its state, with no reload', async () => {
  const counter = (label: string) => `import { useState } from 'react'
export function Counter() {
  const [count, setCount] = useState(0)
  return (
    <button data-testid="counter" onClick={() => setCount((n) => n + 1)}>
      <span data-testid="label">${label}</span> <span data-testid="count">{count}</span>
    </button>
  )
}
`
  const server = await startProtectedDevServer(
    {
      ...pageApp,
      'src/lib/Counter.server.tsx': counter('LABEL_V1'),
      'src/exempt/use.tsx': `export { Counter } from '../lib/Counter.server'\n`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Counter } from '../exempt/use'
export const Route = createFileRoute('/')({ ssr: false, component: Counter })
`,
    },
    options(),
    {
      browser: true,
      router: 'src/router.ts',
      bundledDev: { entry: 'harness/client-entry.ts' },
    },
  )
  const page = await openTestPage(server.url!)
  await page.waitForText('LABEL_V1', { selector: '[data-testid=label]' })
  await page.page.click('[data-testid=counter]')
  await page.waitForText('1', { selector: '[data-testid=count]' })

  await server.edit({ 'src/lib/Counter.server.tsx': counter('LABEL_V2') })

  await page.waitForText('LABEL_V2', { selector: '[data-testid=label]' })
  expect({
    count: await page.text('[data-testid=count]'),
    loads: page.loads(),
    errors: page.errors,
  }).toEqual({ count: '1', loads: 1, errors: [] })
})

// Row L (ip-design v2, v3 §105): a dependency marked by its own import of the marker, which Vite pre-bundles
// with the marker left outside: an exempt import gets the real module, an import the compiler does not read
// its mock, one instance.
test('vite dev: a marked pre-bundled dependency: the exempt import real, another dependency’s import of it the mock, one instance', async () => {
  const app = await devApp(
    'vite',
    {
      'node_modules/marked-dep/package.json': JSON.stringify({
        name: 'marked-dep',
        type: 'module',
        exports: './index.js',
      }),
      'node_modules/marked-dep/index.js': `import '@tanstack/react-start/server-only'
globalThis.loads = (globalThis.loads ?? 0) + 1
export const secret = () => 'MARK_DEP'
`,
      'node_modules/other-dep/package.json': JSON.stringify({
        name: 'other-dep',
        type: 'module',
        exports: './index.js',
      }),
      'node_modules/other-dep/index.js': `import { secret } from 'marked-dep'
export const viaOther = () => secret()
`,
      'src/exempt/use.ts': `${text}import { secret } from 'marked-dep'
export const read = () => text(secret())
`,
      'src/app/other.ts': `${text}import { viaOther } from 'other-dep'
export const read = () => text(viaOther())
`,
      'src/entry.ts': `import { read as exempt } from './exempt/use'
import { read as other } from './app/other'
;(globalThis as any).uses = { exempt, other, loads: () => (globalThis as any).loads }
`,
    },
    options(),
  )
  expect(await app.read()).toEqual({
    exempt: 'MARK_DEP',
    other: 'mock',
    loads: 1,
  })
})
