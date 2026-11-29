// Import protection on a Vite dev server: what the client gets for a denied import and what
// the dev server logs, after edits too (SPEC J6). The client loads modules from the router
// entry `src/entry.ts` the way a browser does.
import path from 'node:path'
import mdx from '@mdx-js/rollup'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { startDevServer } from '../../dev-server'
import {
  describeValue,
  describeValuePrelude,
  expectMockAccess,
  mockAccessDiagnostics,
  probeMockPrelude,
  safeMock,
  warningsAndErrors,
} from '../../importProtection/mock-helpers'
import {
  distinct,
  expectPrinted,
  expectViolationsAt,
  factoryTopLevelCall,
  locationIn,
  problemsNaming,
  receivedViolations,
  rejection,
  relevantViolations,
  reportedViolations,
  serverFnFactoryApp,
  startProtectedDevServer,
  startRscProtectedDevServer,
  violationLabel,
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { originalLocation } from '../../importProtection/original-location'
import {
  clientFixturePlugin,
  runViteClient,
  startBrowserProtectedDevServer,
} from './client-pages'
import { modulesContaining, secretServerModule } from './hosts'
import type {
  ExpectedViolation,
  ProtectedDevServer,
  Recorded,
  Violation,
} from '../../importProtection/start-apps'
import type {
  ImportProtectionOptions,
  ViolationInfo,
} from '../../importProtection/public-types'
import type { DevEnvironment, Plugin } from 'vite'

afterEach(() => {
  vi.restoreAllMocks()
})

/** A dev server with Start's whole plugin (no HMR), recording `onViolation` in `violations`. */
async function startRecordingApp(files: Record<string, string>) {
  const recorder = violationRecorder()
  const server = await startDevServer({
    start: { importProtection: { onViolation: recorder.onViolation } },
    files,
    config: { server: { hmr: false } },
  })
  return Object.assign(server, { violations: recorder.violations })
}

/** `environment importer` of each distinct violation of `recorded`. */
function loggedViolations(recorded: Recorded) {
  return distinct(
    reportedViolations(recorded).map(
      ({ environment, importer }) => `${environment} ${importer}`,
    ),
  )
}

/** The warnings printed naming `file`, from the `since`th diagnostic on (SPEC J6.5). */
function warningsNaming(server: ProtectedDevServer, file: string, since = 0) {
  return findDiagnostics(server.diagnostics.slice(since), {
    severity: 'warning',
    file,
    root: server.root,
  })
}

/** The violations of `recorded`, one per environment type and importer. */
function distinctReports(recorded: Recorded): Array<Violation> {
  const seen = new Set<string>()
  return violationsOf(recorded).filter((report) => {
    const key = `${report.environment} ${report.importer}`
    const fresh = !seen.has(key)
    seen.add(key)
    return fresh
  })
}

/** No violation and no warning or error on any channel names `files`. */
function expectNothingReportedAbout(
  server: ProtectedDevServer,
  files: Array<string>,
) {
  expect(reportedViolations(server)).toEqual([])
  expect(problemsNaming(server, files)).toEqual([])
}

/** The modules of the trace of `report`, without locations. */
const traceModules = (report: Violation) =>
  report.trace.map(({ at }) => at.replace(/(?::\d+)+$/, ''))

const widgetClient = `export const widget = () => 'MARK_CLIENT'\n`

/** Uses the denied file and the denied specifier `@tanstack/react-start/server`. */
const secretAndRequest = `import { secret } from './secret.server'
import { getRequest } from '@tanstack/react-start/server'
export const read = () => secret()
export const request = () => getRequest()
`

/** The router entry re-exports `src/a.ts`, which uses the denied file. */
const deniedFileApp = {
  'src/secret.server.ts': secretServerModule,
  'src/a.ts': `import { secret } from './secret.server'
export const read = () => secret()
`,
  'src/entry.ts': `export * from './a'\n`,
}

const deniedFileUse = 'src/a.ts:2:27'

/** `deniedFileApp` reached from the router entry through `src/routes/page.ts`. */
const routesApp = {
  ...deniedFileApp,
  'src/routes/page.ts': `export { read } from '../a'\n`,
  'src/entry.ts': `export * from './routes/page'\n`,
}

/** `src/a.ts` uses `getRequest` of the denied specifier. */
const deniedSpecifierOnlyApp = {
  'src/a.ts': `import { getRequest } from '@tanstack/react-start/server'
export const read = () => getRequest()
`,
  'src/entry.ts': `export * from './a'\n`,
}

/** `make`'s result, made once and shared by the tests that read one run. */
function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined
  return () => (made ??= make())
}

/** At the use of `secret` or the import of the denied file (SPEC J6.5). */
const deniedFileViolation: ExpectedViolation = {
  environment: 'client',
  use: deniedFileUse,
  also: ['src/a.ts:1'],
}

describe('a client import of a denied file', () => {
  test('is mocked, and the dev server logs a warning naming the importer at the use or the import', async () => {
    const server = await startProtectedDevServer(deniedFileApp)
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expectViolationsAt(server, [deniedFileViolation])
  })

  const addDeniedImportByAnEdit = once(async () => {
    const server = await startProtectedDevServer({
      ...deniedFileApp,
      'src/a.ts': `export const read = () => 'plain'\n`,
    })
    await server.load('/src/entry.ts')
    await server.edit({ 'src/a.ts': deniedFileApp['src/a.ts'] })
    const client = await server.load('/src/entry.ts')
    return { server, client }
  })

  test('added by an edit of the importer is mocked, without a restart', async () => {
    const { client } = await addDeniedImportByAnEdit()
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
  })

  // Main bug: a denied import added by an edit is mocked without a warning (KNOWN-BUGS.md).
  test('added by an edit of the importer is logged at its original import or surviving use, with a trace from the entry', async () => {
    const { server } = await addDeniedImportByAnEdit()
    const reports = violationsOf(server)
    expectViolationsAt(server, [deniedFileViolation])
    for (const report of reports) {
      expect(traceModules(report)).toEqual(['src/entry.ts', 'src/a.ts'])
    }
  })

  test.each<{ behavior: NonNullable<ImportProtectionOptions>['behavior'] }>([
    { behavior: 'error' },
    { behavior: { dev: 'error', build: 'mock' } },
  ])(
    'fails to load with behavior $behavior, naming the importer at the use or the import',
    async ({ behavior }) => {
      const server = await startProtectedDevServer(deniedFileApp, {
        behavior,
      })
      await rejection(server.load('/src/entry.ts'))
      expectViolationsAt(server, [deniedFileViolation])
    },
  )

  test('is mocked with behavior { build: "error" } (the dev default applies)', async () => {
    const server = await startProtectedDevServer(deniedFileApp, {
      behavior: { build: 'error' },
    })
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(reportedViolations(server)).not.toEqual([])
  })
})

describe('the trace of a client import of a denied file', () => {
  test.each<[string, Record<string, string>, string, Array<string>]>([
    [
      'leads from the router entry through a module of src/routes to the importer',
      routesApp,
      '/src/entry.ts',
      ['src/entry.ts', 'src/routes/page.ts', 'src/a.ts'],
    ],
    // Start's client runtime imports the router entry in every app.
    [
      'starts at the router entry when another module imports the router entry',
      { ...deniedFileApp, 'src/main.ts': `export * from './entry'\n` },
      '/src/main.ts',
      ['src/entry.ts', 'src/a.ts'],
    ],
  ])('%s', async (_, files, entry, trace) => {
    const server = await startProtectedDevServer(files)
    await server.load(entry)
    const reports = violationsOf(server)
    expect(reports).not.toEqual([])
    for (const report of reports) {
      expect(traceModules(report)).toEqual(trace)
    }
  })

  test('with behavior "error", of an import added by an edit, leads from the router entry', async () => {
    const server = await startProtectedDevServer(
      { ...deniedFileApp, 'src/a.ts': `export const read = () => 'plain'\n` },
      { behavior: 'error' },
    )
    await server.load('/src/entry.ts')
    await server.edit({ 'src/a.ts': deniedFileApp['src/a.ts'] })
    await rejection(server.load('/src/entry.ts'))
    const [report, ...others] = distinctReports(server)
    expect(others).toEqual([])
    expectViolationsAt(server, [deniedFileViolation])
    expect(traceModules(report!)).toEqual(['src/entry.ts', 'src/a.ts'])
  })

  test("a kept onViolation event's trace stays the chain it was read with after an edit changes the chain", async () => {
    const server = await startProtectedDevServer({
      ...deniedFileApp,
      'src/left.ts': `export * from './a'\n`,
      'src/entry.ts': `export * from './left'\n`,
    })
    await server.load('/src/entry.ts')
    const [kept] = server.violations
    expect(kept).toBeDefined()
    const keptTrace = () =>
      violationsOf({ root: server.root, violations: [kept!] }).map(traceModules)
    expect(keptTrace()).toEqual([['src/entry.ts', 'src/left.ts', 'src/a.ts']])
    await server.edit({
      'src/right.ts': `export * from './a'\n`,
      'src/entry.ts': `export * from './right'\n`,
      'src/left.ts': null,
    })
    await server.load('/src/entry.ts')
    expect(keptTrace()).toEqual([['src/entry.ts', 'src/left.ts', 'src/a.ts']])
  })

  // Any real chain will do, not necessarily the shortest (SPEC J6.5).
  test('is a real import chain from the entry to the importer', async () => {
    const server = await startProtectedDevServer(
      {
        'src/secret.server.ts': secretServerModule,
        'src/s.ts': `import { secret } from './secret.server'
export const s = () => secret()
`,
        'src/c.ts': `import { s } from './s'\nexport const c = () => s()\n`,
        'src/a.ts': `import { c } from './c'
import { s } from './s'
export const page = () => c() + s()
`,
        'src/entry.ts': `export * from './a'\n`,
      },
      {},
      // Without pre-transforms the client transforms src/c.ts before src/s.ts,
      // so both chains are in the module graph when the violation is reported.
      { config: { server: { preTransformRequests: false } } },
    )
    await server.load('/src/entry.ts')
    const reports = violationsOf(server)
    expect(reports).not.toEqual([])
    for (const report of reports) {
      expect([
        ['src/entry.ts', 'src/a.ts', 'src/s.ts'],
        ['src/entry.ts', 'src/a.ts', 'src/c.ts', 'src/s.ts'],
      ]).toContainEqual(traceModules(report))
    }
  })
})

test('an edit of a module, then of its importer, updates both without an error', async () => {
  const server = await startBrowserProtectedDevServer({
    'src/b.ts': `export const b = () => 'b1'\n`,
    'src/a.ts': `import { b } from './b'\nexport const a = () => 'a1' + b()\n`,
    'src/entry.ts': `export * from './a'\n`,
  })
  await server.load('/src/entry.ts')
  const logged = server.logs.length
  const updates = [
    ...(await server.edit({ 'src/b.ts': `export const b = () => 'b2'\n` })),
  ]
  await server.load('/src/entry.ts')
  updates.push(
    ...(await server.edit({
      'src/a.ts': `import { b } from './b'\nexport const a = () => 'a2' + b()\n`,
    })),
  )
  expect(updates.filter(({ type }) => type === 'error')).toEqual([])
  expect(server.logs.slice(logged)).toEqual([])
  expect(
    (await runViteClient(server, '/src/entry.ts', 'return entry.a()')).result,
  ).toBe('a2b2')
})

test('an edit of a CSS module and a JSON module the app imports updates them without an error', async () => {
  const server = await startProtectedDevServer({
    'src/style.css': `.page { color: red }\n`,
    'src/data.json': `{ "count": 1 }\n`,
    'src/entry.ts': `import './style.css'
import data from './data.json'
export const count = () => data.count
`,
  })
  await server.load('/src/entry.ts')
  const logged = server.logs.length
  const updates = await server.edit({
    'src/style.css': `.page { color: blue }\n`,
    'src/data.json': `{ "count": 2 }\n`,
  })
  expect(updates.filter(({ type }) => type === 'error')).toEqual([])
  expect(server.logs.slice(logged)).toEqual([])
})

// An `@import`ed CSS file is in Vite's module graph only as a file (a module without an id).
test('an edit of a CSS file another CSS module @imports updates it without an error', async () => {
  const server = await startProtectedDevServer({
    'src/base.css': `.page { color: red }\n`,
    'src/style.css': `@import './base.css';\n.title { color: green }\n`,
    'src/entry.ts': `import './style.css'\nexport const page = 1\n`,
  })
  await server.load('/src/entry.ts')
  const logged = server.logs.length
  const updates = await server.edit({
    'src/base.css': `.page { color: blue }\n`,
  })
  expect(updates.filter(({ type }) => type === 'error')).toEqual([])
  expect(updates).not.toEqual([])
  expect(server.logs.slice(logged)).toEqual([])
})

describe('log', () => {
  /** Warnings naming `src/a.ts` on the first load, and on a load after an edit keeping the denied import. */
  async function logsAroundAnEditOf(log: 'once' | 'always') {
    const server = await startProtectedDevServer(deniedFileApp, { log })
    await server.load('/src/entry.ts')
    const first = warningsNaming(server, 'src/a.ts').length
    const mark = server.diagnostics.length
    await server.edit({
      'src/a.ts': `${deniedFileApp['src/a.ts']}export const other = 1\n`,
    })
    await server.load('/src/entry.ts')
    return {
      first,
      afterEdit: warningsNaming(server, 'src/a.ts', mark).length,
    }
  }
  const logsAroundAnEdit = {
    once: once(() => logsAroundAnEditOf('once')),
    always: once(() => logsAroundAnEditOf('always')),
  }

  test("'once' does not log a violation again after an edit", async () => {
    const { first, afterEdit } = await logsAroundAnEdit.once()
    expect(first).toBeGreaterThan(0)
    expect(afterEdit).toBe(0)
  })

  // Main bug: with `log: 'always'`, a violation is not logged again after an edit (KNOWN-BUGS.md).
  test("'always' logs a violation again after an edit", async () => {
    const { first, afterEdit } = await logsAroundAnEdit.always()
    expect(first).toBeGreaterThan(0)
    expect(afterEdit).toBeGreaterThan(0)
  })

  /**
   * As `logsAroundAnEditOf`, around an edit of `tsconfig.json`: Vite invalidates every module,
   * so the next load transforms them again (SPEC G10 requires no full reload).
   */
  async function logsAroundAReload(log: 'once' | 'always') {
    const server = await startProtectedDevServer(
      { ...deniedFileApp, 'tsconfig.json': `{}\n` },
      { log },
    )
    await server.load('/src/entry.ts')
    const first = warningsNaming(server, 'src/a.ts').length
    const mark = server.diagnostics.length
    const asked = server.violations.length
    await server.edit({ 'tsconfig.json': `{ "compilerOptions": {} }\n` })
    await server.load('/src/entry.ts')
    return {
      first,
      afterReload: warningsNaming(server, 'src/a.ts', mark).length,
      askedAgain: server.violations.length - asked,
    }
  }

  test("'once' does not log a violation again when the dev server reloads every module", async () => {
    const { first, afterReload, askedAgain } = await logsAroundAReload('once')
    expect(first).toBeGreaterThan(0)
    expect(afterReload).toBe(0)
    expect(askedAgain).toBe(0)
  })

  test("'always' logs a violation again when the dev server reloads every module", async () => {
    const { first, afterReload, askedAgain } = await logsAroundAReload('always')
    expect(first).toBeGreaterThan(0)
    expect(afterReload).toBeGreaterThan(0)
    expect(askedAgain).toBe(afterReload)
  })

  // Vite does not cache a failed module: the next request compiles it again.
  test.each([
    { log: 'once' as const, again: 0 },
    { log: 'always' as const, again: 1 },
  ])(
    "behavior 'error', log '$log': a failed module requested again asks onViolation $again time(s)",
    async ({ log, again }) => {
      const server = await startProtectedDevServer(deniedFileApp, {
        behavior: 'error',
        log,
      })
      await rejection(server.load('/src/entry.ts'))
      expect(server.violations).toHaveLength(1)
      await rejection(server.load('/src/entry.ts'))
      expect(server.violations).toHaveLength(1 + again)
    },
  )

  test("'always' does not log a violation again when the client loads other modules", async () => {
    const server = await startProtectedDevServer(
      {
        ...deniedFileApp,
        'src/b.ts': `export const b = 1\n`,
        'src/c.ts': `export const c = 1\n`,
        'src/entry.ts': `export * from './a'
export { b } from './b'
`,
      },
      { log: 'always' },
    )
    await server.load('/src/entry.ts')
    const first = warningsNaming(server, 'src/a.ts').length
    expect(first).toBeGreaterThan(0)
    await server.load('/src/c.ts')
    expect(warningsNaming(server, 'src/a.ts')).toHaveLength(first)
  })

  test.each([
    // Main bug: each violation of a denied file is printed twice (KNOWN-BUGS.md).
    ["'once' logs one warning for one import", 'once'],
    // Main bug: with 'always', each is printed three times per load (KNOWN-BUGS.md).
    [
      "'always' logs one warning for one import each time its module is loaded",
      'always',
    ],
  ] as const)('%s', async (_, log) => {
    expect((await logsAroundAnEdit[log]()).first).toBe(1)
  })
})

describe('a client import of a denied specifier', () => {
  const deniedSpecifierApp = { ...deniedFileApp, 'src/a.ts': secretAndRequest }
  const probeBoth = `${probeMockPrelude}
return [probeMock(entry.request(), 'MARK_SECRET'), probeMock(entry.read(), 'MARK_SECRET')]`

  test('is logged at its original import or surviving use, alongside the denied file', async () => {
    const server = await startProtectedDevServer(deniedSpecifierApp)
    await server.load('/src/entry.ts')
    expectViolationsAt(server, [
      { environment: 'client', use: 'src/a.ts:3:27', also: ['src/a.ts:1'] },
      { environment: 'client', use: 'src/a.ts:4:30', also: ['src/a.ts:2'] },
    ])
  })

  test('is a mock that reports its use in the browser console, naming the import, like the mock of the denied file', async () => {
    const server = await startBrowserProtectedDevServer(deniedSpecifierApp)
    const { result, diagnostics } = await runViteClient(
      server,
      '/src/entry.ts',
      probeBoth,
    )
    expect(result).toEqual([safeMock, safeMock])
    const access = { severity: 'error' } as const
    expectMockAccess(diagnostics, {
      ...access,
      specifier: '@tanstack/react-start/server',
      root: server.root,
    })
    expectMockAccess(diagnostics, {
      ...access,
      specifier: './secret.server',
      file: 'src/secret.server.ts',
      root: server.root,
    })
  })

  test.each([
    { mockAccess: 'warn', severities: ['warning'] },
    { mockAccess: 'off', severities: [] },
  ] as const)(
    'with mockAccess $mockAccess, using the mocks logs $severities',
    async ({ mockAccess, severities }) => {
      const server = await startBrowserProtectedDevServer(deniedSpecifierApp, {
        mockAccess,
      })
      const { result, diagnostics } = await runViteClient(
        server,
        '/src/entry.ts',
        probeBoth,
      )
      expect(result).toEqual([safeMock, safeMock])
      const logged = warningsAndErrors(diagnostics)
      expect(distinct(logged.map(({ severity }) => severity))).toEqual(
        severities,
      )
      for (const severity of severities) {
        expectMockAccess(logged, {
          severity,
          specifier: '@tanstack/react-start/server',
          root: server.root,
        })
      }
    },
  )

  test('added to an importer by an edit is a mock the edited module can import', async () => {
    const server = await startBrowserProtectedDevServer({
      'src/a.ts': `import { getRequest } from '@tanstack/react-start/server'
export const read = () => [getRequest()]
`,
      'src/entry.ts': `export * from './a'\n`,
    })
    const described = async () =>
      (
        await runViteClient(
          server,
          '/src/entry.ts',
          `${describeValuePrelude}
return entry.read().map((value) => describeValue(value, 'MARK_'))`,
        )
      ).result
    expect(await described()).toEqual(['a safe mock'])
    await server.edit({
      'src/a.ts': `import { getRequest, getResponse } from '@tanstack/react-start/server'
export const read = () => [getRequest(), getResponse()]
`,
    })
    expect(await described()).toEqual(['a safe mock', 'a safe mock'])
  })
})

// A module another plugin compiles to JavaScript: the real `@mdx-js/rollup`, listed before
// Start's plugins. It emits source maps, so reports can be located in `src/page.mdx`.
describe('a module of another compiler (`.mdx`)', () => {
  const mdxPlugin: Plugin = { enforce: 'pre', ...mdx() }
  const plugins = [mdxPlugin]
  const page = `# Title

Some *prose* before the code.

import { secret } from './secret.server'
import { leak } from './leak'
export const read = () => secret() + leak()
`
  const mdxApp = (leak: string) => ({
    'src/secret.server.ts': secretServerModule,
    'src/leak.ts': leak,
    'src/page.mdx': page,
    'src/entry.ts': `export * from './page.mdx'\n`,
  })
  /** At the import (line 5) or the use (7:27) in the page, never in MDX's compiled code. */
  const inPage = () => originalLocation('src/page.mdx:7:27', 5)
  test('importing a denied file, directly or through a module, gets the mock, and the dev server logs a warning at each importer', async () => {
    const leak = `import { secret } from './secret.server'
export const leak = () => secret()
`
    const server = await startProtectedDevServer(mdxApp(leak), {}, { plugins })
    const client = await server.load('/src/entry.ts')
    expect(Object.keys(client)).toContain('/src/page.mdx')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    const importers = reportedViolations(server).map(({ importer }) => importer)
    expect(importers).toContainEqual(inPage())
    expect(importers).toContainEqual(
      originalLocation(locationIn('src/leak.ts', leak, 2, 'secret()'), 1),
    )
    for (const violation of violationsOf(server)) {
      expectPrinted(server.diagnostics, server.root, violation, 'warning')
    }
  })

  // Main bug: the warning does not lead to the original source (KNOWN-BUGS.md).
  test('importing a denied file, the warning names the .mdx page, located in its original mapped source', async () => {
    const server = await startProtectedDevServer(
      mdxApp(`export const leak = () => ''\n`),
      {},
      { plugins },
    )
    await server.load('/src/entry.ts')
    expect(reportedViolations(server).map(({ importer }) => importer)).toEqual([
      inPage(),
    ])
  })

  // Main bug: an `.mdx` module importing a denied specifier fails to load with an internal error (KNOWN-BUGS.md).
  test('importing a denied specifier gets the mock, and the dev server logs a warning naming it', async () => {
    const server = await startBrowserProtectedDevServer(
      {
        'src/page.mdx': `# Title
import { getRequest } from '@tanstack/react-start/server'
export const request = () => getRequest()
`,
        'src/entry.ts': `export * from './page.mdx'\n`,
      },
      {},
      { plugins },
    )
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      `${probeMockPrelude}
return probeMock(entry.request(), 'MARK_')`,
    )
    expect(result).toEqual(safeMock)
    expect(
      reportedViolations(server).map(({ importer }) => importer),
    ).toContainEqual(originalLocation('src/page.mdx:3:30', 2))
  })
})

describe('onViolation and allowImport', () => {
  test('allowImport returning true silences the warning; it receives the importer', async () => {
    const importers: Array<string> = []
    const server = await startProtectedDevServer(deniedFileApp, {
      allowImport: (info) => {
        importers.push(info.importer)
        return true
      },
    })
    await server.load('/src/entry.ts')
    expectNothingReportedAbout(server, ['src/a.ts', 'src/secret.server.ts'])
    expect(
      distinct(
        importers.map((importer) => path.relative(server.root, importer)),
      ),
    ).toEqual(['src/a.ts'])
  })

  // The real module's value, in the browser: a mock gives none.
  test.each<[string, ImportProtectionOptions]>([
    ['allowImport returning true: the client gets the real module', {}],
    [
      'with behavior "error", an import of a denied file it allows gets the real module',
      { behavior: 'error' },
    ],
  ])('%s', async (_, options) => {
    const server = await startBrowserProtectedDevServer(deniedFileApp, {
      ...options,
      allowImport: () => true,
    })
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      'return String(entry.read())',
    )
    expect(result).toBe('MARK_SECRET')
  })

  test.each([
    { name: 'a denied file', files: deniedFileApp },
    { name: 'a denied specifier', files: deniedSpecifierOnlyApp },
  ])(
    'with behavior "error", an import of $name it allows loads',
    async ({ files }) => {
      const server = await startProtectedDevServer(files, {
        behavior: 'error',
        allowImport: () => true,
      })
      // `@tanstack/react-start/server` imports Start's entries, which only Start's whole plugin provides.
      const client = await server.load('/src/entry.ts', {
        skip: /^\/@(vite|fs)\//,
      })
      expect(Object.keys(client)).toContain('/src/a.ts')
      expectNothingReportedAbout(server, ['src/a.ts'])
    },
  )

  test('onViolation keeps the warning; it receives the importer', async () => {
    const importers: Array<string> = []
    const server = await startProtectedDevServer(deniedFileApp, {
      onViolation: (info) => {
        importers.push((info as ViolationInfo).importer)
      },
    })
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expectViolationsAt(server, [deniedFileViolation])
    expect(
      distinct(
        importers.map((importer) => path.relative(server.root, importer)),
      ),
    ).toEqual(['src/a.ts'])
  })

  test.each<{ name: string; files: Record<string, string>; use: string }>([
    { name: 'a denied file', files: deniedFileApp, use: deniedFileUse },
    {
      name: 'a denied specifier',
      files: deniedSpecifierOnlyApp,
      use: 'src/a.ts:2:27',
    },
  ])(
    'with behavior "error", an import of $name allowImport answers false for fails to load',
    async ({ files, use }) => {
      const server = await startProtectedDevServer(files, {
        behavior: 'error',
        allowImport: () => false,
      })
      await rejection(server.load('/src/entry.ts'))
      expectViolationsAt(server, [
        { environment: 'client', use, also: ['src/a.ts:1'] },
      ])
    },
  )
})

describe('a client import of a server-only-marked module', () => {
  const serverOnly = `import '@tanstack/react-start/server-only'\n`
  const markedApp = {
    'src/b.ts': `${serverOnly}export const secret = () => 'MARK_B_CODE'\n`,
    'src/a.ts': `import { secret } from './b'
export const read = () => secret()
`,
    'src/entry.ts': `export * from './a'\n`,
  }

  /** At the importer's use (2:27) or import, or at the marked module (SPEC J6.5). */
  const markerReport = (importer: string, marked: string) =>
    originalLocation(`client src/${importer}.ts:2:27`, 1, {
      others: [`src/${marked}.ts:1`, `src/${marked}.ts`],
    })

  // Control: once the server knows the module is server-only, its importers get a mock.
  test('is mocked when the client loaded the module before its importer', async () => {
    const server = await startProtectedDevServer(markedApp)
    await server.load('/src/b.ts')
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_B_CODE')).toEqual([])
  })

  const importerFirst = once(async () => {
    const server = await startProtectedDevServer(markedApp)
    const client = await server.load('/src/entry.ts')
    return { server, client }
  })

  test('is logged when the client loads the importer first', async () => {
    const { server } = await importerFirst()
    expect(loggedViolations(server)).toContainEqual(markerReport('a', 'b'))
  })

  test('the importers of each of several server-only-marked modules are logged when the client loads the importers first', async () => {
    const server = await startProtectedDevServer({
      ...markedApp,
      'src/d.ts': `${serverOnly}export const other = () => 'MARK_D_CODE'\n`,
      'src/c.ts': `import { other } from './d'
export const peek = () => other()
`,
      'src/entry.ts': `export * from './a'\nexport * from './c'\n`,
    })
    await server.load('/src/entry.ts')
    expect(loggedViolations(server)).toEqual(
      expect.arrayContaining([markerReport('a', 'b'), markerReport('c', 'd')]),
    )
  })

  // Main bug: the browser runs a server-only-marked module's real code, depending on load order (KNOWN-BUGS.md).
  test('is mocked when the client loads the importer first', async () => {
    const { client } = await importerFirst()
    expect(modulesContaining(client, 'MARK_B_CODE')).toEqual([])
  })

  test('after an edit empties the marked module, its importer loads without a violation', async () => {
    const server = await startProtectedDevServer(markedApp, {
      behavior: 'error',
    })
    await rejection(server.load('/src/entry.ts'))
    await server.edit({ 'src/b.ts': '' })
    const logged = server.violations.length
    await server.load('/src/entry.ts')
    expect(server.violations.slice(logged)).toEqual([])
  })
})

/** `src/a.ts` imports the client-only-marked `src/b.ts`. */
const clientOnlyApp = {
  'src/b.ts': `import '@tanstack/react-start/client-only'
export const widget = () => 'MARK_B_CODE'
`,
  'src/a.ts': `import { widget } from './b'
export const read = () => widget()
`,
  'src/entry.ts': `export * from './a'\n`,
}

/** At `a`'s use of `widget` or import of `./b`, or at `b`'s marker (SPEC J6.5). */
const clientOnlyImporter = {
  a: { environment: 'server', use: 'src/a.ts:2:27', also: ['src/a.ts:1'] },
  marker: { environment: 'server', use: 'src/b.ts:1:8', also: ['src/b.ts:1'] },
} satisfies Record<string, ExpectedViolation>

test('an SSR import of a client-only-marked module the server already transformed is mocked and logged', async () => {
  const server = await startProtectedDevServer(clientOnlyApp)
  await server.load('/src/b.ts', { environment: 'ssr' })
  const served = await server.load('/src/entry.ts', { environment: 'ssr' })
  expect(modulesContaining(served, 'MARK_B_CODE')).toEqual([])
  expect(relevantViolations(server, [clientOnlyImporter.a])).toContain(
    violationLabel(clientOnlyImporter.a),
  )
})

test("an SSR load of a client-only-marked module through its importer is logged at the importer's use or import", async () => {
  const server = await startProtectedDevServer(clientOnlyApp)
  await server.load('/src/entry.ts', { environment: 'ssr' })
  const expected = [clientOnlyImporter.a, clientOnlyImporter.marker]
  const logged = relevantViolations(server, expected)
  expect(logged).toContain(violationLabel(clientOnlyImporter.a))
  expect(
    logged.filter(
      (violation) => !expected.map(violationLabel).includes(violation),
    ),
  ).toEqual([])
})

test('the server fn provider environment (rsc) mocks and logs an import of a .client file', async () => {
  const server = await startRscProtectedDevServer({
    'src/widget.client.ts': widgetClient,
    'src/fn.ts': `import { widget } from './widget.client'
export const read = () => widget()
`,
    'src/entry.ts': `export * from './fn'\n`,
  })
  const served = await server.load('/src/entry.ts', { environment: 'rsc' })
  expect(modulesContaining(served, 'MARK_CLIENT')).toEqual([])
  expect(loggedViolations(server)).toEqual([
    originalLocation('server src/fn.ts:2:27', 1),
  ])
})

// A dependency's marker is honoured whatever `excludeFiles` says (SPEC J6.10).
describe('a client import of a dependency that marks itself server-only', () => {
  const app = {
    'node_modules/db-lib/package.json': JSON.stringify({
      name: 'db-lib',
      type: 'module',
      exports: { '.': './index.js' },
    }),
    'node_modules/db-lib/index.js': `import '@tanstack/react-start/server-only'
export const query = () => 'MARK_LIB'
`,
    'src/a.ts': `import { query } from 'db-lib'
export const read = () => query()
`,
    'src/entry.ts': `export * from './a'\n`,
  }
  /** Served as it is, not pre-bundled. */
  const options = { config: { optimizeDeps: { exclude: ['db-lib'] } } }

  // Main bug: a client module importing such a dependency fails to load with an internal error (KNOWN-BUGS.md).
  test.each<[string, Record<string, unknown>]>([
    ['by default', {}],
    ['with excludeFiles: []', { client: { excludeFiles: [] } }],
  ])('%s, is logged, and the client gets a safe mock', async (_, rules) => {
    const server = await startBrowserProtectedDevServer(
      app,
      { ...rules, mockAccess: 'off' },
      options,
    )
    const { result } = await runViteClient(
      server,
      '/src/entry.ts',
      `${probeMockPrelude}
return probeMock(entry.read(), 'MARK_LIB')`,
    )
    expect(result).toEqual(safeMock)
    expect(loggedViolations(server)).toEqual([
      originalLocation('client src/a.ts:2:27', 1, {
        others: [
          'node_modules/db-lib/index.js:1',
          'node_modules/db-lib/index.js',
        ],
      }),
    ])
  })
})

// Which environment transforms a shared module first changes nothing (SPEC J6.11).
describe('a module the client and the server both load', () => {
  const app = {
    'src/secret.server.ts': secretServerModule,
    'src/widget.client.ts': widgetClient,
    'src/a.ts': `import { secret } from './secret.server'
import { widget } from './widget.client'
export const read = () => [secret(), widget()]
`,
    'src/entry.ts': `export * from './a'\n`,
  }

  test.each([
    ['client', 'ssr'],
    ['ssr', 'client'],
  ])(
    'loaded by the %s first, then by the %s, each environment logs its violation',
    async (first, second) => {
      const server = await startProtectedDevServer(app)
      await server.load('/src/entry.ts', { environment: first })
      await server.load('/src/entry.ts', { environment: second })
      expectViolationsAt(server, [
        {
          environment: 'client',
          use: locationIn('src/a.ts', app['src/a.ts'], 3, 'secret()'),
          also: ['src/a.ts:1'],
        },
        {
          environment: 'server',
          use: locationIn('src/a.ts', app['src/a.ts'], 3, 'widget()'),
          also: ['src/a.ts:2'],
        },
      ])
    },
  )
})

// `mockAccess` applies wherever a mock is served, server environments included (SPEC J6.3).
describe('an SSR import of a .client file: mockAccess', () => {
  /** Calls the SSR mock of `widget`: what it is, the severities logged, and the logs not naming the import. */
  async function useOnTheServer(
    mockAccess: 'error' | 'warn' | 'off' | undefined,
  ) {
    const server = await startProtectedDevServer(
      {
        'src/widget.client.ts': widgetClient,
        'src/a.ts': `import { widget } from './widget.client'
export const read = () => widget()
`,
        'src/entry.ts': `export * from './a'\n`,
      },
      { mockAccess },
    )
    const module = await server.import('/src/entry.ts', 'ssr')
    expect(
      reportedViolations(server).some(
        ({ environment }) => environment === 'server',
      ),
    ).toBe(true)
    const { result: read, diagnostics } = await captureDiagnostics(() =>
      describeValue(module.read(), 'MARK_'),
    )
    const logged = warningsAndErrors(diagnostics)
    return {
      read,
      loggedWith: distinct(logged.map(({ severity }) => severity)),
      unidentified: logged.filter(
        (diagnostic) =>
          mockAccessDiagnostics([diagnostic], {
            severity: diagnostic.severity,
            specifier: './widget.client',
            file: 'src/widget.client.ts',
            root: server.root,
          }).length === 0,
      ),
    }
  }

  test('off: the server gets a safe mock, and using it is not reported', async () => {
    expect(await useOnTheServer('off')).toEqual({
      read: 'a safe mock',
      loggedWith: [],
      unidentified: [],
    })
  })

  // Main bug: server code using a mocked client-only import logs nothing (KNOWN-BUGS.md).
  test.each([
    { mockAccess: undefined, severity: 'error' },
    { mockAccess: 'error', severity: 'error' },
    { mockAccess: 'warn', severity: 'warning' },
  ] as const)(
    '$mockAccess: the server gets a safe mock, and using it is reported as an $severity naming the import',
    async ({ mockAccess, severity }) => {
      expect(await useOnTheServer(mockAccess)).toEqual({
        read: 'a safe mock',
        loggedWith: [severity],
        unidentified: [],
      })
    },
  )
})

describe('reachability from the router entry', () => {
  test('only a leak is logged, not the imports a server fn factory uses inside .server()', async () => {
    const server = await startProtectedDevServer(serverFnFactoryApp())
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server)).toEqual([
      originalLocation('client src/leak.ts:2:27', 1),
    ])
  })

  /** `serverFnFactoryApp` without the leak; its factory uses `src/helper.ts` only inside `.server()`. */
  const handlerOnlyHelperApp = () => {
    const app: Record<string, string> = {
      ...serverFnFactoryApp(),
      'src/helper.ts': `import { getSecret } from './secret.server'
import { getRequest } from '@tanstack/react-start/server'
export const readSecret = () => [getSecret(), getRequest()]
`,
      'src/factory.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { readSecret } from './helper'
const mw = createMiddleware({ type: 'function' }).server(({ next }) => {
  return next({ context: { secret: readSecret() } })
})
export const createSecretFn = createServerFn().middleware([mw])
`,
      'src/entry.ts': `export { fn } from './usage'\n`,
    }
    delete app['src/leak.ts']
    return app
  }

  /**
   * Holds the client transform of `src/factory.ts` until the client transformed `src/helper.ts`
   * (the order a loaded machine may take), with Vite's own barrier `waitForRequestsIdle`.
   */
  function helperBeforeFactory(): Plugin {
    let root = ''
    return {
      name: 'helper-before-factory',
      enforce: 'pre',
      configResolved(config) {
        root = config.root
      },
      async transform(_code, id) {
        if (
          this.environment.name !== 'client' ||
          id !== path.join(root, 'src/factory.ts')
        ) {
          return null
        }
        await (this.environment as DevEnvironment).waitForRequestsIdle(id)
        return null
      },
    }
  }

  test.each([
    // Control: without pre-transforms the helper is never transformed for the client.
    [
      'with preTransformRequests off, ',
      { config: { server: { preTransformRequests: false } } },
    ],
    // Main bug: the helper is logged as a client violation, with a trace the client never has (KNOWN-BUGS.md).
    ['', { plugins: [helperBeforeFactory()] }],
  ])(
    '%sa helper a server fn factory module uses only inside .server() is not logged',
    async (_, options) => {
      const server = await startProtectedDevServer(
        handlerOnlyHelperApp(),
        {},
        options,
      )
      const client = await server.load('/src/entry.ts')
      await server.idle()
      expect(Object.keys(client)).not.toContain('/src/helper.ts')
      expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
      expectNothingReportedAbout(server, ['src/helper.ts'])
    },
  )

  test('a denied import reached only from the start entry is mocked and logged', async () => {
    const server = await startProtectedDevServer({
      'src/secret.server.ts': secretServerModule,
      'src/leak.ts': `import { secret } from './secret.server'
export const leak = () => secret()
`,
      'src/start.ts': `import { leak } from './leak'
export const startInstance = { leak }
`,
      'src/entry.ts': `export const getRouter = () => undefined\n`,
    })
    const client = await server.load('/src/start.ts')
    expect(Object.keys(client)).toContain('/src/leak.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server)).toEqual([
      originalLocation('client src/leak.ts:2:27', 1),
    ])
  })

  test('a server fn factory module that also calls a denied import at the top level is logged', async () => {
    const server = await startProtectedDevServer(
      serverFnFactoryApp(factoryTopLevelCall),
    )
    await server.load('/src/entry.ts')
    expect(loggedViolations(server)).toContainEqual(
      originalLocation('client src/factory.ts:9:24', 2),
    )
  })

  test('a server fn factory module reports the surviving denied import at its original import or use', async () => {
    const tail = `export const secret = getSecret()\n`
    const server = await startProtectedDevServer(serverFnFactoryApp(tail))
    await server.load('/src/entry.ts')
    await server.idle()
    expect(loggedViolations(server).sort()).toEqual([
      originalLocation(
        `client src/factory.ts:9:${tail.indexOf('getSecret') + 1}`,
        3,
      ),
      originalLocation('client src/leak.ts:2:27', 1),
    ])
  })

  /** The factory re-exports `src/other.ts`, which calls `getRequest()` at the top level. */
  async function reExportedByAFactory(preTransformRequests?: boolean) {
    const other = `import { getRequest } from '@tanstack/react-start/server'
${factoryTopLevelCall}`
    const app: Record<string, string> = {
      ...serverFnFactoryApp(`export { request } from './other'\n`),
      'src/other.ts': other,
      'src/entry.ts': `export { fn } from './usage'\n`,
    }
    delete app['src/leak.ts']
    const server = await startProtectedDevServer(
      app,
      {},
      { config: { server: { preTransformRequests } } },
    )
    const client = await server.load('/src/entry.ts')
    await server.idle()
    expect(Object.keys(client)).toContain('/src/other.ts')
    return {
      reports: violationsOf(server),
      printed: warningsNaming(server, 'src/other.ts'),
      use: locationIn('src/other.ts', other, 2, 'getRequest()'),
    }
  }

  test('a denied import of a module a server fn factory module re-exports is logged, with a trace to the use', async () => {
    const { reports, printed, use } = await reExportedByAFactory()
    expect(printed).toHaveLength(1)
    expect(reports[0]!.trace.map(({ at }) => at)).toEqual([
      expect.stringMatching(/^src\/entry\.ts\b/),
      expect.stringMatching(/^src\/usage\.ts\b/),
      expect.stringMatching(/^src\/factory\.ts\b/),
      originalLocation(use, 1),
    ])
  })

  // Main bug: the warning names `other.ts:2:24` without its `src/` path (KNOWN-BUGS.md).
  test('a denied import of a module a server fn factory module re-exports is reported at its original import or use, with its path', async () => {
    for (const preTransformRequests of [false, true]) {
      const { reports, use } = await reExportedByAFactory(preTransformRequests)
      expect(reports.map(({ importer }) => importer)).toEqual([
        originalLocation(use, 1),
      ])
    }
  })

  test('a server fn factory module calling a denied file and a denied specifier at the top level reports both at their original imports or uses', async () => {
    const factory = `import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { getSecret } from './secret.server'
import { getRequest } from '@tanstack/react-start/server'
const mw = createMiddleware({ type: 'function' }).server(({ next }) => {
  return next({ context: { secret: getSecret(), req: getRequest() } })
})
export const createSecretFn = createServerFn().middleware([mw])
export const secret = getSecret()
export const request = getRequest()
`
    const server = await startProtectedDevServer({
      ...serverFnFactoryApp(),
      'src/factory.ts': factory,
      'src/entry.ts': `export { fn } from './usage'\n`,
    })
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server).sort()).toEqual([
      originalLocation(
        `client ${locationIn('src/factory.ts', factory, 8, 'getSecret')}`,
        2,
      ),
      originalLocation(
        `client ${locationIn('src/factory.ts', factory, 9, 'getRequest')}`,
        3,
      ),
    ])
  })

  const overlapApp = {
    'src/secret.server.ts': secretServerModule,
    'src/p.ts': secretAndRequest,
    'src/slow.ts': `export const slow = 1\n`,
    'src/q.ts': `import { read, request } from './p'
import { slow } from './slow'
export const q = () => [read(), request(), slow]
`,
    'src/entry.ts': `export * from './q'\n`,
  }

  /**
   * Serves `src/p.ts` while its only importer `src/q.ts` is still being transformed (as
   * `server.warmup` or parallel requests do): a resolver holds `src/q.ts`'s import of `./slow`.
   */
  async function serveWhileItsImporterTransforms() {
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    let holding!: () => void
    const held = new Promise<void>((resolve) => {
      holding = resolve
    })
    const slowResolver: Plugin = {
      name: 'slow-resolver',
      enforce: 'pre',
      async resolveId(source, importer) {
        if (source === './slow' && importer?.endsWith('/src/q.ts')) {
          holding()
          await released
        }
        return null
      },
    }
    const server = await startProtectedDevServer(
      overlapApp,
      {},
      { plugins: [slowResolver] },
    )
    await server.transform('/src/entry.ts')
    const importer = server.transform('/src/q.ts')
    await held
    const served = await server.load('/src/p.ts')
    release()
    await importer
    await server.load('/src/entry.ts')
    return { server, served }
  }

  test('a module served while its only importer is still being transformed has its denied imports mocked and logged at their original imports or uses', async () => {
    const { server, served } = await serveWhileItsImporterTransforms()
    expect(modulesContaining(served, 'MARK_SECRET')).toEqual([])
    const p = overlapApp['src/p.ts']
    expectViolationsAt(server, [
      {
        environment: 'client',
        use: locationIn('src/p.ts', p, 3, 'secret()'),
        also: ['src/p.ts:1'],
      },
      {
        environment: 'client',
        use: locationIn('src/p.ts', p, 4, 'getRequest()'),
        also: ['src/p.ts:2'],
      },
    ])
    for (const report of violationsOf(server)) {
      expect(traceModules(report)).toEqual([
        'src/entry.ts',
        'src/q.ts',
        'src/p.ts',
      ])
    }
  })

  // Main bug: denied imports of warmed-up modules are mocked without a warning (KNOWN-BUGS.md).
  test('a denied import of a module warmed up before its importers is logged once the client loads the app', async () => {
    const server = await startProtectedDevServer(
      deniedFileApp,
      {},
      { config: { server: { warmup: { clientFiles: ['./src/a.ts'] } } } },
    )
    await server.transform('/src/a.ts')
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server)).toEqual([
      originalLocation(`client ${deniedFileUse}`, 1),
    ])
  })

  test.each([
    ['', false],
    // Main bug: with this option, modules loaded after the first server request are mocked without a warning (KNOWN-BUGS.md).
    ['with perEnvironmentStartEndDuringDev, ', true],
  ])(
    '%sa denied import of a module the client loads after the server rendered is logged',
    async (_, perEnvironmentStartEndDuringDev) => {
      const server = await startProtectedDevServer(
        {
          'src/secret.server.ts': secretServerModule,
          'src/late.ts': `import { secret } from './secret.server'
export const read = () => secret()
`,
          'src/a.ts': `export const late = () => import('./late')\n`,
          'src/entry.ts': `export * from './a'\n`,
        },
        {},
        { config: { server: { perEnvironmentStartEndDuringDev } } },
      )
      // What a page loads at start: `load()` would also load the lazy `src/late.ts`.
      await server.transform('/src/entry.ts')
      await server.transform('/src/a.ts')
      await server.load('/src/entry.ts', { environment: 'ssr' })
      await server.load('/src/late.ts')
      expect(loggedViolations(server)).toEqual([
        originalLocation('client src/late.ts:2:27', 1),
      ])
    },
  )
})

describe("an app's client entry, with Start's whole plugin", () => {
  const leak = `import { secret } from './secret.server'
export const leak = () => secret()
`
  /** The router entry imports `src/leak.ts`, which uses the denied file. */
  const leakApp = {
    'src/secret.server.ts': secretServerModule,
    'src/leak.ts': leak,
    'src/client.tsx': `export {}\n`,
    'src/router.ts': `import { leak } from './leak'\nexport const getRouter = () => leak\n`,
  }
  const leakUse = locationIn('src/leak.ts', leak, 2, 'secret()')

  test('a denied import of a module the router entry imports is mocked and logged', async () => {
    const server = await startRecordingApp(leakApp)
    const client = await server.load('/src/router.ts')
    expect(Object.keys(client)).toContain('/src/leak.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server)).toEqual([
      originalLocation(`client ${leakUse}`, 1),
    ])
  })

  test("Start's plugin passes the importProtection option on: onViolation and mockAccess apply", async () => {
    const violations: Array<ViolationInfo> = []
    const server = await startDevServer({
      browser: true,
      plugins: [clientFixturePlugin],
      start: {
        importProtection: {
          mockAccess: 'off',
          onViolation: (info) => {
            violations.push(info as ViolationInfo)
          },
        },
      },
      files: leakApp,
      config: { server: { hmr: false } },
    })
    const { result, diagnostics } = await runViteClient(
      server,
      '/src/router.ts',
      `${probeMockPrelude}
return probeMock(entry.getRouter()(), 'MARK_')`,
    )
    expect(result).toEqual(safeMock)
    expect(warningsAndErrors(diagnostics)).toEqual([])
    expect(receivedViolations(violations, server.root)).toEqual([
      originalLocation(`client ${leakUse}`, 1),
    ])
  })
})

describe("an app's server entry, with Start's whole plugin", () => {
  const handler = `import { widget } from './widget.client'
export const handler = () => widget()
`
  test('a client-only import of a module the router entry imports is mocked on the server and logged', async () => {
    const server = await startRecordingApp({
      'src/widget.client.ts': widgetClient,
      'src/handler.ts': handler,
      'src/router.ts': `import { handler } from './handler'\nexport const getRouter = () => handler\n`,
    })
    const router = await server.import('/src/router.ts')
    expect(String(router.getRouter()())).not.toContain('MARK_CLIENT')
    expect(loggedViolations(server)).toEqual([
      originalLocation(
        `server ${locationIn('src/handler.ts', handler, 2, 'widget()')}`,
        1,
      ),
    ])
  })
})

// Vite's full-bundle dev (`experimental.bundledDev`): Rolldown bundles the client, so a module
// can be transformed before its importers.
describe('full-bundle dev', () => {
  const bundled = { bundledDev: { entry: 'src/entry.ts' } }

  test.each([
    { name: 'its router entry', files: deniedFileApp },
    { name: 'a module of src/routes', files: routesApp },
  ])(
    'a denied file imported from $name is mocked in the client bundle and logged at its original import or use',
    async ({ files }) => {
      const server = await startProtectedDevServer(files, {}, bundled)
      const bundle = await server.clientBundle()
      expect(modulesContaining(bundle, 'MARK_SECRET')).toEqual([])
      expect(loggedViolations(server)).toEqual([
        originalLocation(`client ${deniedFileUse}`, 1),
      ])
    },
  )

  test('denied imports are mocked in the client bundle, and the dev server logs each at its original import or use', async () => {
    const x = `import { getRequest } from '@tanstack/react-start/server'
export const request = () => getRequest()
`
    const server = await startProtectedDevServer(
      {
        ...deniedFileApp,
        'src/x.ts': x,
        'src/entry.ts': `export * from './a'\nexport * from './x'\n`,
      },
      {},
      bundled,
    )
    const bundle = await server.clientBundle()
    expect(modulesContaining(bundle, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server).sort()).toEqual([
      originalLocation(`client ${deniedFileUse}`, 1),
      originalLocation(
        `client ${locationIn('src/x.ts', x, 2, 'getRequest()')}`,
        1,
      ),
    ])
  })

  test.each<[string, Record<string, string>, 'client' | 'ssr', Array<string>]>([
    [
      'the trace of a denied file imported through a chain of modules leads from the router entry',
      {
        'src/secret.server.ts': secretServerModule,
        'src/lib/a.ts': `import { secret } from '../secret.server'
export const read = () => secret()
`,
        'src/b.ts': `export { read } from './lib/a'\n`,
        'src/entry.ts': `export * from './b'\n`,
      },
      'client',
      ['src/entry.ts', 'src/b.ts', 'src/lib/a.ts'],
    ],
    // Main bug: the trace starts at the route module, not the router entry (KNOWN-BUGS.md).
    [
      'the trace of a denied file imported from a module of src/routes leads from the router entry',
      routesApp,
      'client',
      ['src/entry.ts', 'src/routes/page.ts', 'src/a.ts'],
    ],
    // The server still loads modules one by one.
    [
      'the SSR trace of a .client file imported from a module of src/routes leads from the router entry',
      {
        'src/widget.client.ts': widgetClient,
        'src/a.ts': `import { widget } from './widget.client'
export const read = () => widget()
`,
        'src/routes/page.ts': `export { read } from '../a'\n`,
        'src/entry.ts': `export * from './routes/page'\n`,
      },
      'ssr',
      ['src/entry.ts', 'src/routes/page.ts', 'src/a.ts'],
    ],
  ])('%s', async (_, files, environment, trace) => {
    const server = await startProtectedDevServer(files, {}, bundled)
    if (environment === 'ssr') {
      await server.load('/src/entry.ts', { environment })
    } else {
      await server.clientBundle()
    }
    const logged = violationsOf(server).map(traceModules)
    expect(logged).not.toEqual([])
    for (const each of logged) {
      expect(each).toEqual(trace)
    }
  })

  /** The server fn factory module is a denied file; `src/usage.ts` defines a server fn with it. */
  const deniedFactoryApp = {
    'src/factory.server.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
const mw = createMiddleware({ type: 'function' }).server(({ next }) => next())
export const createSecretFn = createServerFn().middleware([mw])
export const marker = 'MARK_SECRET'
`,
    'src/usage.ts': `import { createSecretFn } from './factory.server'
export const fn = createSecretFn().handler(async () => 'data')
`,
    'src/entry.ts': `export { fn } from './usage'\n`,
  }

  test.each<[string, ImportProtectionOptions]>([
    ['', {}],
    // Main bug: with `mockAccess: 'off'`, the client fails to bundle (UNLOADABLE_DEPENDENCY, KNOWN-BUGS.md).
    ['with mockAccess off, ', { mockAccess: 'off' }],
  ])(
    '%sa server fn built with a factory of a denied file gets the mock in the client bundle and is logged at its original import or use',
    async (_, options) => {
      const server = await startProtectedDevServer(
        deniedFactoryApp,
        options,
        bundled,
      )
      const bundle = await server.clientBundle()
      expect(modulesContaining(bundle, 'MARK_SECRET')).toEqual([])
      expect(loggedViolations(server)).toContainEqual(
        originalLocation('client src/usage.ts:2:19', 1),
      )
    },
  )

  // Start's client entry, the bundle's input, imports `src/client.ts`, which may reach
  // modules before the router entry's imports do.
  test('a denied import of a module the bundle input imports before the router entry reaches it is logged at its original import or use', async () => {
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    // Holds the router entry until the bundle resolves src/a.ts's import of the
    // denied file, or 5 s at most.
    const slowEntry: Plugin = {
      name: 'slow-entry',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === './secret.server' && importer?.endsWith('/src/a.ts')) {
          release()
        }
        return null
      },
      async transform(_code, id) {
        if (id.endsWith('/src/entry.ts')) {
          await Promise.race([
            released,
            new Promise((resolve) => setTimeout(resolve, 5_000)),
          ])
        }
        return null
      },
    }
    const server = await startProtectedDevServer(
      {
        ...deniedFileApp,
        'src/page.ts': `export { read } from './a'\n`,
        'src/entry.ts': `export { read } from './page'\n`,
        'src/client.ts': `import { read } from './page'
import * as router from './entry'
export const app = [read, router]
`,
      },
      {},
      { bundledDev: { entry: 'src/client.ts' }, plugins: [slowEntry] },
    )
    const bundle = await server.clientBundle()
    expect(modulesContaining(bundle, 'MARK_SECRET')).toEqual([])
    expect(loggedViolations(server)).toEqual([
      originalLocation(`client ${deniedFileUse}`, 1),
    ])
  })
})

test("a denied import used in a route module is located in the route file's source, with Start's whole plugin", async () => {
  const route = `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../secret.server' /* ORIGINAL_IMPORT */

// a comment that compiling drops
export const Route = createFileRoute('/')({
  loader: () => secret() /* ORIGINAL_LOADER_USE */,
  component: () => 'page',
})
`
  const server = await startRecordingApp({
    'src/secret.server.ts': secretServerModule,
    'src/routes/index.tsx': route,
    'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
  })
  await server.load('/src/router.ts')
  await server.idle()
  const use = locationIn('src/routes/index.tsx', route, 6, 'secret()')
  expectViolationsAt(server, [
    { environment: 'client', use, also: ['src/routes/index.tsx:2'] },
  ])
})

describe('diagnostics', () => {
  test.each([
    {
      name: 'a use of a denied specifier (client)',
      a: `import { getRequest } from '@tanstack/react-start/server'
export const Page = () => <div>{String(getRequest())}</div>
`,
      environment: 'client',
      importProtection: {},
      expected: 'client src/a.tsx:2:40',
    },
    {
      name: 'a use of a file denied by a custom file rule (client)',
      a: `import { secret } from './private/db'
export const Page = () => <div>{String(secret())}</div>
`,
      environment: 'client',
      importProtection: { client: { files: ['**/private/**'] } },
      expected: 'client src/a.tsx:2:40',
    },
    {
      name: 'a use of a denied file in a module without exports (client)',
      a: `import { secret } from './private/db'
console.log(<div>{String(secret())}</div>)
`,
      environment: 'client',
      importProtection: { client: { files: ['**/private/**'] } },
      expected: 'client src/a.tsx:2:26',
    },
    {
      name: 'a client-only marker (SSR)',
      a: `import '@tanstack/react-start/client-only'
export const Page = () => <div>{String(1)}</div>
`,
      environment: 'ssr',
      importProtection: {},
      expected: 'server src/a.tsx:1:8',
      // A report in `src/a.tsx` must be at the marker (SPEC J6.5).
      marker: true,
    },
  ])(
    'in a JSX module, $name is located on its source line',
    async ({ a, environment, importProtection, expected, marker }) => {
      const server = await startProtectedDevServer(
        {
          'src/private/db.ts': secretServerModule,
          'src/a.tsx': a,
          'src/entry.ts': `export * from './a'\n`,
        },
        importProtection,
      )
      await server.load('/src/entry.ts', { environment })
      const inA = loggedViolations(server).filter((violation) =>
        violation.includes(' src/a.tsx'),
      )
      if (marker) {
        // or at the importer's import of the marked module (SPEC J6.5)
        expect(distinct(loggedViolations(server))).toEqual([
          originalLocation(expected, 1, { others: ['src/entry.ts:1'] }),
        ])
        return
      }
      expect(inA).toEqual([originalLocation(expected, 1)])
    },
  )

  // Main bug: the warning points at a line that is not in the source (KNOWN-BUGS.md).
  test('in a JSX module, a use of a denied file imported through a subpath import alias is located on its source line', async () => {
    const server = await startProtectedDevServer({
      'package.json': JSON.stringify({
        name: 'app',
        type: 'module',
        imports: { '#secret': './src/secret.server.ts' },
      }),
      'src/secret.server.ts': secretServerModule,
      'src/a.tsx': `import { secret } from '#secret'
export const Page = () => <div>{String(secret())}</div>
`,
      'src/entry.ts': `export * from './a'\n`,
    })
    const client = await server.load('/src/entry.ts')
    expect(modulesContaining(client, 'MARK_SECRET')).toEqual([])
    // the report naming the resolved path has no location
    expect(loggedViolations(server).filter((v) => /:\d+:\d+$/.test(v))).toEqual(
      [originalLocation('client src/a.tsx:2:40', 1)],
    )
  })

  test('in a JSX module, a use of a specifier denied by a custom pattern rule (client) is located on its source line', async () => {
    const server = await startProtectedDevServer(
      {
        'node_modules/@acme/private/package.json': JSON.stringify({
          name: '@acme/private',
          type: 'module',
          exports: { '.': './index.js' },
        }),
        'node_modules/@acme/private/index.js': `export const secret = () => 'MARK_SECRET'\n`,
        'src/a.tsx': `import { secret } from '@acme/private'
export const Page = () => <div>{String(secret())}</div>
`,
        'src/entry.ts': `export * from './a'\n`,
      },
      { client: { specifiers: ['@acme/*'] } },
    )
    await server.load('/src/entry.ts')
    expect(loggedViolations(server)).toEqual([
      originalLocation('client src/a.tsx:2:40', 1),
    ])
  })

  /** The trace steps of each violation; `src/b.ts` uses the denied file, through `src/a.ts`. */
  async function tracesOfRun(importProtection: ImportProtectionOptions) {
    const server = await startProtectedDevServer(
      {
        'src/secret.server.ts': secretServerModule,
        'src/b.ts': `import { secret } from './secret.server'
export const read = () => secret()
`,
        'src/a.ts': `import { read } from './b'\nexport const page = () => read()\n`,
        'src/entry.ts': `export * from './a'\n`,
      },
      importProtection,
    )
    await server.load('/src/entry.ts')
    const reports = violationsOf(server)
    expect(reports).not.toEqual([])
    return reports.map(({ trace }) =>
      trace.map(({ at, imports }) => ({
        file: at.replace(/(?::\d+)+$/, ''),
        imports,
      })),
    )
  }
  const cutTraces = once(() => tracesOfRun({ maxTraceDepth: 1 }))

  test('with maxTraceDepth, the trace ends at the importer, each step naming the import of the next', async () => {
    for (const trace of await cutTraces()) {
      expect(trace.at(-1)?.file).toBe('src/b.ts')
      for (const [index, step] of trace.slice(0, -1).entries()) {
        expect(step.imports).toBe(
          `./${path.basename(trace[index + 1]!.file, '.ts')}`,
        )
      }
    }
  })

  // Main bug: `maxTraceDepth` does not cut traces (KNOWN-BUGS.md).
  test('with maxTraceDepth, a deeper trace is cut, keeping the importer', async () => {
    for (const trace of await cutTraces()) {
      expect(trace.length).toBeLessThanOrEqual(1 + 1)
      expect(trace.at(-1)?.file).toBe('src/b.ts')
    }
  })
})
