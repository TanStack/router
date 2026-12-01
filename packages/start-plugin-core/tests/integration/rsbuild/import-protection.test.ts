// Import protection on Rsbuild (SPEC J6): dev and build reports, mocks, edits,
// restarts and builds on the persistent cache.
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import {
  diagnosticsOf,
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../../file-end'
import {
  runRsbuildClient,
  startBrowserRsbuildStartDevServerShared,
  startBrowserRsbuildDevServer as startRsbuildDevServer,
} from '../importProtection/client-pages'
import {
  runRsbuildSsr,
  secretServerModule,
  ssrNodeOutput,
} from '../importProtection/hosts'
import { buildStart } from '../../build-start'
import {
  describeValuePrelude,
  expectMockAccess,
} from '../../importProtection/mock-helpers'
import {
  distinct,
  expectMarkerViolation,
  expectPrinted,
  expectViolationsAt,
  isAt,
  locationIn,
  receivedViolations,
  rejection,
  relevantViolations,
  reportedViolations,
  violationLabel,
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { originalLocation } from '../../importProtection/original-location'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { StartBuildError } from '../../build-harness'
import type { ExpectedViolation } from '../../importProtection/start-apps'
import type {
  ImportProtectionOptions,
  ViolationInfo,
} from '../../importProtection/public-types'

const timeout = 60_000
const compileTimeout = timeout
const readSecret = `import { secret } from './secret.server'
export const read = () => secret()
`
// A value import used only as a type, which SWC keeps with `verbatimModuleSyntax`.
const typePositionPage = `import { secret } from './secret.server'
export const typePosition = (value: typeof secret) => value
`
const keepTypeImports = {
  swc: { jsc: { transform: { verbatimModuleSyntax: true } } },
}
const other = (value: number | string) => `export const other = ${value}\n`
const widgetClient = `export const widget = () => 'MARK_CLIENT'\n`
const dbLib = {
  'node_modules/db-lib/package.json': JSON.stringify({
    name: 'db-lib',
    type: 'module',
    exports: { '.': './index.js' },
  }),
  'node_modules/db-lib/index.js': `export const query = () => 'MARK_LIB'\n`,
  'src/a.server.ts': `export const a = () => 'MARK_A'\n`,
}
const clientCode = async (server: RsbuildDevServer) =>
  Object.values(await server.outputs()).join('\n')

describe('Rsbuild dev: a client module importing a .server file', () => {
  const esm = `import { secret } from './secret.server.js'
export const page = () => secret
`
  const commonJs = `const { secret } = require('./secret.server.js')
exports.page = () => secret
`
  const importers = [
    { extension: 'ts', page: esm },
    { extension: 'js', page: esm },
    { extension: 'jsx', page: esm },
    { extension: 'mjs', page: esm },
    { extension: 'cjs', page: commonJs },
    { extension: 'mts', page: esm },
    { extension: 'cts', page: commonJs },
  ]

  let violations: Array<ViolationInfo>
  let server: RsbuildDevServer
  const openServer = closeAfterAll()
  beforeAll(async () => {
    violations = []
    server = await openServer(() =>
      startBrowserRsbuildStartDevServerShared({
        compileTimeout,
        start: {
          importProtection: {
            onViolation: (info) => {
              violations.push(info as ViolationInfo)
            },
          },
        },
        files: {
          'src/secret.server.js': `export const secret = 'MARK_SERVER_SECRET'\n`,
          ...Object.fromEntries(
            importers.map(({ extension, page }) => [
              `src/page.${extension}`,
              page,
            ]),
          ),
          'src/entry.ts': importers
            .map(
              ({ extension }) =>
                `import { page as ${extension} } from './page.${extension}'\nconsole.log(${extension}())\n`,
            )
            .join(''),
        },
      }),
    )
  }, timeout)

  test('the compile succeeds, without the real module', async () => {
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_SERVER_SECRET')
  })

  test.each(importers)(
    'is reported when it is a .$extension file',
    ({ extension }) => {
      expect(
        violations
          .filter((info) => info.importer.endsWith(`/src/page.${extension}`))
          .map((info) => ({
            type: info.type,
            importer: path.relative(server.root, info.importer),
            specifier: info.specifier,
          })),
      ).toEqual([
        {
          type: 'file',
          importer: `src/page.${extension}`,
          specifier: './secret.server.js',
        },
      ])
    },
  )
})

test('Rsbuild dev with Start: a server import of a .client file is mocked on the server and reported', async () => {
  const recorder = violationRecorder()
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    start: { importProtection: recorder.importProtection },
    files: {
      'src/widget.client.ts': widgetClient,
      'src/entry.ts': `import { widget } from './widget.client'
export const read = () => widget()
console.log(read())
`,
    },
  })
  expect(server.errors).toEqual([])
  expect(receivedViolations(recorder.violations, server.root)).toEqual([
    originalLocation('server src/entry.ts:2:27', 1),
  ])
  // A warning at the line of the import or of its use (SPEC J6.3, J6.12)
  expect(
    [1, 2].some(
      (line) =>
        findDiagnostics(server.diagnostics, {
          severity: 'warning',
          file: 'src/entry.ts',
          root: server.root,
          position: { line },
        }).length > 0,
    ),
    'a printed warning at src/entry.ts:1 or :2',
  ).toBe(true)
  const code = async (environment: string) =>
    Object.values(await server.outputs(environment)).join('\n')
  expect(await code('ssr')).not.toContain('MARK_CLIENT')
  expect(await code('client')).toContain('MARK_CLIENT')
})

// `mockAccess` applies to the server mocks of a dev server too (SPEC J6.3).
describe('Rsbuild dev with Start: an SSR import of a .client file: mockAccess', () => {
  /** Calls the mocked `widget` in the SSR output: what it is, and what the call logged. */
  async function useOnTheServer(
    mockAccess: NonNullable<ImportProtectionOptions>['mockAccess'],
  ) {
    const recorder = violationRecorder({ mockAccess })
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      config: ssrNodeOutput,
      start: { importProtection: recorder.importProtection },
      files: {
        'src/widget.client.ts': widgetClient,
        'src/entry.ts': `import { widget } from './widget.client'
export const read = () => widget()
;(globalThis as Record<string, unknown>).read = read
`,
      },
    })
    expect(server.errors).toEqual([])
    expect(reportedViolations({ root: server.root, ...recorder })).toEqual([
      expect.objectContaining({ environment: 'server' }),
    ])
    const ran = await runRsbuildSsr(
      server,
      `${describeValuePrelude}
const logged = []
for (const level of ['warn', 'error']) {
  console[level] = (...args) => logged.push({
    severity: level === 'warn' ? 'warning' : 'error',
    raw: args.map(String),
    text: args.map((arg) => arg instanceof Error ? arg.message : String(arg)).join(' '),
  })
}
return { read: describeValue(globalThis.read(), 'MARK_'), logged }`,
    )
    expect(ran).toEqual({ result: expect.anything() })
    return (ran as { result: { read: string; logged: Array<Diagnostic> } })
      .result
  }

  test.each([
    { mockAccess: undefined, severity: 'error' },
    { mockAccess: 'error', severity: 'error' },
    { mockAccess: 'warn', severity: 'warning' },
  ] as const)(
    '$mockAccess: the server gets a safe mock, and using it is reported as an $severity naming the import',
    async ({ mockAccess, severity }) => {
      const { read, logged } = await useOnTheServer(mockAccess)
      expect(read).toBe('a safe mock')
      expect(distinct(logged.map((diagnostic) => diagnostic.severity))).toEqual(
        [severity],
      )
      expectMockAccess(logged, {
        severity,
        specifier: './widget.client',
        file: 'src/widget.client.ts',
      })
    },
  )

  test('off: the server gets a safe mock, and using it is not reported', async () => {
    expect(await useOnTheServer('off')).toEqual({
      read: 'a safe mock',
      logged: [],
    })
  })
})

describe('Rsbuild dev: behavior', () => {
  test.each<{
    behavior: NonNullable<ImportProtectionOptions>['behavior']
    reportedAs: 'warnings' | 'errors'
  }>([
    { behavior: undefined, reportedAs: 'warnings' },
    { behavior: { build: 'mock' }, reportedAs: 'warnings' },
    { behavior: { dev: 'error' }, reportedAs: 'errors' },
  ])(
    '$behavior: a violation is reported in the compile $reportedAs',
    async ({ behavior, reportedAs }) => {
      const entry = `import { secret } from './secret.server'
console.log(secret())
`
      const recorder = violationRecorder({ behavior })
      const server = await startRsbuildDevServer({
        compileTimeout,
        importProtection: recorder.importProtection,
        files: {
          'src/secret.server.ts': secretServerModule,
          'src/entry.ts': entry,
        },
      })
      const recorded = { root: server.root, ...recorder }
      const [violation, ...others] = violationsOf(recorded)
      expect(others).toEqual([])
      expectViolationsAt(recorded, [
        {
          environment: 'client',
          use: locationIn('src/entry.ts', entry, 2, 'secret()'),
          also: ['src/entry.ts:1'],
        },
      ])
      const severityOf = { warnings: 'warning', errors: 'error' } as const
      const otherSeverity = reportedAs === 'errors' ? 'warnings' : 'errors'
      expectPrinted(
        server.diagnostics,
        server.root,
        violation!,
        severityOf[reportedAs],
      )
      expectNoDiagnostic(server.diagnostics, {
        severity: severityOf[otherSeverity],
        file: 'src/entry.ts',
        root: server.root,
      })
    },
  )
})

describe('Rsbuild dev: reports across rebuilds', () => {
  const app = {
    'src/secret.server.ts': secretServerModule,
    'src/other.ts': other(1),
    'src/entry.ts': `import { secret } from './secret.server'
import { other } from './other'
console.log(secret(), other)
`,
  }
  const violation: ExpectedViolation = {
    environment: 'client',
    use: locationIn('src/entry.ts', app['src/entry.ts'], 3, 'secret()'),
    also: ['src/entry.ts:1'],
  }

  test.each([
    { log: 'once' as const, afterRebuild: [] },
    { log: 'always' as const, afterRebuild: [violationLabel(violation)] },
  ])(
    "log '$log': a rebuild for an unrelated edit reports $afterRebuild",
    async ({ log, afterRebuild }) => {
      const recorder = violationRecorder({ log })
      const server = await startRsbuildDevServer({
        compileTimeout,
        importProtection: recorder.importProtection,
        files: app,
      })
      // A dev server may compile more than once for one edit.
      const reported = (since: number) =>
        relevantViolations(
          {
            root: server.root,
            violations: recorder.violations.slice(since),
          },
          [violation],
        )
      expect(reported(0)).toEqual([violationLabel(violation)])
      const since = recorder.violations.length
      await server.edit({ 'src/other.ts': other(2) })
      expect(server.rebuilt).toContain('src/other.ts')
      expect(reported(since)).toEqual(afterRebuild)
    },
  )

  // Rspack building the edge module witnesses the import; neither rebuild
  // builds it again.
  test.each([
    { log: 'once' as const, again: false },
    { log: 'always' as const, again: true },
  ])(
    "log '$log': a rebuild reports an import SWC keeps again: $again",
    async ({ log, again }) => {
      const recorder = violationRecorder({ log })
      const server = await startRsbuildDevServer({
        compileTimeout,
        config: { tools: keepTypeImports },
        importProtection: recorder.importProtection,
        files: {
          'src/secret.server.ts': secretServerModule,
          'src/other.ts': other(1),
          'src/page.ts': typePositionPage,
          'src/entry.ts': `import { typePosition } from './page'
import { other } from './other'
console.log(typePosition, other)
`,
        },
      })
      const pageViolation: ExpectedViolation = {
        environment: 'client',
        use: 'src/page.ts:1',
      }
      const printed = (since: number) =>
        findDiagnostics(server.diagnostics.slice(since), {
          severity: 'warning',
          file: 'src/page.ts',
          root: server.root,
        })
      expect(server.errors).toEqual([])
      expect(
        relevantViolations({ root: server.root, ...recorder }, [pageViolation]),
      ).toEqual([violationLabel(pageViolation)])
      expect(recorder.violations).toHaveLength(1)
      expect(printed(0)).toHaveLength(1)
      for (const [file, code] of [
        ['src/other.ts', other(2)],
        ['src/page.ts', `${typePositionPage}export const edited = 1\n`],
      ] as const) {
        const asked = recorder.violations.length
        const since = server.diagnostics.length
        await server.edit({ [file]: code })
        expect(server.rebuilt).toContain(file)
        expect(server.rebuilt.filter((built) => /edge\./.test(built))).toEqual(
          [],
        )
        // Each compile since the edit asks once and prints once
        const askedAgain = recorder.violations.slice(asked)
        expect(
          relevantViolations({ root: server.root, violations: askedAgain }, [
            pageViolation,
          ]),
        ).toEqual(again ? [violationLabel(pageViolation)] : [])
        expect(printed(since)).toHaveLength(askedAgain.length)
      }
    },
  )

  // Rspack builds a failed importer again with its old plan (`error`, after an
  // unrelated edit) and keeps the importer of an edited target whose facts are
  // unchanged (`mock`).
  test.each([
    { behavior: 'error' as const, log: 'once' as const, again: false },
    { behavior: 'error' as const, log: 'always' as const, again: true },
    { behavior: 'mock' as const, log: 'once' as const, again: false },
    { behavior: 'mock' as const, log: 'always' as const, again: true },
  ])(
    "behavior '$behavior', log '$log': a compile that keeps the importer's plan asks onViolation again: $again",
    async ({ behavior, log, again }) => {
      const recorder = violationRecorder({ behavior, log })
      const server = await startRsbuildDevServer({
        compileTimeout,
        importProtection: recorder.importProtection,
        files: {
          'src/secret.server.ts': secretServerModule,
          'src/other.ts': other(1),
          'src/page.ts': readSecret,
          'src/entry.ts': `import { read } from './page'
import { other } from './other'
console.log(read(), other)
`,
        },
      })
      const pageViolation: ExpectedViolation = {
        environment: 'client',
        use: locationIn('src/page.ts', readSecret, 2, 'secret()'),
        also: ['src/page.ts:1'],
      }
      const printed = (since: number) =>
        findDiagnostics(server.diagnostics.slice(since), {
          severity: behavior === 'error' ? 'error' : 'warning',
          file: 'src/page.ts',
          root: server.root,
        })
      expect(recorder.violations).toHaveLength(1)
      expect(printed(0)).toHaveLength(1)
      const asked = recorder.violations.length
      const since = server.diagnostics.length
      await server.edit(
        behavior === 'error'
          ? { 'src/other.ts': other(2) }
          : {
              'src/secret.server.ts': `export const secret = () => 'MARK_SECRET_2'\n`,
            },
      )
      expect(server.rebuilt.includes('src/page.ts')).toBe(behavior === 'error')
      const askedAgain = recorder.violations.slice(asked)
      expect(
        relevantViolations({ root: server.root, violations: askedAgain }, [
          pageViolation,
        ]),
      ).toEqual(again ? [violationLabel(pageViolation)] : [])
      if (again) {
        expect(printed(since)).toHaveLength(askedAgain.length)
      }
      if (behavior === 'error') {
        expect(printed(since)).not.toEqual([])
      }
    },
  )

  // SPEC G5: the compile ends, with an error.
  test.each([
    { module: 'the entry module', file: 'src/entry.ts' },
    { module: 'an imported module', file: 'src/other.ts' },
  ])('a compile in which $module is missing fails', async ({ file }) => {
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: {},
      files: app,
    })
    const since = server.diagnostics.length
    await server.edit({ [file]: null })
    const errors = findDiagnostics(server.diagnostics.slice(since), {
      severity: 'error',
    })
    expect(errors).not.toEqual([])
  })

  test('a denied specifier that an edit makes resolve elsewhere is reported again, never with its old target', async () => {
    const resolved: Array<string | undefined> = []
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: {
        client: { specifiers: [/^\.\/lib$/] },
        onViolation: (info) => {
          resolved.push(
            (info as ViolationInfo).resolved?.replace(/^.*\/(?=src\/)/, ''),
          )
        },
      },
      files: {
        'src/lib.ts': `export const lib = 1\n`,
        'src/entry.ts': `import { lib } from './lib'\nconsole.log(lib)\n`,
      },
    })
    // `resolved` is optional for a specifier violation (SPEC J6.5, §5.14).
    expect(resolved).toHaveLength(1)
    expect([undefined, 'src/lib.ts']).toContain(resolved[0])
    await server.edit({
      'src/lib.ts': null,
      'src/lib/index.ts': `export const lib = 2\n`,
      'src/entry.ts': `import { lib } from './lib'\nconsole.log(lib, 2)\n`,
    })
    // The edit may compile `./lib` resolving nowhere in between (SPEC §8).
    const sinceEdit = resolved.slice(1)
    expect(sinceEdit).not.toEqual([])
    const given = sinceEdit.filter((target) => target !== undefined)
    expect(given).toEqual(given.map(() => 'src/lib/index.ts'))
    if (resolved[0] !== undefined) {
      expect(sinceEdit.at(-1)).toBe('src/lib/index.ts')
    }
  })
})

// Upstream #8798: a warm `rsbuild dev` restart fails like the build.
test.for([
  ['the client still gets the mock, and the violation is reported', undefined],
  ...(['once', 'always'] as const).map(
    (log) =>
      [`an import SWC keeps is reported again (log '${log}')`, log] as const,
  ),
] as const)(
  'Rsbuild dev restarted on its persistent cache: %s',
  async ([, log]) => {
    const kept = log !== undefined
    const page = kept ? typePositionPage : readSecret
    const recorder = violationRecorder(kept ? { behavior: 'mock', log } : {})
    const first = await startRsbuildDevServer({
      compileTimeout,
      config: {
        performance: { buildCache: true },
        ...(kept ? { tools: keepTypeImports } : {}),
      },
      importProtection: recorder.importProtection,
      files: {
        'src/secret.server.ts': secretServerModule,
        'src/page.ts': page,
        'src/entry.ts': kept
          ? `import { typePosition } from './page'\nconsole.log(typePosition)\n`
          : `import { read } from './page'\nconsole.log(read())\n`,
      },
    })
    const violation: ExpectedViolation = kept
      ? { environment: 'client', use: 'src/page.ts:1' }
      : {
          environment: 'client',
          use: locationIn('src/page.ts', page, 2, 'secret()'),
          also: ['src/page.ts:1'],
        }
    expect(first.errors).toEqual([])
    expect(
      relevantViolations({ root: first.root, ...recorder }, [violation]),
    ).toEqual([violationLabel(violation)])
    const since = recorder.violations.length
    const server = await first.restart()
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_SECRET')
    expect(
      relevantViolations(
        { root: server.root, violations: recorder.violations.slice(since) },
        [violation],
      ),
    ).toEqual([violationLabel(violation)])
    if (kept) {
      expect(recorder.violations.slice(since)).toHaveLength(1)
      expect(
        findDiagnostics(server.diagnostics, {
          severity: 'warning',
          file: 'src/page.ts',
          root: server.root,
        }),
      ).toHaveLength(1)
    }
  },
)

// ip-impl-recheck-gemini.md: an edge module restored as allowed, once nothing allows it.
test('Rsbuild dev restarted on its persistent cache without the allowImport that allowed an import: the client gets the mock', async () => {
  const importProtection: ImportProtectionOptions = { allowImport: () => true }
  const first = await startRsbuildDevServer({
    compileTimeout,
    config: { performance: { buildCache: true } },
    importProtection,
    files: {
      'src/secret.server.ts': secretServerModule,
      'src/page.ts': readSecret,
      'src/entry.ts': `import { read } from './page'\nconsole.log(read())\n`,
    },
  })
  expect(first.errors).toEqual([])
  expect(await clientCode(first)).toContain('MARK_SECRET')
  delete importProtection.allowImport
  const server = await first.restart()
  expect(server.errors).toEqual([])
  expect(await clientCode(server)).not.toContain('MARK_SECRET')
})

// host-merged-confirm-gemini.md: a restored edge module is judged by the restarted session's allowImport.
test('Rsbuild dev restarted on its persistent cache with an allowImport that allows an import: the client gets the real module', async () => {
  const importProtection: ImportProtectionOptions = {}
  const first = await startRsbuildDevServer({
    compileTimeout,
    config: { performance: { buildCache: true } },
    importProtection,
    files: {
      'src/secret.server.ts': secretServerModule,
      'src/page.ts': readSecret,
      'src/entry.ts': `import { read } from './page'\nconsole.log(read())\n`,
    },
  })
  expect(first.errors).toEqual([])
  expect(await clientCode(first)).not.toContain('MARK_SECRET')
  const asked: Array<string> = []
  importProtection.allowImport = (info) => {
    asked.push(info.specifier)
    return true
  }
  const server = await first.restart()
  expect(server.errors).toEqual([])
  expect(await clientCode(server)).toContain('MARK_SECRET')
  expect(asked).toEqual(['./secret.server'])
})

test('Rsbuild dev restarted on its persistent cache, then edited: the exempt import stays real, the denied one the mock', async () => {
  const recorder = violationRecorder({ exclude: ['src/generated/**'] })
  const first = await startRsbuildDevServer({
    compileTimeout,
    config: { performance: { buildCache: true } },
    importProtection: recorder.importProtection,
    files: {
      'src/generated/registry.ts': `import { secret } from '../lib/db.server'\nexport const registry = () => secret()\n`,
      'src/lib/db.server.ts': `export const secret = () => 'MARK_DB_1'\n`,
      'src/secret.server.ts': secretServerModule,
      'src/page.ts': readSecret,
      'src/other.ts': other(`'MARK_OTHER_1'`),
      'src/entry.ts': `import { read } from './page'
import { registry } from './generated/registry'
import { other } from './other'
console.log(read(), registry(), other)
`,
    },
  })
  const violation: ExpectedViolation = {
    environment: 'client',
    use: locationIn('src/page.ts', readSecret, 2, 'secret()'),
    also: ['src/page.ts:1'],
  }
  expect(first.errors).toEqual([])
  const since = recorder.violations.length
  const server = await first.restart()
  const marks = async () => {
    const code = await clientCode(server)
    return [
      'MARK_DB_1',
      'MARK_DB_2',
      'MARK_DB_3',
      'MARK_SECRET',
      'MARK_OTHER_1',
      'MARK_OTHER_2',
    ].filter((mark) => code.includes(mark))
  }
  expect(server.errors).toEqual([])
  expect(await marks()).toEqual(['MARK_DB_1', 'MARK_OTHER_1'])
  expect(
    relevantViolations(
      { root: server.root, violations: recorder.violations.slice(since) },
      [violation],
    ),
  ).toEqual([violationLabel(violation)])

  for (const [edit, expected] of [
    [
      { 'src/lib/db.server.ts': `export const secret = () => 'MARK_DB_2'\n` },
      ['MARK_DB_2', 'MARK_OTHER_1'],
    ],
    [
      { 'src/other.ts': other(`'MARK_OTHER_2'`) },
      ['MARK_DB_2', 'MARK_OTHER_2'],
    ],
    [
      { 'src/lib/db.server.ts': `export const secret = () => 'MARK_DB_3'\n` },
      ['MARK_DB_3', 'MARK_OTHER_2'],
    ],
  ] as const) {
    await server.edit(edit)
    expect(server.errors).toEqual([])
    expect(await marks()).toEqual(expected)
  }
})

// Dev edits reclassify (SPEC J6.13); upstream #8801.
describe('Rsbuild dev: an edit that makes an import a violation', () => {
  const marker = `import '@tanstack/react-start/server-only'\n`
  /** `src/a.ts` uses `widget` of `src/b.ts`, which starts with `head`. */
  const markedApp = (head: string) => ({
    'src/b.ts': `${head}export const widget = () => 'MARK_B_CODE'\n`,
    'src/a.ts': `import { widget } from './b'
export const read = () => widget()
`,
    'src/entry.ts': `import { read } from './a'\nconsole.log(read())\n`,
  })
  const markerViolation: ExpectedViolation = {
    environment: 'client',
    use: 'src/a.ts:2:27',
    also: ['src/a.ts:1', 'src/b.ts:1'],
  }

  test('a new import of a .server file in a module the client bundles is reported and mocked', async () => {
    const recorder = violationRecorder()
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      files: {
        'src/secret.server.ts': secretServerModule,
        'src/a.ts': `export const read = () => 'MARK_A'\n`,
        'src/entry.ts': `import { read } from './a'\nconsole.log(read())\n`,
      },
    })
    expect(server.errors).toEqual([])
    expect(recorder.violations).toEqual([])
    await server.edit({ 'src/a.ts': readSecret })
    expect(server.errors).toEqual([])
    const use = locationIn('src/a.ts', readSecret, 2, 'secret()')
    expect(
      relevantViolations({ root: server.root, ...recorder }, [
        { environment: 'client', use, also: ['src/a.ts:1'] },
      ]),
    ).toEqual([`client ${use}`])
    expect(await clientCode(server)).not.toContain('MARK_SECRET')
  })

  test('an edit that marks an imported module server-only, the importer unchanged, is reported and the importer gets the mock', async () => {
    const recorder = violationRecorder()
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      files: markedApp(''),
    })
    expect(server.errors).toEqual([])
    expect(recorder.violations).toEqual([])
    expect(await clientCode(server)).toContain('MARK_B_CODE')
    await server.edit({ 'src/b.ts': markedApp(marker)['src/b.ts'] })
    expect(server.errors).toEqual([])
    expect(
      relevantViolations({ root: server.root, ...recorder }, [markerViolation]),
    ).toEqual([violationLabel(markerViolation)])
    expect(await clientCode(server)).not.toContain('MARK_B_CODE')
  })

  // `b.ts` stays in the client through the context module, so it is reported
  // on its own once the importer's rebuild takes the mock.
  test('an edit that marks a module also brought by a context module reports the module once its importer is built again', async () => {
    const recorder = violationRecorder()
    const app = markedApp('')
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      files: {
        ...app,
        'src/entry.ts': `${app['src/entry.ts']}const ctx = import.meta.webpackContext('./', { recursive: false, regExp: /^\\.\\/b\\.ts$/ })
console.log(ctx.keys().map((key) => ctx(key)))
`,
      },
    })
    expect(server.errors).toEqual([])
    expect(recorder.violations).toEqual([])
    await server.edit({ 'src/b.ts': markedApp(marker)['src/b.ts'] })
    expect(
      relevantViolations({ root: server.root, ...recorder }, [
        markerViolation,
        { environment: 'client', use: 'src/b.ts' },
      ]).sort(),
    ).toEqual(['client src/a.ts:2:27', 'client src/b.ts'])
    expect(await clientCode(server)).not.toContain('MARK_B_CODE')
  })

  test('an edit that removes the marker, the importer unchanged, gives the importer the module', async () => {
    const recorder = violationRecorder()
    const server = await startRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      files: markedApp(marker),
    })
    expect(
      relevantViolations({ root: server.root, ...recorder }, [markerViolation]),
    ).toEqual([violationLabel(markerViolation)])
    expect(await clientCode(server)).not.toContain('MARK_B_CODE')
    const since = recorder.violations.length
    await server.edit({ 'src/b.ts': markedApp('')['src/b.ts'] })
    expect(server.errors).toEqual([])
    expect(recorder.violations.slice(since)).toEqual([])
    expect(await clientCode(server)).toContain('MARK_B_CODE')
  })
})

// `source.transformImport` rewrites `import { button } from 'ui-lib'` to
// `ui-lib/button` first: specifier rules match what the user wrote, file and
// marker rules the rewritten target (SPEC J6.1, J6.5).
describe('Rsbuild build: an import source.transformImport rewrites', () => {
  /** `ui-lib/button.js` starts with `head`; with `local`, `ui-lib` is a project directory. */
  const build = (
    importProtection: ImportProtectionOptions,
    { head = '', local = false } = {},
  ) => {
    const dir = local ? 'src/ui-lib' : 'node_modules/ui-lib'
    return buildStart({
      bundler: 'rsbuild',
      files: {
        'node_modules/ui-lib/package.json': JSON.stringify({
          name: 'ui-lib',
          type: 'module',
          exports: { '.': './index.js', './*': './*.js' },
        }),
        [`${dir}/index.js`]: `export { button } from './button.js'\n`,
        [`${dir}/button.js`]: `${head}export const button = () => 'MARK_SECRET'\n`,
        'src/entry.ts': `import { button } from 'ui-lib'
export const read = () => button()
`,
      },
      entry: 'src/entry.ts',
      start: { importProtection },
      rsbuildConfig: {
        resolve: local ? { alias: { 'ui-lib': `./${dir}` } } : {},
        source: {
          transformImport: [
            {
              libraryName: 'ui-lib',
              customName: 'ui-lib/{{ member }}',
              transformToDefaultImport: false,
            },
          ],
        },
      },
    })
  }

  // A rewritten import may have no location (SPEC §5.14).
  const atImportOrUse = expect.toSatisfy(
    (importer: string) =>
      ['src/entry.ts:2:27', 'src/entry.ts:1', 'src/entry.ts'].some((place) =>
        isAt(importer, place),
      ),
    'the import of ui-lib or the use button() in src/entry.ts',
  )

  let fileRuleError: Promise<StartBuildError> | undefined
  const fileRuleDenied = () =>
    // `excludeFiles: []`: the checks see dependencies (J6.10).
    (fileRuleError ??= rejection(
      build({ client: { files: ['**/ui-lib/button.js'], excludeFiles: [] } }),
    ))

  test('the file rule denies the module it resolves to: the build fails, naming the importer', async () => {
    expect(reportedViolations(await fileRuleDenied())).toEqual([
      {
        environment: 'client',
        importer: expect.stringMatching(/^src\/entry\.ts\b/),
      },
    ])
  })

  // Main bug: the code frame's caret points at the wrong column (KNOWN-BUGS.md).
  test('the file rule denies the module it resolves to: the importer is reported at the import or the use', async () => {
    expect(reportedViolations(await fileRuleDenied())).toEqual([
      { environment: 'client', importer: atImportOrUse },
    ])
  })

  test('the module it resolves to is marked server-only: the build fails, naming the module and the importer', async () => {
    const error = await rejection(
      build(
        {},
        {
          head: `import '@tanstack/react-start/server-only'\n`,
          local: true,
        },
      ),
    )
    const [report, ...others] = violationsOf(error)
    expect(others).toEqual([])
    expect(report!.environment).toBe('client')
    expectMarkerViolation(report!, {
      marker: 'src/ui-lib/button.js:1',
      use: 'src/entry.ts:2:27',
      imports: ['src/entry.ts:1'],
    })
  })

  // Main bug: a specifier rule on a library in source.transformImport is bypassed (KNOWN-BUGS.md).
  test('denied as written, the build fails on it, reporting the importer at the import or the use', async () => {
    expect(
      reportedViolations(
        await rejection(build({ client: { specifiers: ['ui-lib'] } })),
      ),
    ).toEqual([{ environment: 'client', importer: atImportOrUse }])
  })
})

// A request with inline loaders is judged as the file and specifier of its last segment.
describe('Rsbuild build: an import with webpack inline loaders', () => {
  const inlineLoaderBuild = (
    specifier: string,
    importProtection: ImportProtectionOptions = {},
  ) =>
    buildStart({
      bundler: 'rsbuild',
      files: {
        'src/secret.server.js': secretServerModule,
        'node_modules/secret-lib/package.json': JSON.stringify({
          name: 'secret-lib',
          type: 'module',
          exports: './index.js',
        }),
        'node_modules/secret-lib/index.js': secretServerModule,
        'src/entry.ts': `import { secret } from ${JSON.stringify(specifier)}
export const read = () => secret()
`,
      },
      entry: 'src/entry.ts',
      start: { importProtection },
    })
  const namesTheImporter = [
    {
      environment: 'client',
      importer: expect.stringMatching(/^src\/entry\.ts\b/),
    },
  ]

  test.each([
    '!!./secret.server.js',
    '-!./secret.server.js',
    '!./secret.server.js',
  ])(
    'the file rule denies %s: the build fails, naming the importer',
    async (specifier) => {
      expect(
        reportedViolations(await rejection(inlineLoaderBuild(specifier))),
      ).toEqual(namesTheImporter)
    },
  )

  test('a denied specifier behind inline loaders: the build fails, naming the importer', async () => {
    expect(
      reportedViolations(
        await rejection(
          inlineLoaderBuild('!!secret-lib', {
            client: { specifiers: ['secret-lib'] },
          }),
        ),
      ),
    ).toEqual(namesTheImporter)
  })
})

test('Rsbuild build --watch: a rebuild for an unrelated edit fails on the violation again', async () => {
  const entry = `import { secret } from './secret.server'
import { other } from './other'
export const read = () => secret() + other
`
  const error = await rejection(
    buildStart({
      bundler: 'rsbuild',
      files: {
        'src/secret.server.ts': secretServerModule,
        'src/other.ts': other(1),
        'src/entry.ts': entry,
      },
      entry: 'src/entry.ts',
      watchEdits: { 'src/other.ts': other(2) },
    }),
  )
  expectViolationsAt(error, [
    {
      environment: 'client',
      use: locationIn('src/entry.ts', entry, 3, 'secret()'),
      also: ['src/entry.ts:1'],
    },
  ])
})

// Upstream #8798: restored importers must still resolve their edge modules.
describe('Rsbuild build: restored from the persistent cache', () => {
  // The importer is not the entry: its traces have a step through the entry.
  const page = `import { secret } from './secret.server'
import { query } from './db'
import './effect.server'
export const read = () => [secret(), query()]
`
  const app = {
    'src/secret.server.ts': secretServerModule,
    'src/db.ts': `import '@tanstack/react-start/server-only'
export const query = () => 'MARK_DB'
`,
    'src/effect.server.ts': `;(globalThis as Record<string, unknown>).effect = 'MARK_EFFECT'\n`,
    'src/page.ts': page,
    'src/entry.ts': `export { read } from './page'\n`,
  }
  const expected: Array<ExpectedViolation> = [
    {
      environment: 'client',
      use: locationIn('src/page.ts', page, 4, 'secret()'),
      also: ['src/page.ts:1'],
    },
    {
      environment: 'client',
      use: locationIn('src/page.ts', page, 4, 'query()'),
      also: ['src/page.ts:2', 'src/db.ts:1'],
    },
    {
      environment: 'client',
      use: 'src/page.ts:3',
    },
  ]
  const cached = (importProtection: ImportProtectionOptions, builds = 1) =>
    buildStart({
      bundler: 'rsbuild',
      builds,
      rsbuildConfig: { performance: { buildCache: true } },
      files: app,
      entry: 'src/entry.ts',
      start: { importProtection },
    })
  const tracesOf = (violations: Array<ViolationInfo>) =>
    distinct(violations.map((info) => JSON.stringify(info.trace))).sort()
  const unresolved = (diagnostics: Array<Diagnostic>) =>
    diagnostics
      .filter((d) => /Can't resolve|Module not found/i.test(d.text))
      .map((d) => d.text)

  test('error behaviour: the build fails on the same violations', async () => {
    const error = await rejection(cached({}, 2))
    expect(unresolved(error.diagnostics)).toEqual([])
    expectViolationsAt(error, expected)
  })

  test('mock behaviour: the build succeeds with the same warnings and mocks', async () => {
    const cold = await cached({ behavior: 'mock' })
    const coldWarnings = cold.client.warnings.map((w) => w.text).sort()
    const coldViolations = receivedViolations(cold.violations, cold.root)
    const coldTraces = tracesOf(cold.violations)
    const warm = await cold.rebuild()
    expect(unresolved(warm.diagnostics)).toEqual([])
    expectViolationsAt(warm, expected)
    expect(receivedViolations(warm.violations, warm.root)).toEqual(
      coldViolations,
    )
    expect(tracesOf(warm.violations)).toEqual(coldTraces)
    expect(warm.client.warnings.map((w) => w.text).sort()).toEqual(coldWarnings)
    expect(warm.client.where(/MARK_SECRET|MARK_DB|MARK_EFFECT/)).toBe('nowhere')
  })

  test('an exempt importer keeps the real module of a denied file edited between builds', async () => {
    const cold = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: { performance: { buildCache: true } },
      files: {
        'src/generated/registry.ts': `import { secret } from '../lib/db.server'
export const registry = () => secret()
`,
        'src/lib/db.server.ts': `export const secret = () => 'MARK_SECRET_1'\n`,
        'src/entry.ts': `export { registry } from './generated/registry'\n`,
      },
      entry: 'src/entry.ts',
      start: { importProtection: { exclude: ['src/generated/**'] } },
    })
    expect(cold.client.where('MARK_SECRET_1')).not.toBe('nowhere')
    const warm = await cold.rebuild({
      'src/lib/db.server.ts': `export const secret = () => 'MARK_SECRET_2'\n`,
    })
    expect(warm.violations).toEqual([])
    expect(warm.client.where('MARK_SECRET_2')).not.toBe('nowhere')
  })

  test('allowImport -> true: the warm build asks again and bundles the real modules', async () => {
    let asked: Array<string> = []
    const cold = await cached({
      allowImport: (info) => {
        asked.push(info.specifier)
        return true
      },
    })
    const coldAsked = [...asked].sort()
    expect(cold.violations).toEqual([])
    asked = []
    const warm = await cold.rebuild()
    expect(unresolved(warm.diagnostics)).toEqual([])
    expect([...asked].sort()).toEqual(coldAsked)
    expect(warm.violations).toEqual([])
    for (const mark of ['MARK_SECRET', 'MARK_DB', 'MARK_EFFECT']) {
      expect(warm.client.where(new RegExp(mark))).not.toBe('nowhere')
    }
  })

  test('an edit adding a second import of an allowed module: the warm build keeps the first one allowed', async () => {
    const cold = await cached({ allowImport: () => true })
    const warm = await cold.rebuild({
      'src/page.ts': `${page}export const later = () => import('./secret.server')\n`,
    })
    expect(warm.violations).toEqual([])
    expect(warm.client.where(/MARK_SECRET/)).not.toBe('nowhere')
  })

  test('allowImport changing its answer: the warm build follows it, both ways', async () => {
    let answer = true
    const told: Array<string> = []
    const cold = await cached({
      behavior: 'mock',
      mockAccess: 'off',
      allowImport: () => answer,
      onViolation: (info) => {
        told.push(info.specifier)
      },
    })
    expect(cold.client.where(/MARK_SECRET/)).not.toBe('nowhere')
    expect(told).toEqual([])
    answer = false
    const denied = await cold.rebuild()
    expect(unresolved(denied.diagnostics)).toEqual([])
    expect(denied.client.where(/MARK_SECRET|MARK_DB|MARK_EFFECT/)).toBe(
      'nowhere',
    )
    expect([...told].sort()).toEqual([
      './db',
      './effect.server',
      './secret.server',
    ])
    answer = true
    told.length = 0
    const allowed = await denied.rebuild()
    expect(unresolved(allowed.diagnostics)).toEqual([])
    for (const mark of ['MARK_SECRET', 'MARK_DB', 'MARK_EFFECT']) {
      expect(allowed.client.where(new RegExp(mark))).not.toBe('nowhere')
    }
    expect(told).toEqual([])
  })
})

// host-merged-v1.md §1: an allowed edge's real module keeps its package's effects, as without import protection.
test('Rsbuild build, an app that declares sideEffects: false: an import allowImport allows keeps the effects of its package', async () => {
  const built = await buildStart({
    bundler: 'rsbuild',
    sideEffects: false,
    files: {
      'node_modules/effect-lib/package.json': JSON.stringify({
        name: 'effect-lib',
        type: 'module',
        main: 'index.js',
      }),
      'node_modules/effect-lib/index.js': `;globalThis.effect = 'MARK_LIB_EFFECT'
export const value = () => 'MARK_LIB_VALUE'
`,
      'src/page.ts': `import { value } from 'effect-lib'
export const used = () => 'MARK_USED'
export const unused = () => value()
`,
      'src/entry.ts': `export { used } from './page'\n`,
    },
    entry: 'src/entry.ts',
    start: {
      importProtection: {
        client: { specifiers: ['effect-lib'] },
        allowImport: () => true,
      },
    },
  })
  expect(built.violations).toEqual([])
  expect(built.client.where(/MARK_USED/)).not.toBe('nowhere')
  expect(built.client.where(/MARK_LIB_EFFECT/)).not.toBe('nowhere')
})

test('Rsbuild dev: the client mock of each denied import reports its own use in the browser console', async () => {
  const server = await startRsbuildDevServer({
    compileTimeout,
    importProtection: { client: { specifiers: ['db-lib'] } },
    files: {
      ...dbLib,
      'src/b.server.ts': `export const b = () => 'MARK_B'\n`,
      'src/entry.ts': `import { a } from './a.server'
import { b } from './b.server'
import { query } from 'db-lib'
console.log(a(), b(), query())
`,
    },
  })
  expect(server.errors).toEqual([])
  const messages = await runRsbuildClient(server, { levels: true })
  expect(messages.filter((message) => message.includes('MARK_'))).toEqual([])
  const logged = consoleDiagnostics(messages)
  for (const denied of [
    { specifier: './a.server', file: 'src/a.server.ts' },
    { specifier: './b.server', file: 'src/b.server.ts' },
    { specifier: 'db-lib' },
  ]) {
    expectMockAccess(logged, { severity: 'error', ...denied })
  }
})

/** What a client run logged (`runRsbuildClient` with `levels`), as diagnostics by console method. */
function consoleDiagnostics(messages: Array<string>): Array<Diagnostic> {
  return messages.flatMap((message) => {
    const [, level, text] = /^(\w+): ([\s\S]*)$/.exec(message)!
    return diagnosticsOf(
      text!,
      level === 'error' ? 'error' : level === 'warn' ? 'warning' : 'info',
    )
  })
}

describe('Rsbuild dev: mockAccess', () => {
  test.each<{
    mockAccess: NonNullable<ImportProtectionOptions>['mockAccess']
    reports: Array<'error' | 'warning'>
  }>([
    { mockAccess: undefined, reports: ['error'] },
    { mockAccess: 'error', reports: ['error'] },
    { mockAccess: 'warn', reports: ['warning'] },
    { mockAccess: 'off', reports: [] },
  ])(
    '$mockAccess: the use of a mocked import is reported as $reports',
    async ({ mockAccess, reports }) => {
      const server = await startRsbuildDevServer({
        compileTimeout,
        importProtection: {
          mockAccess,
          client: { specifiers: ['db-lib'] },
        },
        files: {
          ...dbLib,
          'src/entry.ts': `import { a } from './a.server'
import { query } from 'db-lib'
console.log(a(), query())
`,
        },
      })
      expect(server.errors).toEqual([])
      const messages = await runRsbuildClient(server, { levels: true })
      expect(messages.filter((message) => message.includes('MARK_'))).toEqual(
        [],
      )
      const logged = consoleDiagnostics(messages).filter(
        ({ severity }) => severity !== 'info',
      )
      expect(
        distinct(logged.map(({ severity }) => severity)),
        messages.join('\n'),
      ).toEqual(reports)
      for (const severity of reports) {
        for (const denied of [
          { specifier: './a.server', file: 'src/a.server.ts' },
          { specifier: 'db-lib' },
        ]) {
          expectMockAccess(logged, { severity, ...denied })
        }
      }
    },
  )
})
