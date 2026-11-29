/** Import protection in a real Start build (Vite and Rsbuild): violations, default rules and invalid markers. */
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../../file-end'
import { buildStartShared, startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  expectMarkerViolation,
  expectPrinted,
  expectViolationsAt,
  rejection,
  reportedViolations,
  violationsOf,
} from '../../importProtection/start-apps'
import {
  clientOnlyMarked,
  clientRead,
  deniedModules,
  everyChannel,
  secretServerModule,
} from './hosts'
import type { StartBuild, StartBuildError } from '../../build-harness'

/** Options of a build that fails on a violation, denying `files` to the client. */
function importProtection(files: Array<string> = []) {
  return { importProtection: { behavior: 'error', client: { files } } } as const
}

type DeniedModule = keyof typeof deniedModules

/** An app whose client entry `src/entry.ts` uses `denied`. */
function appUsing(denied: DeniedModule) {
  const { importedAs, files } = deniedModules[denied]
  return {
    ...files,
    'src/entry.ts': `import { secret } from '${importedAs}'
export const read = () => secret()
`,
  }
}

/** The one violation of a failed build and its rule, printed at its location (SPEC §5.7). */
async function failureReport(build: Promise<StartBuild>) {
  const error = await rejection(build)
  const [report, ...others] = violationsOf(error)
  expect(others).toEqual([])
  expectPrinted(error.diagnostics, error.root, report!, 'error')
  return { ...report!, rule: String(error.violations[0]!.pattern) }
}

describe.each(startBundlers)('%s build', (bundler) => {
  // Issue #8102.
  test('a denied re-export barrel the client uses fails the build', async () => {
    const report = await failureReport(
      buildStart({
        bundler,
        files: {
          'src/secret.ts': `export const secret = () => 'MARK_SECRET' + Math.random()\n`,
          'src/barrel.ts': `export { secret } from './secret'\n`,
          'src/entry.ts': `import { secret } from './barrel'\nexport const read = () => secret()\n`,
        },
        entry: 'src/entry.ts',
        start: importProtection(['**/barrel.ts']),
      }),
    )
    expect(report.environment).toBe('client')
    expect(report.importer).toMatch(/^src\/entry\.ts/)
  })

  test('a dependency import protection includes fails the build with the denied import it uses', async () => {
    const report = await failureReport(
      buildStart({
        bundler,
        files: {
          'node_modules/lib/package.json': JSON.stringify({
            name: 'lib',
            type: 'module',
            exports: './index.js',
          }),
          'node_modules/lib/index.js': `import { secret } from './secret.js'\nexport const read = () => secret()\n`,
          'node_modules/lib/secret.js': `export const secret = () => 'MARK_SECRET' + Math.random()\n`,
          'src/entry.ts': `export { read } from 'lib'\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: {
            behavior: 'error',
            include: ['src/**', 'node_modules/lib/**'],
            client: { files: ['**/lib/secret.js'], excludeFiles: [] },
          },
        },
      }),
    )
    expect(report.environment).toBe('client')
    expect(report.importer).toMatch(/^node_modules\/lib\/index\.js/)
  })

  test('a file with both a server-only and a client-only marker fails the build, naming the file', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/both.ts': `import '@tanstack/react-start/server-only'
import '@tanstack/react-start/client-only'
export const value = 1
`,
          'src/entry.ts': `import { value } from './both'\nexport const read = () => value\n`,
        },
        entry: 'src/entry.ts',
        start: importProtection(),
      }),
    )
    expectDiagnostic(everyChannel(error), {
      severity: 'error',
      file: 'src/both.ts',
    })
  })
})

describe.each(startBundlers)('%s build, default rules', (bundler) => {
  /** One failing build per environment; each case in `src/cases/<name>/`. */
  const failing = {
    file: {
      environment: 'client',
      files: {
        'secret.server.ts': secretServerModule,
        'entry.ts': `import { secret } from './secret.server'
export const read = () => secret()
`,
      },
    },
    dotFile: {
      environment: 'client',
      files: {
        '.private/db.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
        'entry.ts': `import { secret } from './.private/db.server'
export const read = () => secret()
`,
      },
    },
    specifier: {
      environment: 'client',
      files: {
        'entry.ts': `import { getRequest } from '@tanstack/react-start/server'
export const read = () => getRequest()
`,
      },
    },
    marked: {
      environment: 'client',
      files: {
        'marked.ts':
          deniedModules['a server-only-marked module'].files['src/marked.ts'],
        'entry.ts': `import { secret } from './marked'
export const read = () => secret()
`,
      },
    },
    clientFile: {
      environment: 'server',
      files: {
        'widget.client.ts': `export const widget = () => 'MARK_CLIENT'\n`,
        'server.ts': `import { widget } from './widget.client'
export const read = () => widget()
`,
      },
    },
    clientMarked: {
      environment: 'server',
      files: {
        'marked.ts': clientOnlyMarked['src/marked.ts'],
        'server.ts': `import { secret } from './marked'
export const read = () => secret()
`,
      },
    },
  } as const
  type Case = keyof typeof failing
  const names = Object.keys(failing) as Array<Case>
  const reexporting = (environment: 'client' | 'server', file: string) =>
    names
      .filter((name) => failing[name].environment === environment)
      .map((name) => `export * as ${name} from './cases/${name}/${file}'\n`)
      .join('')
  const failed: Partial<Record<'client' | 'server', Promise<StartBuildError>>> =
    {}
  const failedApp = (environment: 'client' | 'server') =>
    (failed[environment] ??= rejection(
      buildStart({
        bundler,
        files: {
          ...Object.fromEntries(
            names
              .filter((n) => failing[n].environment === environment)
              .flatMap((n) =>
                Object.entries(failing[n].files).map(([file, code]) => [
                  `src/cases/${n}/${file}`,
                  code,
                ]),
              ),
          ),
          ...(environment === 'client'
            ? { 'src/entry.ts': reexporting('client', 'entry') }
            : {
                'src/client.ts': `export const read = () => 'client'\n`,
                'src/server.ts': reexporting('server', 'server'),
              }),
        },
        entry:
          environment === 'client'
            ? 'src/entry.ts'
            : { client: 'src/client.ts', ssr: 'src/server.ts' },
      }),
    ))
  async function failureOf(name: Case) {
    const error = await failedApp(failing[name].environment)
    const own = error.violations.filter((v) =>
      v.importer.includes(`/src/cases/${name}/`),
    )
    const recorded = { root: error.root, violations: own }
    const [report, ...others] = violationsOf(recorded)
    expect(report, `the violation of ${name}`).toBeDefined()
    expect(others).toEqual([])
    expectPrinted(error.diagnostics, error.root, report!, 'error')
    return { recorded, report: report!, rule: String(own[0]!.pattern) }
  }
  const at = (name: Case, file: string, position = '') =>
    `src/cases/${name}/${file}${position}`

  test.each(['client', 'server'] as const)(
    'the failing %s app reports one violation per case, and nothing else',
    async (environment) => {
      const error = await failedApp(environment)
      expect(
        violationsOf(error)
          .map(
            ({ environment: env, importer }) =>
              `${env} ${/^src\/cases\/([^/]+)\//.exec(importer)?.[1] ?? importer}`,
          )
          .sort(),
      ).toEqual(
        names
          .filter((name) => failing[name].environment === environment)
          .map((name) => `${environment} ${name}`)
          .sort(),
      )
    },
  )

  // SPEC J6.5: each violation carries the rule that matched.
  test.each<{ name: string; case: Case; rule: string }>([
    {
      name: 'a client import of a *.server.* file',
      case: 'file',
      rule: '**/*.server.*',
    },
    {
      name: 'a client import of a *.server.* file in a dot directory',
      case: 'dotFile',
      rule: '**/*.server.*',
    },
    {
      name: 'a client import of @tanstack/react-start/server',
      case: 'specifier',
      rule: '@tanstack/react-start/server',
    },
    {
      name: 'a server import of a *.client.* file',
      case: 'clientFile',
      rule: '**/*.client.*',
    },
  ])(
    '$name fails the build, naming the importer at the use or the import, and the rule',
    async ({ case: name, rule }) => {
      const { recorded, rule: matched } = await failureOf(name)
      const { environment } = failing[name]
      const file = environment === 'client' ? 'entry.ts' : 'server.ts'
      expectViolationsAt(recorded, [
        {
          environment,
          use: at(name, file, ':2:27'),
          also: [at(name, file, ':1')],
        },
      ])
      expect(matched).toContain(rule)
    },
  )

  test.for([
    [
      'a client import of a server-only-marked module',
      'marked',
      'client',
      'entry.ts',
    ],
    [
      'a server import of a client-only-marked module',
      'clientMarked',
      'server',
      'server.ts',
    ],
  ] as const)(
    '%s fails the build, naming the module and its importer',
    async ([, app, environment, importer]) => {
      const { report } = await failureOf(app)
      expect(report.environment).toBe(environment)
      expectMarkerViolation(report, {
        marker: at(app, 'marked.ts', ':1'),
        use: at(app, importer, ':2:27'),
        imports: [at(app, importer, ':1')],
      })
    },
  )

  // The marker check sees the marked module imported after its marker.
  const severalImporters = (marker: 'server-only' | 'client-only') => ({
    [`src/${marker}/marked.ts`]: `import '@tanstack/react-start/${marker}'
export const secret = () => 'MARK_SECRET'
`,
    [`src/${marker}/d.ts`]: `import { secret } from './marked'
export const d = () => secret()
`,
    [`src/${marker}/c.ts`]: `export { d } from './d'\n`,
    [`src/${marker}/user.ts`]: `import { secret } from './marked'
import { d } from './c'
export const read = () => secret() + '|' + d()
`,
  })
  let several: Promise<StartBuild> | undefined
  const openSeveral = closeAfterAll()
  test.each([
    { env: 'ssr', marker: 'server-only', build: 'server' },
    { env: 'client', marker: 'client-only', build: 'client' },
  ] as const)(
    'the $build build may import a $marker-marked module from several modules, without any import-protection output',
    async ({ env }) => {
      const built = await (several ??= openSeveral(() =>
        buildStartShared({
          bundler,
          files: {
            ...severalImporters('server-only'),
            ...severalImporters('client-only'),
          },
          entry: {
            client: 'src/client-only/user.ts',
            ssr: 'src/server-only/user.ts',
          },
        }),
      ))
      expect((await built[env].run(`return entry.read()`)).result).toBe(
        'MARK_SECRET|MARK_SECRET',
      )
      expect(reportedViolations(built)).toEqual([])
    },
  )

  test('enabled: false checks nothing: the client gets the real module', async () => {
    expect(
      await clientRead(bundler, appUsing('a denied file'), {
        importProtection: { enabled: false },
      }),
    ).toEqual({ hasRealCode: true, ranReal: true, warnings: [] })
  })
})

// guide/import-protection.md: "If an import is eliminated from the final bundle, no violation is reported".
describe.each(startBundlers)('%s build, tree-shaken imports', (bundler) => {
  test('a server-only-marked module re-exported by a barrel the client uses other exports of builds without any report', async () => {
    const build = await buildStart({
      bundler,
      files: {
        ...deniedModules['a server-only-marked module'].files,
        'src/barrel.ts': `export { secret } from './marked'
export const label = () => 'client'
`,
        'src/entry.ts': `import { label } from './barrel'
export const read = () => label()
`,
      },
      entry: 'src/entry.ts',
    })
    const { client } = build
    expect({
      reported: reportedViolations(build),
      hasRealCode: client.where('MARK_SECRET') !== 'nowhere',
      read: (await client.run(`return entry.read()`)).result,
    }).toEqual({ reported: [], hasRealCode: false, read: 'client' })
  })
})
