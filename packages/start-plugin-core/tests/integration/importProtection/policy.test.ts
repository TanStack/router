/**
 * Per importer of one denied file in dev (SPEC J6.6, J6.7, J6.9): one that
 * `ignoreImporters` exempts or `allowImport` allows gets the real module
 * unreported; any other gets a safe mock and is reported.
 */
import { describe, expect, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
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
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const compileTimeout = 60_000

const use = (target: string, name: string) =>
  `import { ${name} } from '${target}'\nexport default () => ${name}()\n`

const app = {
  'src/secret.server.ts': `;((globalThis as any).loaded ??= []).push('secret')
export const secret = () => 'MARK_SECRET'
`,
  'src/widget.client.ts': `;((globalThis as any).loaded ??= []).push('widget')
export const widget = () => 'MARK_WIDGET'
`,
  'src/exempt/a.ts': use('../secret.server', 'secret'),
  'src/app/plain.ts': use('../secret.server', 'secret'),
  'src/app/allowed-sync.ts': use('../secret.server', 'secret'),
  'src/app/allowed-async.ts': use('../secret.server', 'secret'),
  'src/app/handler.ts': use('../widget.client', 'widget'),
  'src/client.ts': `import exempt from './exempt/a'
import plain from './app/plain'
import allowedSync from './app/allowed-sync'
import allowedAsync from './app/allowed-async'
;(globalThis as any).uses = { exempt, plain, allowedSync, allowedAsync }
`,
  'src/server.ts': `import handler from './app/handler'
;(globalThis as any).uses = { handler }
export default { fetch: () => new Response(String(handler())) }
`,
}

const importerIs = (info: { importer: string }, file: string) =>
  info.importer.split('?')[0]!.endsWith(`/${file}`)

const importProtection: ImportProtectionOptions = {
  mockAccess: 'off',
  ignoreImporters: ['**/exempt/**'],
  allowImport: (info) => {
    if (importerIs(info, 'src/app/allowed-sync.ts')) {
      return true
    }
    if (importerIs(info, 'src/app/allowed-async.ts')) {
      return Promise.resolve(true)
    }
    return undefined
  },
}

const readScript = `${describeValuePrelude}
const values = {}
for (const [name, use] of Object.entries(globalThis.uses)) {
  try {
    values[name] = describeValue(use(), 'MARK_')
  } catch (error) {
    values[name] = 'throws: ' + String(error)
  }
}
return values`

const mocked = { value: 'a safe mock', reported: true }

describe('rsbuild dev', () => {
  let started: ReturnType<typeof startRsbuildStartDevServer> | undefined
  const openStarted = closeAfterAll()
  const recorder = violationRecorder(importProtection)
  const start = () =>
    (started ??= openStarted(() =>
      startRsbuildStartDevServerShared({
        compileTimeout,
        browser: true,
        hmr: false,
        config: ssrNodeOutput,
        files: app,
        start: { importProtection: recorder.importProtection },
      }),
    ))

  async function client(name: string, importer: string) {
    const server = await start()
    const ran = await runInClient(server, readScript)
    expect(ran).toEqual({ result: expect.anything() })
    return {
      value: (ran as { result: Record<string, string> }).result[name],
      reported: importersIn(
        { root: server.root, violations: recorder.violations },
        'client',
      ).includes(importer),
    }
  }

  test("an importer neither exempt nor allowed, reached from the app's client entry, gets a safe mock and is reported", async () => {
    expect(await client('plain', 'src/app/plain.ts')).toEqual(mocked)
  })

  const permitted = [
    { how: 'ignoreImporters exempts', name: 'exempt', file: 'src/exempt/a.ts' },
    {
      how: 'allowImport returns true for',
      name: 'allowedSync',
      file: 'src/app/allowed-sync.ts',
    },
    {
      how: 'allowImport returns Promise<true> for',
      name: 'allowedAsync',
      file: 'src/app/allowed-async.ts',
    },
  ]

  test.each(permitted)(
    'an importer $how gets the real module and is not reported',
    async ({ name, file }) => {
      expect(await client(name, file)).toEqual({
        value: 'MARK_SECRET',
        reported: false,
      })
    },
  )

  test("an import of a .client file reached from the app's server entry is mocked on the server and reported", async () => {
    const server = await start()
    const ran = await runRsbuildSsr(server, readScript)
    expect({
      ran,
      reported: importersIn(
        { root: server.root, violations: recorder.violations },
        'server',
      ),
    }).toEqual({
      ran: { result: { handler: 'a safe mock' } },
      reported: ['src/app/handler.ts'],
    })
  })
})

describe('vite dev: allowImport returning Promise<true>', () => {
  const viteApp = {
    'src/secret.server.ts': app['src/secret.server.ts'],
    'src/app/allowed-async.ts': app['src/app/allowed-async.ts'],
    'src/router.ts': `import allowedAsync from './app/allowed-async'
;(globalThis as any).uses = { allowedAsync }
export const getRouter = () => undefined
`,
  }

  let started: ReturnType<typeof startDevServer> | undefined
  const openStarted2 = closeAfterAll()
  const recorder = violationRecorder(importProtection)

  async function outcome() {
    const server = await (started ??= openStarted2(() =>
      startDevServerShared({
        browser: true,
        start: { importProtection: recorder.importProtection },
        files: viteApp,
      }),
    ))
    const { result: value } = await runViteClient(
      server,
      '/src/router.ts',
      `${describeValuePrelude}\nreturn describeValue(globalThis.uses.allowedAsync(), 'MARK_')`,
    )
    await server.idle()
    return {
      value,
      reported: importersIn(
        { root: server.root, violations: recorder.violations },
        'client',
      ),
    }
  }

  test('the client gets the real module, and the import is not reported', async () => {
    expect(await outcome()).toEqual({ value: 'MARK_SECRET', reported: [] })
  })
})
