/**
 * The Start compiler on a running Vite dev server with Start's whole plugin:
 * edits of server fn factories and handlers reach every environment without a
 * restart; client code runs in a real browser page.
 */
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { normalizePath } from 'vite'
import { describe, expect, onTestFinished, test } from 'vitest'
import { describeHmr } from '@tanstack/compiler-test-utils/dev-server'
import { openTestPage } from '../test-page'
import { requestsOfPrelude } from '../build-harness'
import { appManifest, installPackage } from '../package-layouts'
import {
  callServerFn,
  inDevRequest,
  startDevServer,
  startRequestFiles,
  startServerEntryFiles,
} from '../dev-server'
import { modulesContaining } from './importProtection/hosts'
import {
  runViteClient,
  startBrowserStartDevServer,
} from './importProtection/client-pages'
import { reactApp, reactOptimizeDeps } from './hydrate-dev-edits'
import type { Plugin } from 'vite'

const factory = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`
const plain = `export const base = { handler: (fn: () => unknown) => fn }\n`

describe('Vite dev: editing a server fn factory', () => {
  test('client: every module importing a factory that stops being one keeps its handler', async () => {
    const names = Array.from({ length: 140 }, (_, i) => `m${i}`)
    const importers = Object.fromEntries(
      names.map((name) => [
        `src/${name}.tsx`,
        `import { base } from './b'
import { db } from './db'
export const fn = base.handler(async () => db.x('${name}'))
`,
      ]),
    )
    const server = await startBrowserStartDevServer({
      files: {
        'src/b.ts': factory,
        'src/db.ts': `export const db = { x: (name: string) => 'MARK_DB_SECRET_' + name }\n`,
        ...importers,
        'src/main.tsx': names
          .map((name) => `export { fn as ${name} } from './${name}'\n`)
          .join(''),
      },
    })
    const inClient = async (script: string) =>
      (await runViteClient(server, '/src/main.tsx', script)).result
    const fns = `[${names.map((name) => `entry.${name}`).join(', ')}]`
    expect(await inClient(`return ${fns}.map((fn) => typeof fn.url)`)).toEqual(
      names.map(() => 'string'),
    )

    await server.edit({ 'src/b.ts': plain })

    expect(
      await inClient(`return await Promise.all(${fns}.map((fn) => fn()))`),
    ).toEqual(names.map((name) => `MARK_DB_SECRET_${name}`))
  })

  // chokidar drops a change within its per-file throttle: the server hears of
  // an in-place save once, while the file may still be empty.
  test('client: a factory saved in place (truncated, then written) stays a factory for its importers', async () => {
    const server = await startBrowserStartDevServer({
      files: {
        'src/b.ts': factory,
        'src/db.ts': `export const db = { x: () => 'MARK_DB_SECRET' }\n`,
        'src/a.tsx': `import { base } from './b'
import { db } from './db'
export const fn = base.handler(async () => db.x())
`,
      },
    })
    const inClient = async (script: string) =>
      (await runViteClient(server, '/src/a.tsx', script)).result
    const rpc = `${requestsOfPrelude}
return { url: entry.fn.url, requests: await requestsOf(entry.fn) }`
    expect(await inClient(rpc)).toEqual({
      url: expect.any(String),
      requests: [{ url: expect.any(String), method: 'GET' }],
    })

    await saveInPlace(
      server,
      'src/b.ts',
      `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn({ method: 'POST' })
`,
    )

    expect(
      modulesContaining(await server.load('/src/a.tsx'), 'MARK_DB_SECRET'),
    ).toEqual([])
    expect(await inClient(rpc)).toEqual({
      url: expect.any(String),
      requests: [{ url: expect.any(String), method: 'POST' }],
    })
  })
})

async function saveInPlace(
  server: Awaited<ReturnType<typeof startDevServer>>,
  relative: string,
  code: string,
) {
  const file = server.file(relative)
  const from = server.events.length
  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms))
  await writeFile(file, '')
  const deadline = Date.now() + 5_000
  while (!server.events.slice(from).some((event) => event.file === relative)) {
    if (Date.now() > deadline) {
      throw new Error(`the watcher did not report ${relative}`)
    }
    await sleep(1)
  }
  await sleep(10)
  await writeFile(file, code)
  await server.settle()
}

describe('Vite dev: server fns by id', () => {
  test('SSR: a server fn of a module compiled after the resolver first loaded runs by id', async () => {
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/first.ts': `import { createServerFn } from '@tanstack/react-start'
export const first = createServerFn().handler(() => 'MARK_FIRST')
`,
        'src/later.ts': `import { createServerFn } from '@tanstack/react-start'
export const later = createServerFn().handler(() => 'MARK_LATER')
`,
      },
    })
    const callById = async (url: string, name: string) => {
      const fn = (await server.import(url))[name]
      return callServerFn(server, fn)
    }
    expect(await callById('/src/first.ts', 'first')).toBe('MARK_FIRST')
    expect(await callById('/src/later.ts', 'later')).toBe('MARK_LATER')
  })

  // Vite serves the client an installed package Start excludes from
  // pre-bundling with its version query (`?v=<hash>`), SSR without one: one
  // module either way (D-19 refuses two)
  test.each(['client', 'ssr'] as const)(
    'a client call of an installed package server fn runs, as does an app one, after both environments compiled them (%s first)',
    async (first) => {
      const lib = installPackage('npm', {
        name: 'start-fns-lib',
        declaration: 'peer',
        files: {
          'index.js': `import { createServerFn } from '@tanstack/react-start'
export const libFn = createServerFn().handler(() => 'MARK_LIB')
`,
        },
      })
      const server = await startBrowserStartDevServer({
        files: {
          ...startServerEntryFiles,
          ...lib.files,
          'package.json': JSON.stringify(appManifest([lib])),
          'src/app.ts': `import { createServerFn } from '@tanstack/react-start'
export const appFn = createServerFn().handler(() => 'MARK_APP')
`,
          'src/main.ts': `export { libFn } from '${lib.importAs}'
export { appFn } from './app'
`,
        },
        symlinks: lib.symlinks,
      })
      const inClient = async (script: string) =>
        (await runViteClient(server, '/src/main.ts', script)).result
      const compile = {
        client: () => inClient('return Object.keys(entry)'),
        ssr: () => server.import('/src/main.ts'),
      }
      await compile[first]()
      await compile[first === 'client' ? 'ssr' : 'client']()
      expect(
        await inClient('return [await entry.libFn(), await entry.appFn()]'),
      ).toEqual(['MARK_LIB', 'MARK_APP'])
    },
  )
})

describe('Vite dev: virtual modules of other plugins', () => {
  test('each environment compiles against its own text of a virtual module', async () => {
    const id = '\0virtual:choice'
    const texts: Record<string, string> = {
      ssr: `export { createIsomorphicFn as choose } from '@tanstack/react-start'\n`,
      client: `export const choose = () => ({ server: () => ({ client: () => () => 'PLAIN' }) })\n`,
    }
    const server = await startBrowserStartDevServer({
      plugins: [
        {
          name: 'per-environment-virtual',
          resolveId: (source) => (source === 'virtual:choice' ? id : undefined),
          load(loaded) {
            return loaded === id ? texts[this.environment.name] : undefined
          },
        },
      ],
      files: {
        'src/use.ts': `import { choose } from 'virtual:choice'
export const run = choose().server(() => 'SSR_CHOICE').client(() => 'CLIENT_CHOICE')
`,
      },
    })
    expect((await server.import('/src/use.ts')).run()).toBe('SSR_CHOICE')
    expect(
      (await runViteClient(server, '/src/use.ts', 'return entry.run()')).result,
    ).toBe('PLAIN')
  })

  test.each([
    { update: 'its own hot update' },
    { update: 'the watched file only' },
  ])(
    'a virtual module a plugin regenerates is read again by its importers ($update)',
    async ({ update }) => {
      const id = '\0virtual:choice'
      const server = await startDevServer({
        plugins: ({ root }) => {
          const source = path.join(root, 'choice.txt')
          const plugin: Plugin = {
            name: 'regenerated-virtual',
            resolveId: (spec) => (spec === 'virtual:choice' ? id : undefined),
            load(loaded) {
              if (loaded !== id) {
                return undefined
              }
              this.addWatchFile(source)
              return readFileSync(source, 'utf8') === '1'
                ? `export const version = 1\nexport { createIsomorphicFn as choose } from '@tanstack/react-start'\n`
                : `export const version = 2\nexport const choose = () => ({ server: () => ({ client: () => () => 'PLAIN' }) })\n`
            },
            hotUpdate: {
              order: 'pre',
              handler(ctx) {
                if (
                  update !== 'its own hot update' ||
                  normalizePath(ctx.file) !== normalizePath(source)
                ) {
                  return undefined
                }
                const graph = this.environment.moduleGraph
                const node = graph.getModuleById(id)
                if (!node) {
                  return undefined
                }
                graph.invalidateModule(node)
                return [...new Set([...ctx.modules, node])]
              },
            },
          }
          return [plugin]
        },
        files: {
          'choice.txt': '1',
          'src/through.ts': `import { choose } from 'virtual:choice'
export const run = choose().server(() => 'SSR_CHOICE').client(() => 'CLIENT_CHOICE')
`,
          'src/direct.ts': `export { version } from 'virtual:choice'\n`,
        },
      })
      const read = async () => ({
        version: (await server.import('/src/direct.ts')).version,
        value: (await server.import('/src/through.ts')).run(),
      })
      expect(await read()).toEqual({ version: 1, value: 'SSR_CHOICE' })

      await server.edit({ 'choice.txt': '2' })
      expect(await read()).toEqual({ version: 2, value: 'PLAIN' })
    },
  )
})

describe('Vite dev: editing a server fn handler', () => {
  test.each(
    [
      {
        remains: 'another server fn',
        edited: `import { createServerFn } from '@tanstack/react-start'
export const kept = createServerFn().handler(() => 'MARK_KEPT')
`,
      },
      { remains: 'no server fn', edited: `export const kept = 'MARK_KEPT'\n` },
    ].flatMap((row) => [
      { ...row, called: 'not called' },
      { ...row, called: 'called' },
    ]),
  )(
    'SSR: a server fn an edit removes is an unknown id (the file defines $remains, the fn $called before the edit)',
    async ({ edited, called }) => {
      const server = await startDevServer({
        start: {},
        files: {
          ...startRequestFiles,
          'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const kept = createServerFn().handler(() => 'MARK_KEPT')
export const removed = createServerFn().handler(() => 'MARK_REMOVED')
`,
        },
      })
      const { kept, removed } = await server.import('/src/fns.ts')
      expect(await callServerFn(server, kept)).toBe('MARK_KEPT')
      if (called === 'called') {
        expect(await callServerFn(server, removed)).toBe('MARK_REMOVED')
      }

      await server.edit({ 'src/fns.ts': edited })

      await expect(callServerFn(server, removed)).rejects.toThrow(
        /Server function info not found for .*reload it/,
      )
    },
  )

  // D-19 refuses two query variants of a file in one build; in dev, an edit
  // that moves the import to another variant replaces the old one
  test('SSR: a server fn first called after an edit moves its import to another query variant of its file runs', async () => {
    const main = (
      query: string,
    ) => `export { early, late } from './rpc.ts?${query}'
`
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/rpc.ts': `import { createServerFn } from '@tanstack/react-start'
export const early = createServerFn().handler(() => 'MARK_EARLY')
export const late = createServerFn().handler(() => 'MARK_LATE')
`,
        'src/main.ts': main('a'),
      },
    })
    expect(
      await callServerFn(server, (await server.import('/src/main.ts')).early),
    ).toBe('MARK_EARLY')

    await server.edit({ 'src/main.ts': main('b') })

    const { early, late } = await server.import('/src/main.ts')
    expect([
      await callServerFn(server, late),
      await callServerFn(server, early),
    ]).toEqual(['MARK_LATE', 'MARK_EARLY'])
  })

  test('client: a server fn first called after an edit moves its import to another query variant of its file runs', async () => {
    const main = (
      query: string,
    ) => `export { early, late } from './rpc.ts?${query}'
`
    const server = await startBrowserStartDevServer({
      files: {
        ...startServerEntryFiles,
        'src/rpc.ts': `import { createServerFn } from '@tanstack/react-start'
export const early = createServerFn().handler(() => 'MARK_EARLY')
export const late = createServerFn().handler(() => 'MARK_LATE')
`,
        'src/main.ts': main('a'),
      },
    })
    const inClient = async (script: string) =>
      (await runViteClient(server, '/src/main.ts', script)).result
    expect(await inClient('return await entry.early()')).toBe('MARK_EARLY')

    await server.edit({ 'src/main.ts': main('b') })

    expect(
      await inClient('return [await entry.late(), await entry.early()]'),
    ).toEqual(['MARK_LATE', 'MARK_EARLY'])
  })

  // SPEC G10: no full reload where feasible; which server state survives is
  // Vite's business.
  test('SSR: an edit of a module only the handler reads does not fully reload, and the handler runs the new code', async () => {
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
export const greet = createServerFn().handler(() => db.x())
`,
        'src/db.server.ts': `export const db = { x: () => 'before' }\n`,
      },
    })
    const call = async () => {
      const { greet } = await server.import('/src/fns.ts')
      return callServerFn(server, greet)
    }
    expect(await call()).toBe('before')

    // A full reload of the server is the `full-reload` payload Vite sends its
    // module runner (SPEC J3.6).
    const messages = describeHmr(
      await server.edit({
        'src/db.server.ts': `export const db = { x: () => 'after' }\n`,
      }),
    )

    expect(await call()).toBe('after')
    expect(
      messages.filter((message) => message.includes('full-reload')),
    ).toEqual([])
  })

  test('SSR: an edit of a module the server fn module and its handler share reaches both, without a full reload', async () => {
    const state = (version: string) =>
      `export const label = 'MARK_STATE_${version}'\n`
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { label } from './state'
export const shown = label.toLowerCase()
export const greet = createServerFn().handler(() => [shown, label])
`,
        'src/state.ts': state('V1'),
      },
    })
    const call = async () => {
      const { greet } = await server.import('/src/fns.ts')
      return callServerFn(server, greet)
    }
    expect(await call()).toEqual(['mark_state_v1', 'MARK_STATE_V1'])

    const messages = describeHmr(
      await server.edit({ 'src/state.ts': state('V2') }),
    )

    expect(await call()).toEqual(['mark_state_v2', 'MARK_STATE_V2'])
    expect(
      messages.filter((message) => message.includes('full-reload')),
    ).toEqual([])
  })
})

describe('Vite dev: when the modules of a server fn handler load', () => {
  // #6451
  test('SSR: the server-only module of a handler loads on the first call, once, for concurrent direct and HTTP calls', async () => {
    const marker = '__tssDevLazyHandlerLoads'
    const global = globalThis as Record<string, unknown>
    onTestFinished(() => {
      delete global[marker]
    })
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
export const greet = createServerFn().handler(async () => db.x())
`,
        'src/db.server.ts': `const g = globalThis as Record<string, unknown>
g.${marker} = ((g.${marker} as number | undefined) ?? 0) + 1
await new Promise((resolve) => setTimeout(resolve, 100))
export const db = { x: () => 'MARK_DB' }
`,
      },
    })
    const { greet } = await server.import('/src/fns.ts')
    const before = global[marker] ?? 0
    const results = await Promise.all([
      ...Array.from({ length: 10 }, () => inDevRequest(server, () => greet())),
      ...Array.from({ length: 10 }, () => callServerFn(server, greet)),
    ])
    expect({
      before,
      results: [...new Set(results)],
      after: global[marker],
    }).toEqual({ before: 0, results: ['MARK_DB'], after: 1 })
  })
})

describe('Vite dev: editing what a route module imports', () => {
  // SPEC G10
  test('the page updates in place, without a full reload', async () => {
    const route = (
      from: string,
    ) => `import { createFileRoute } from '@tanstack/react-router'
import { label } from '${from}'
export const Route = createFileRoute('/')({ component: Page })
function Page() {
  return <p data-testid="label">{label}</p>
}
`
    const server = await startDevServer({
      start: {},
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      files: {
        ...reactApp,
        'src/a.ts': `export const label = 'from-a'\n`,
        'src/b.ts': `export const label = 'from-b'\n`,
        'src/routes/index.tsx': route('../a'),
      },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await server.idle()

    await server.edit({ 'src/routes/index.tsx': route('../b') })

    await browser.waitForText('from-b', { selector: '[data-testid=label]' })
    expect(browser.loads()).toBe(1)
    expect(
      describeHmr(
        server.hmr.filter(
          (message) =>
            message.environment === 'client' && message.type === 'full-reload',
        ),
      ),
    ).toEqual([])
    expect(browser.errors).toEqual([])
  })
})

describe('Vite dev: editing a middleware', () => {
  const middleware = (
    marker: string,
  ) => `import { createMiddleware } from '@tanstack/react-start'
export const mw = createMiddleware({ type: 'function' })
  .client(({ next }) => next())
  .server(({ next }) => next({ context: { marker: '${marker}' } }))
`

  test('the client never gets the edited .server(), and SSR runs the new one', async () => {
    const server = await startDevServer({
      start: {},
      files: {
        ...startRequestFiles,
        'src/mw.ts': middleware('MARK_SERVER_V1'),
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { mw } from './mw'
export const marker = createServerFn()
  .middleware([mw])
  .handler(async ({ context }) => context.marker)
`,
      },
    })
    const ssrMarker = async () =>
      callServerFn(server, (await server.import('/src/fns.ts')).marker)
    expect(
      modulesContaining(await server.load('/src/mw.ts'), 'MARK_SERVER_V1'),
    ).toEqual([])
    expect(await ssrMarker()).toBe('MARK_SERVER_V1')

    await server.edit({ 'src/mw.ts': middleware('MARK_SERVER_V2') })

    expect(
      modulesContaining(await server.load('/src/mw.ts'), 'MARK_SERVER_V2'),
    ).toEqual([])
    expect(await ssrMarker()).toBe('MARK_SERVER_V2')
  })
})

describe('Vite dev: editing an isomorphic fn', () => {
  const isomorphic = (
    version: string,
  ) => `import { createIsomorphicFn } from '@tanstack/react-start'
export const where = createIsomorphicFn()
  .server(() => 'MARK_SERVER_${version}')
  .client(() => 'MARK_CLIENT_${version}')
`

  test('each environment runs its edited branch, and the client never gets the server one', async () => {
    const server = await startBrowserStartDevServer({
      files: { 'src/iso.ts': isomorphic('V1') },
    })
    const run = async (version: string) => ({
      client: (
        await runViteClient(server, '/src/iso.ts', 'return entry.where()')
      ).result,
      ssr: (await server.import('/src/iso.ts')).where(),
      serverCodeInClient: modulesContaining(
        await server.load('/src/iso.ts'),
        `MARK_SERVER_${version}`,
      ),
    })
    expect(await run('V1')).toEqual({
      client: 'MARK_CLIENT_V1',
      ssr: 'MARK_SERVER_V1',
      serverCodeInClient: [],
    })

    await server.edit({ 'src/iso.ts': isomorphic('V2') })

    expect(await run('V2')).toEqual({
      client: 'MARK_CLIENT_V2',
      ssr: 'MARK_SERVER_V2',
      serverCodeInClient: [],
    })
  })
})

describe('Vite dev: restoring a deleted import', () => {
  const value = (version: string) =>
    `export const value = () => 'MARK_${version}'\n`

  // Another plugin transforms the importer slowly in SSR, so that Vite handles
  // the restored file meanwhile.
  test('SSR loads the restored file, restored with another new file', async () => {
    const server = await startDevServer({
      plugins: [
        {
          name: 'slow-ssr-transform',
          async transform(_code, id) {
            if (
              this.environment.name === 'ssr' &&
              id.endsWith('/src/uses.ts')
            ) {
              await new Promise((resolve) => setTimeout(resolve, 300))
            }
          },
        },
      ],
      files: {
        'src/value.ts': value('V1'),
        'src/uses.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
import { value } from './value'
export const read = createIsomorphicFn()
  .server(() => value())
  .client(() => 'MARK_CLIENT')
`,
        'src/entry.ts': `export * as uses from './uses'\n`,
      },
    })
    const read = async () =>
      (await server.import('/src/entry.ts')).uses.read() as string
    expect(await read()).toBe('MARK_V1')

    await server.edit({ 'src/value.ts': null })
    await expect(read()).rejects.toThrow()

    await server.edit({
      'src/other.ts': `export {}\n`,
      'src/value.ts': value('V2'),
    })

    await expect
      .poll(() => read().catch((error: unknown) => String(error)), {
        timeout: 10_000,
      })
      .toBe('MARK_V2')
  })
})

describe('Vite full-bundle dev (bundledDev)', () => {
  const fns = (
    version: string,
    head = '',
  ) => `${head}import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_HANDLER_${version}')
export const label = () => 'MARK_CLIENT_LABEL'
`
  const entry = `export { fn, label } from './fns'\n`
  const bundledClientEntry = {
    'harness/client-entry.ts': `export * from '../src/entry'\n`,
  }

  async function callById(server: Awaited<ReturnType<typeof startDevServer>>) {
    const { fn } = await server.import('/src/fns.ts')
    return callServerFn(server, fn)
  }

  // #8407
  test('a server fn module with a top-level call of a dependency bundles for the client without its handler', async () => {
    const server = await startDevServer({
      plugins: [react()],
      bundledDev: { entry: 'src/entry.ts' },
      files: {
        ...bundledClientEntry,
        'src/fns.ts': fns(
          'V1',
          `import { z } from 'zod'\nexport const schema = z.object({})\n`,
        ),
        'src/entry.ts': entry,
      },
    })
    const bundle = await server.clientBundle()
    expect(modulesContaining(bundle, 'MARK_CLIENT_LABEL')).not.toEqual([])
    expect(modulesContaining(bundle, 'MARK_HANDLER_V1')).toEqual([])
    expect(server.logs.filter((log) => log.startsWith('error:'))).toEqual([])
  })

  test('a custom generateFunctionId is not called in dev: an id it would refuse does not fail the client bundle', async () => {
    const calls: Array<string> = []
    const server = await startDevServer({
      start: {
        serverFns: {
          generateFunctionId: ({ functionName }) => {
            calls.push(functionName)
            return 'a#b'
          },
        },
      },
      plugins: [react()],
      bundledDev: { entry: 'src/entry.ts' },
      files: {
        ...bundledClientEntry,
        'src/fns.ts': fns('V1'),
        'src/entry.ts': entry,
      },
    })
    const bundle = await server.clientBundle()
    expect({
      label: modulesContaining(bundle, 'MARK_CLIENT_LABEL').length > 0,
      errors: server.logs.filter((log) => log.startsWith('error:')),
      calls,
    }).toEqual({ label: true, errors: [], calls: [] })
  })

  // #7535
  test('SSR runs an edited handler, called directly and by id', async () => {
    const server = await startDevServer({
      start: {},
      plugins: [react()],
      bundledDev: { entry: 'src/entry.ts' },
      files: {
        ...startRequestFiles,
        ...bundledClientEntry,
        'src/fns.ts': fns('V1'),
        'src/entry.ts': entry,
      },
    })
    expect(await callById(server)).toBe('MARK_HANDLER_V1')

    await server.edit({ 'src/fns.ts': fns('V2') })

    const { fn } = await server.import('/src/fns.ts')
    expect({
      called: await inDevRequest(server, () => fn()),
      byId: await callById(server),
    }).toEqual({
      called: 'MARK_HANDLER_V2',
      byId: 'MARK_HANDLER_V2',
    })
  })

  async function editFactoryIntoBuilder(
    beforeEdit?: (
      server: Awaited<ReturnType<typeof startDevServer>>,
    ) => Promise<void>,
  ) {
    const server = await startDevServer({
      start: {},
      plugins: [react()],
      bundledDev: { entry: 'src/a.tsx' },
      files: {
        ...startRequestFiles,
        'harness/client-entry.ts': `export * from '../src/a'\n`,
        'src/b.ts': plain,
        'src/db.ts': `export const db = { x: () => 'MARK_DB_SECRET' }\n`,
        'src/a.tsx': `import { base } from './b'
import { db } from './db'
export const fn = base.handler(async () => db.x())
`,
      },
    })
    if (
      modulesContaining(await server.clientBundle(), 'MARK_DB_SECRET')
        .length === 0
    ) {
      throw new Error('before the edit, the client bundle has no handler')
    }
    await beforeEdit?.(server)
    await server.edit({ 'src/b.ts': factory })
    return server
  }

  // #8062
  test('a module whose factory becomes a server fn builder bundles again without errors', async () => {
    const server = await editFactoryIntoBuilder()
    await server.clientBundle()
    expect(server.logs.filter((log) => log.startsWith('error:'))).toEqual([])
  })

  test('a module whose factory becomes a server fn builder: SSR runs the importer as a server fn', async () => {
    const server = await editFactoryIntoBuilder(async (plainServer) => {
      const { fn } = await plainServer.import('/src/a.tsx')
      expect(fn.url).toBeUndefined()
    })
    const { fn } = await server.import('/src/a.tsx')
    expect(await inDevRequest(server, () => fn())).toBe('MARK_DB_SECRET')
    expect(await callServerFn(server, fn)).toBe('MARK_DB_SECRET')
  })

  test('a module whose factory becomes a server fn builder: the client bundle drops the handler', async () => {
    const server = await editFactoryIntoBuilder()
    // (right after the edit, `clientBundle()` is still the bundle before
    // it: wait for the edit's build)
    await expect
      .poll(
        async () =>
          modulesContaining(await server.clientBundle(), 'MARK_DB_SECRET'),
        { timeout: 10_000 },
      )
      .toEqual([])
  })
})
