// `client.files` and `server.files` replace the default file rules (SPEC J6.1): the configured
// files are denied, the default ones no longer are, marker and specifier rules still apply.
// Each use lives in a module of its own (`src/uses/<name>.ts`). Mock mode.
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { afterEach, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import { buildStartShared, startBundlers } from '../../build-harness'
import {
  describeValue,
  describeValuePrelude,
} from '../../importProtection/mock-helpers'
import { violationRecorder } from '../../importProtection/start-apps'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServerShared as startDevServerShared,
  startBrowserRsbuildStartDevServerShared as startRsbuildStartDevServerShared,
} from './client-pages'
import { importersIn, runRsbuildSsr, ssrNodeOutput } from './hosts'
import type {
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import type { Recorded } from '../../importProtection/start-apps'
import type { StartBuild } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const compileTimeout = 60_000

const importProtection: ImportProtectionOptions = {
  client: { files: ['**/private/**'] },
  server: { files: ['**/browser/**'] },
  mockAccess: 'off',
}

/** A module that records that it ran, then gives `value`. */
const recording = (name: string, value: string, head = '') =>
  `${head};((globalThis as any).loaded ??= []).push('${name}')
export const ${name} = () => '${value}'
`

const app = {
  'src/db.server.ts': recording('db', 'MARK_DB'),
  'src/private/db.ts': recording('privateDb', 'MARK_PRIVATE'),
  'src/marked.ts': recording(
    'marked',
    'MARK_MARKED',
    `import '@tanstack/react-start/server-only'\n`,
  ),
  'src/widget.client.ts': recording('widget', 'MARK_WIDGET'),
  'src/browser/storage.ts': recording('storage', 'MARK_STORAGE'),
  'src/client-marked.ts': recording(
    'clientMarked',
    'MARK_CLIENT_MARKED',
    `import '@tanstack/react-start/client-only'\n`,
  ),
  'src/uses/db.ts': `import { db } from '../db.server'\nexport default () => db()\n`,
  'src/uses/private.ts': `import { privateDb } from '../private/db'\nexport default () => privateDb()\n`,
  'src/uses/marked.ts': `import { marked } from '../marked'\nexport default () => marked()\n`,
  'src/uses/request.ts': `import { getRequest } from '@tanstack/react-start/server'\nexport default () => getRequest()\n`,
  'src/uses/widget.ts': `import { widget } from '../widget.client'\nexport default () => widget()\n`,
  'src/uses/storage.ts': `import { storage } from '../browser/storage'\nexport default () => storage()\n`,
  'src/uses/client-marked.ts': `import { clientMarked } from '../client-marked'\nexport default () => clientMarked()\n`,
  'src/entry.ts': `import db from './uses/db'
import privateDb from './uses/private'
import marked from './uses/marked'
import request from './uses/request'
import widget from './uses/widget'
import storage from './uses/storage'
import clientMarked from './uses/client-marked'
;(globalThis as any).uses = { db, privateDb, marked, request, widget, storage, clientMarked }
`,
  'src/router.ts': `import './entry'
export const getRouter = () => undefined
`,
}

const usesOf = {
  client: ['db', 'privateDb'],
  server: ['widget', 'storage'],
} as const

/** What each use of `names` returns, described, and the modules that ran. */
const readScript = (names: ReadonlyArray<string>) => `${describeValuePrelude}
const values = {}
for (const name of ${JSON.stringify(names)}) {
  try {
    values[name] = describeValue(globalThis.uses[name](), 'MARK_')
  } catch (error) {
    values[name] = 'throws: ' + String(error)
  }
}
return { values, loaded: globalThis.loaded ?? [] }`

interface Read {
  values: Record<string, string>
  loaded: Array<string>
}

/** Per use, its value and whether its module ran; per denied edge, whether it is reported (or at the marked module, SPEC J6.5). */
function outcome(
  environment: 'client' | 'server',
  read: Read,
  recorded: Recorded,
) {
  const reported = importersIn(recorded, environment)
  const isReported = (importer: string, marked?: string) =>
    reported.includes(importer) ||
    (marked !== undefined && reported.includes(marked))
  if (environment === 'client') {
    return {
      'db.server.ts (no longer denied)': {
        value: read.values.db,
        ran: read.loaded.includes('db'),
        reported: isReported('src/uses/db.ts'),
      },
      'private/db.ts (denied by client.files)': {
        value: read.values.privateDb,
        ran: read.loaded.includes('privateDb'),
        reported: isReported('src/uses/private.ts'),
      },
      'the server-only marker': {
        reported: isReported('src/uses/marked.ts', 'src/marked.ts'),
      },
      'the server specifier': { reported: isReported('src/uses/request.ts') },
    }
  }
  return {
    'widget.client.ts (no longer denied)': {
      value: read.values.widget,
      ran: read.loaded.includes('widget'),
      reported: isReported('src/uses/widget.ts'),
    },
    'browser/storage.ts (denied by server.files)': {
      value: read.values.storage,
      ran: read.loaded.includes('storage'),
      reported: isReported('src/uses/storage.ts'),
    },
    'the client-only marker': {
      reported: isReported('src/uses/client-marked.ts', 'src/client-marked.ts'),
    },
  }
}

const expected = {
  client: {
    'db.server.ts (no longer denied)': {
      value: 'MARK_DB',
      ran: true,
      reported: false,
    },
    'private/db.ts (denied by client.files)': {
      value: 'a safe mock',
      ran: false,
      reported: true,
    },
    'the server-only marker': { reported: true },
    'the server specifier': { reported: true },
  },
  server: {
    'widget.client.ts (no longer denied)': {
      value: 'MARK_WIDGET',
      ran: true,
      reported: false,
    },
    'browser/storage.ts (denied by server.files)': {
      value: 'a safe mock',
      ran: false,
      reported: true,
    },
    'the client-only marker': { reported: true },
  },
}

describe.each(startBundlers)('%s build (mock mode)', (bundler) => {
  let built: Promise<StartBuild> | undefined
  const openBuilt = closeAfterAll()
  const build = () =>
    (built ??= openBuilt(() =>
      buildStartShared({
        bundler,
        files: {
          ...app,
          'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import './entry'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { ...importProtection, behavior: 'mock' } },
      }),
    ))

  test.for([
    { env: 'client', rule: 'client.files', output: 'client' },
    { env: 'server', rule: 'server.files', output: 'ssr' },
  ] as const)(
    '$rule replaces the default file rule of the $env',
    async ({ env, output }) => {
      const built = await build()
      const { result } = await built[output].run(readScript(usesOf[env]))
      expect(outcome(env, result as Read, built)).toEqual(expected[env])
    },
  )
})

describe('vite dev', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).loaded
    delete (globalThis as Record<string, unknown>).uses
  })

  let started: ReturnType<typeof startDevServer> | undefined
  const openStarted = closeAfterAll()
  const recorder = violationRecorder(importProtection)

  async function run(environment: 'client' | 'server') {
    const server = await (started ??= openStarted(() =>
      startDevServerShared({
        browser: true,
        start: { importProtection: recorder.importProtection },
        files: app,
      }),
    ))
    const { result } =
      environment === 'client'
        ? await runViteClient(
            server,
            '/src/router.ts',
            readScript(usesOf.client),
          )
        : await captureDiagnostics(async () => {
            await server.import('/src/router.ts', 'ssr')
            const { uses, loaded = [] } = globalThis as unknown as {
              uses: Record<string, () => unknown>
              loaded?: Array<string>
            }
            return {
              values: Object.fromEntries(
                usesOf.server.map((name) => [
                  name,
                  describeValue(uses[name]!(), 'MARK_'),
                ]),
              ),
              loaded: [...loaded],
            }
          })
    await server.idle()
    return outcome(environment, result as Read, {
      root: server.root,
      violations: recorder.violations,
    })
  }

  test.for([
    { env: 'client', rule: 'client.files' },
    { env: 'server', rule: 'server.files' },
  ] as const)(
    '$rule replaces the default file rule of the $env',
    async ({ env }) => {
      expect(await run(env)).toEqual(expected[env])
    },
  )
})

describe('rsbuild dev', () => {
  // One dev server for both environments.
  let started: ReturnType<typeof startRsbuildStartDevServer> | undefined
  const openStarted2 = closeAfterAll()
  const recorder = violationRecorder(importProtection)
  const start = () =>
    (started ??= openStarted2(() =>
      startRsbuildStartDevServerShared({
        compileTimeout,
        browser: true,
        hmr: false,
        config: ssrNodeOutput,
        files: app,
        start: { importProtection: recorder.importProtection },
      }),
    ))

  test.for([
    { env: 'client', rule: 'client.files', run: runInClient },
    { env: 'server', rule: 'server.files', run: runRsbuildSsr },
  ] as const)(
    '$rule replaces the default file rule of the $env',
    async ({ env, run }) => {
      const server = await start()
      const ran = await run(server, readScript(usesOf[env]))
      expect(ran).toEqual({ result: expect.anything() })
      expect(
        outcome(env, (ran as { result: Read }).result, {
          root: server.root,
          violations: recorder.violations,
        }),
      ).toEqual(expected[env])
    },
  )
})
