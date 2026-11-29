/**
 * A use of a denied import inside code the Start compiler removes from an
 * environment is not reported; a use it keeps is, at that use (SPEC J6.4,
 * J6.5), on the client and on the server.
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  distinct,
  locationIn,
  locationParts,
  reportedViolations,
  startProtectedDevServer,
} from '../../importProtection/start-apps'
import {
  channels,
  expectRelevantLocation,
  otherErrorsOf,
  reportedLocationsOfCases,
} from './reported-location-app'
import type { Channel } from './reported-location-app'
import type { Recorded } from '../../importProtection/start-apps'
import type { StartBuildError } from '../../build-harness'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'

describe('a use inside code the Start compiler removes from the client is not reported', () => {
  const safeUses = {
    'the server of a middleware variable': `import { createMiddleware } from '@tanstack/react-start'
import { secret } from './secret.server'
const authMiddleware = createMiddleware()
export const middleware = authMiddleware.server(({ next }) =>
  next({ context: { secret: secret() } }),
)
`,
    'a nested middleware server callback': `import { createMiddleware } from '@tanstack/react-start'
import { secret } from './secret.server'
export const middleware = createMiddleware().server(({ next }) => {
  const read = () => ({ nested: secret() })
  return next({ context: read() })
})
`,
    'the handler of a server fn builder variable': `import { createServerFn } from '@tanstack/react-start'
import { secret } from './secret.server'
const myServerFn = createServerFn({ method: 'GET' })
export const fn = myServerFn.handler(async () => secret())
`,
  }

  // One app per channel; each use is `src/<camelCased name>/a.tsx`.
  const caseOf = (name: string) =>
    name
      .split(/[^a-z0-9]+/i)
      .filter(Boolean)
      .map((word, i) =>
        i === 0 ? word : word[0]!.toUpperCase() + word.slice(1),
      )
      .join('')
  const reportsOn = new Map<
    Channel,
    ReturnType<typeof reportedLocationsOfCases>
  >()
  const reportsOf = (channel: Channel) => {
    let reports = reportsOn.get(channel)
    if (!reports) {
      reports = reportedLocationsOfCases(
        channel,
        Object.fromEntries(
          Object.entries(safeUses).map(([name, code]) => [caseOf(name), code]),
        ),
      )
      reportsOn.set(channel, reports)
    }
    return reports
  }

  test.each(
    Object.entries(safeUses).flatMap(([name, code]) =>
      channels.map((channel) => ({ name, code, channel })),
    ),
  )('$channel: $name', async ({ channel }) => {
    const { importers, failed, otherErrors } = await reportsOf(channel)
    expect({ importers, failed, otherErrors }).toEqual({
      importers: [],
      failed: false,
      otherErrors: [],
    })
  })
})

describe('the reported location of a server violation is the leaking use or the import', () => {
  type ServerChannel = 'vite dev' | 'vite build' | 'rsbuild build'
  const serverChannels: Array<ServerChannel> = [
    'vite dev',
    'vite build',
    'rsbuild build',
  ]

  const insideOnly = `import { createClientOnlyFn } from '@tanstack/react-start'
import { widget } from './widget.client'
export const fn = createClientOnlyFn(() => widget())
`
  const insideAndOutside = `${insideOnly}export const leak = () => widget()
`

  const cases = {
    insideAndOutside,
    isomorphic: `import { createIsomorphicFn } from '@tanstack/react-start'
import { widget } from './widget.client'
export const readClient = createIsomorphicFn().client(() => widget())
export const readServer = createIsomorphicFn().server(() => widget())
`,
    insideOnly,
  }
  type CaseName = keyof typeof cases
  // An absence is checked on a whole app, so the safe-only case gets its own.
  const groups = {
    kept: ['insideAndOutside', 'isomorphic'],
    safe: ['insideOnly'],
  } satisfies Record<string, Array<CaseName>>
  type Group = keyof typeof groups

  /** `<environment> <importer>` of each violation of the app of `group`, by case and whole (`all`, duplicates kept). */
  async function serverReportsOfCases(
    channel: ServerChannel,
    group: Group,
  ): Promise<{
    of: (name: CaseName) => Array<string>
    all: Array<string>
    failed: boolean
    otherErrors: Array<string>
  }> {
    const names: Array<CaseName> = groups[group]
    let failed = false
    let diagnostics: Array<Diagnostic> = []
    const files = {
      ...Object.fromEntries(
        names.flatMap((name) => [
          [
            `src/${name}/widget.client.ts`,
            `export const widget = () => 'MARK_CLIENT'\n`,
          ],
          [`src/${name}/a.ts`, cases[name]],
        ]),
      ),
      'src/entry.ts': names
        .map((name) => `export * as ${name} from './${name}/a'\n`)
        .join(''),
      'src/client.ts': `export const read = () => 'client'\n`,
    }
    let output: Recorded
    if (channel === 'vite dev') {
      const server = await startProtectedDevServer(files)
      await server.load('/src/entry.ts', { environment: 'ssr' })
      output = server
      diagnostics = server.diagnostics
    } else {
      const bundler = channel === 'vite build' ? 'vite' : 'rsbuild'
      output = await buildStart({
        bundler,
        files,
        entry: { client: 'src/client.ts', ssr: 'src/entry.ts' },
      }).then(
        (build) => {
          diagnostics = build.diagnostics
          return build
        },
        (error: StartBuildError) => {
          if (reportedViolations(error).length === 0) {
            throw error
          }
          failed = true
          diagnostics = error.diagnostics
          return error
        },
      )
    }
    const raw = reportedViolations(output).map(
      ({ environment, importer }) => `${environment} ${importer}`,
    )
    const reports = distinct(raw)
    return {
      of: (name) =>
        reports.filter((report) =>
          report.split(' ')[1]!.startsWith(`src/${name}/a.ts`),
        ),
      all: raw.sort(),
      failed,
      otherErrors: otherErrorsOf(
        { ...output, diagnostics },
        names.map((name) => `src/${name}/a.ts`),
      ),
    }
  }
  const serverReportsOn = new Map<
    string,
    ReturnType<typeof serverReportsOfCases>
  >()
  function groupReports(channel: ServerChannel, group: Group) {
    let reports = serverReportsOn.get(`${channel} ${group}`)
    if (!reports) {
      reports = serverReportsOfCases(channel, group)
      serverReportsOn.set(`${channel} ${group}`, reports)
    }
    return reports
  }
  const serverReports = async (channel: ServerChannel, name: CaseName) => {
    const reports = await groupReports(channel, 'kept')
    expect(reports.otherErrors).toEqual([])
    return reports.of(name)
  }

  test.each(
    serverChannels.flatMap(
      (channel): Array<[ServerChannel, string, CaseName]> => [
        [
          channel,
          'a use outside createClientOnlyFn is reported on the server at the use or the import; the use inside is not',
          'insideAndOutside',
        ],
        [
          channel,
          'createIsomorphicFn client use is removed; its server use is located in the original source',
          'isomorphic',
        ],
      ],
    ),
  )('%s: %s', async (channel, _title, name) => {
    const reports = await serverReports(channel, name)
    expect(reports.map((report) => report.split(' ')[0])).toEqual(['server'])
    expectRelevantLocation(
      reports.map((report) => report.split(' ')[1]!),
      [
        locationIn(`src/${name}/a.ts`, cases[name], 4, 'widget()'),
        `src/${name}/a.ts:2`,
      ],
    )
  })

  test.each(serverChannels)(
    '%s: the app of the kept uses reports each case once, and nothing else',
    async (channel) => {
      const { all, otherErrors } = await groupReports(channel, 'kept')
      expect(otherErrors).toEqual([])
      expect(
        all
          .map((report) => {
            const [environment, importer] = report.split(' ')
            return `${environment} ${locationParts(importer!).file}`
          })
          .sort(),
      ).toEqual(groups.kept.map((name) => `server src/${name}/a.ts`).sort())
    },
  )

  test.each(serverChannels)(
    '%s: a use only inside createClientOnlyFn is not reported',
    async (channel) => {
      const { all, failed, otherErrors } = await groupReports(channel, 'safe')
      expect({ all, failed, otherErrors }).toEqual({
        all: [],
        failed: false,
        otherErrors: [],
      })
    },
  )
})
