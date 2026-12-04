// Edits move an import across the boundary in a running dev server (SPEC J6.13, J6.4): each
// denied import is used only where the compiler removes it, then also live, then removed again,
// its target recreated between steps. Each step reports its violations only, and each importer
// gets the real module or a safe mock.
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import {
  describeValue,
  describeValuePrelude,
} from '../../importProtection/mock-helpers'
import { violationRecorder } from '../../importProtection/start-apps'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import {
  importersIn,
  recordedSince,
  runRsbuildSsr,
  settledAcrossTurn,
  ssrNodeOutput,
} from './hosts'

const compileTimeout = 60_000

/** The targets; `version` marks a recreated file (same behaviour, new text). */
const secretServer = (version = 0) =>
  `// version ${version}\nexport const secret = () => 'MARK_SECRET'\n`
const widgetClient = (version = 0) =>
  `// version ${version}\nexport const widget = () => 'MARK_WIDGET'\n`

/** `src/client-side.ts`; `live`: also uses the denied import live. */
const clientSide = (
  live: boolean,
) => `import { createIsomorphicFn } from '@tanstack/react-start'
import { secret } from './secret.server'
export const readSecret = createIsomorphicFn()
  .server(() => secret())
  .client(() => 'MARK_CLIENT_BRANCH')
${live ? `export const liveSecret = () => secret()\n` : ''}`

/** `src/server-side.ts`; `live`: also uses the denied import live. */
const serverSide = (
  live: boolean,
) => `import { createIsomorphicFn } from '@tanstack/react-start'
import { widget } from './widget.client'
export const readWidget = createIsomorphicFn()
  .client(() => widget())
  .server(() => Buffer.from('MARK_SERVER_BRANCH').toString())
${live ? `export const liveWidget = () => widget()\n` : ''}`

const app = {
  'src/secret.server.ts': secretServer(),
  'src/widget.client.ts': widgetClient(),
  'src/client-side.ts': clientSide(false),
  'src/server-side.ts': serverSide(false),
  'src/entry.ts': `import * as clientSide from './client-side'
import * as serverSide from './server-side'
export { clientSide, serverSide }
;(globalThis as any).app = { clientSide, serverSide }
`,
  'src/router.ts': `export * from './entry'
export const getRouter = () => undefined
`,
}

const steps = [
  { name: 'allowed', live: false },
  { name: 'denied', live: true },
  { name: 'allowed again', live: false },
] as const

/** What each export returns in one environment, described. Self-contained: runs as a script too. */
function observe(
  app: Record<string, Record<string, (() => unknown) | undefined>>,
  describe: (value: unknown, secret?: string) => string,
): Record<string, string> {
  const call = (fn: (() => unknown) | undefined) => {
    if (fn === undefined) {
      return 'absent'
    }
    try {
      return describe(fn(), 'MARK_')
    } catch (error) {
      return `throws: ${String(error)}`
    }
  }
  return {
    readSecret: call(app.clientSide!.readSecret),
    liveSecret: call(app.clientSide!.liveSecret),
    readWidget: call(app.serverSide!.readWidget),
    liveWidget: call(app.serverSide!.liveWidget),
  }
}

const observeScript = `${describeValuePrelude}
return (${observe.toString()})(globalThis.app, describeValue)`

interface Seen {
  values: Record<string, string>
  reported: Array<string>
}

interface StepOutcome {
  client: Seen
  server: Seen
  clientHasSecret: boolean
}

const expected = (live: boolean): Omit<StepOutcome, 'clientHasSecret'> => ({
  client: {
    values: {
      readSecret: 'MARK_CLIENT_BRANCH',
      liveSecret: live ? 'a safe mock' : 'absent',
      readWidget: 'MARK_WIDGET',
      liveWidget: live ? 'MARK_WIDGET' : 'absent',
    },
    reported: live ? ['src/client-side.ts'] : [],
  },
  server: {
    values: {
      readSecret: 'MARK_SECRET',
      liveSecret: live ? 'MARK_SECRET' : 'absent',
      readWidget: 'MARK_SERVER_BRANCH',
      liveWidget: live ? 'a safe mock' : 'absent',
    },
    reported: live ? ['src/server-side.ts'] : [],
  },
})

/** The tests of a host; `run()` runs every step once. */
function hostSuite(run: () => Promise<Array<StepOutcome>>) {
  let outcomes: Promise<Array<StepOutcome>> | undefined
  const outcome = async (step: number) => (await (outcomes ??= run()))[step]!

  describe.each(steps.map((step, index) => ({ ...step, index })))(
    'step $index, $name',
    ({ index, live }) => {
      test('each environment gets the real module or a safe mock, per importer', async () => {
        const { client, server } = await outcome(index)
        expect({ client: client.values, server: server.values }).toEqual({
          client: expected(live).client.values,
          server: expected(live).server.values,
        })
      })

      test("the client's code has no secret", async () => {
        expect((await outcome(index)).clientHasSecret).toBe(false)
      })
      test('the step reports its violations, and only those', async () => {
        const { client, server } = await outcome(index)
        expect({
          client: client.reported,
          server: server.reported,
        }).toEqual({
          client: expected(live).client.reported,
          server: expected(live).server.reported,
        })
      })
    },
  )
}

describe('vite dev', () => {
  hostSuite(async () => {
    // `log: 'always'`: a stale violation shows in the logs of the step that removed it.
    const recorder = violationRecorder({ log: 'always' })
    const server = await startDevServer({
      browser: true,
      start: { importProtection: recorder.importProtection },
      files: app,
    })
    const recorded = { root: server.root, ...recorder }
    const outcomes: Array<StepOutcome> = []
    for (const [index, step] of steps.entries()) {
      let clientReports: Array<string> | undefined
      let serverSince = 0
      if (index > 0) {
        await server.edit({
          'src/secret.server.ts': null,
          'src/widget.client.ts': null,
        })
        await server.edit({
          'src/secret.server.ts': secretServer(index),
          'src/widget.client.ts': widgetClient(index),
        })
        // Loads the recreated state in both environments, so the logs from `since` on are the step's edit alone.
        await runViteClient(server, '/src/router.ts', 'return null')
        await server.import('/src/router.ts', 'ssr')
        await server.idle()
        const clientSince = recorder.violations.length
        await server.edit({ 'src/client-side.ts': clientSide(step.live) })
        await server.load('/src/router.ts')
        await server.idle()
        clientReports = importersIn(
          recordedSince(recorded, clientSince),
          'client',
        )
        serverSince = recorder.violations.length
        await server.edit({ 'src/server-side.ts': serverSide(step.live) })
      }
      const client = await runViteClient(
        server,
        '/src/router.ts',
        observeScript,
      )
      const { result: serverValues } = await captureDiagnostics(async () => {
        const ssr = (await server.import(
          '/src/router.ts',
          'ssr',
        )) as Parameters<typeof observe>[0]
        return observe(ssr, describeValue)
      })
      const served = await server.load('/src/router.ts')
      await server.idle()
      const logs = recordedSince(recorded, serverSince)
      outcomes.push({
        client: {
          values: client.result as Record<string, string>,
          reported: clientReports ?? importersIn(logs, 'client'),
        },
        server: {
          values: serverValues,
          reported: importersIn(logs, 'server'),
        },
        clientHasSecret: Object.values(served).some((code) =>
          code.includes('MARK_SECRET'),
        ),
      })
    }
    return outcomes
  })
})

describe('rsbuild dev', () => {
  hostSuite(async () => {
    const recorder = violationRecorder({ log: 'always', mockAccess: 'off' })
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      config: ssrNodeOutput,
      files: app,
      start: { importProtection: recorder.importProtection },
    })
    const recorded = { root: server.root, ...recorder }
    const outcomes: Array<StepOutcome> = []
    for (const [index, step] of steps.entries()) {
      let clientReports: Array<string> | undefined
      let serverSince = 0
      if (index > 0) {
        // Each edit settled: a write landing while Rspack compiles can be lost (KNOWN-BUGS.md).
        await settledAcrossTurn(server)
        await server.edit({ 'src/secret.server.ts': null })
        await settledAcrossTurn(server)
        await server.edit({ 'src/widget.client.ts': null })
        await settledAcrossTurn(server)
        await server.edit({ 'src/secret.server.ts': secretServer(index) })
        await settledAcrossTurn(server)
        await server.edit({ 'src/widget.client.ts': widgetClient(index) })
        await settledAcrossTurn(server)
        const clientSince = recorder.violations.length
        await server.edit({ 'src/client-side.ts': clientSide(step.live) })
        await settledAcrossTurn(server)
        clientReports = importersIn(
          recordedSince(recorded, clientSince),
          'client',
        )
        serverSince = recorder.violations.length
        await server.edit({ 'src/server-side.ts': serverSide(step.live) })
        await settledAcrossTurn(server)
      }
      const values = (ran: { result: unknown } | { error: string }) => {
        expect(ran).toEqual({ result: expect.anything() })
        return (ran as { result: Record<string, string> }).result
      }
      const warnings = recordedSince(recorded, serverSince)
      outcomes.push({
        client: {
          values: values(await runInClient(server, observeScript)),
          reported: clientReports ?? importersIn(warnings, 'client'),
        },
        server: {
          values: values(await runRsbuildSsr(server, observeScript)),
          reported: importersIn(warnings, 'server'),
        },
        clientHasSecret: Object.values(await server.outputs('client')).some(
          (code) => code.includes('MARK_SECRET'),
        ),
      })
    }
    return outcomes
  })
})
