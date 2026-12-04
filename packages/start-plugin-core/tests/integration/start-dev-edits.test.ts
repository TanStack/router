/**
 * Start on a running Vite dev server after edits, where main was wrong
 * (oracle/KNOWN-BUGS.md); client code runs in a real browser page.
 */
import { describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  callServerFn,
  inDevRequest,
  startDevServer,
  startRequestFiles,
} from '../dev-server'
import { probeMockPrelude } from '../importProtection/mock-helpers'
import { starReexportApps } from '../importProtection/start-apps'
import {
  runViteClient,
  startBrowserStartDevServer,
} from './importProtection/client-pages'
import { modulesContaining } from './importProtection/hosts'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { ImportProtectionOptions } from '../importProtection/start-apps'

const dbModule = `export const db = { x: () => 'MARK_DB_SECRET' }\n`

async function inClient(
  server: Pick<DevServer, 'url'>,
  entry: string,
  script: string,
): Promise<unknown> {
  return runViteClient(server, entry, script).then(
    ({ result }) => result,
    (error: Error) => `throws: ${error.message.split('\n')[0]}`,
  )
}

describe('editing a server fn factory', () => {
  async function editFactory(importFrom: string) {
    const server = await startBrowserStartDevServer({
      files: {
        'src/b.ts': `export const base = { handler: (fn: () => unknown) => fn }\n`,
        'src/c.ts': `export * from './b'\n`,
        'src/d.ts': `import { base } from './b'\nexport { base }\n`,
        'src/db.ts': dbModule,
        'src/a.tsx': `import { base } from '${importFrom}'
import { db } from './db'
export const fn = base.handler(async () => db.x())
`,
      },
    })
    expect(
      await inClient(server, '/src/a.tsx', 'return await entry.fn()'),
    ).toBe('MARK_DB_SECRET')

    await server.edit({
      'src/b.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
    })
    return { server, client: await server.load('/src/a.tsx') }
  }

  // On main: a module two imports from an edited factory keeps the old
  // factory's code until a restart.
  test.each([
    { name: 'export *', from: './c' },
    { name: 'an import and an export', from: './d' },
  ])(
    'client: a module importing an edited factory module through a re-export ($name) loads no server code',
    async ({ from }) => {
      const { client } = await editFactory(from)
      expect(modulesContaining(client, 'MARK_DB_SECRET')).toEqual([])
    },
  )
})

describe('editing a server fn factory (SSR)', () => {
  async function editFactorySsr(importFrom: string) {
    const server = await startDevServer({
      files: {
        ...startRequestFiles,
        'src/b.ts': `export const base = { handler: (fn: () => unknown) => fn }\n`,
        'src/c.ts': `export * from './b'\n`,
        'src/d.ts': `import { base } from './b'\nexport { base }\n`,
        'src/db.server.ts': dbModule,
        'src/a.tsx': `import { base } from '${importFrom}'
import { db } from './db.server'
export const fn = base.handler(async () => db.x())
`,
      },
    })
    const before = (await server.import('/src/a.tsx')).fn
    expect(before.url).toBeUndefined()
    await server.edit({
      'src/b.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
    })
    const { fn } = await server.import('/src/a.tsx')
    const settle = async (run: () => unknown) => {
      try {
        return await run()
      } catch (error) {
        return `throws: ${(error as Error).message}`
      }
    }
    return {
      url: typeof fn.url,
      called: await settle(() => inDevRequest(server, () => fn())),
      byId: await settle(() => callServerFn(server, fn)),
    }
  }

  const serverFn = {
    url: 'string',
    called: 'MARK_DB_SECRET',
    byId: 'MARK_DB_SECRET',
  }

  // On main: an SSR module importing an edited factory through a re-export
  // keeps the old factory's code until a restart.
  test.each([
    { name: 'export *', from: './c' },
    { name: 'an import and an export', from: './d' },
  ])(
    'SSR: a module importing an edited factory module through a re-export ($name) gets a server fn',
    async ({ from }) => {
      expect(await editFactorySsr(from)).toEqual(serverFn)
    },
  )
})

describe('import protection', () => {
  const importProtection = (router: string) => ({
    importProtection: {},
    router: { entry: router },
  })

  const deniedCallFiles = (denied: string) => ({
    'src/a.ts': `import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '${denied}'
const request = getRequest()
export const fn = createServerFn().handler(async () => request)
`,
    'src/request.server.ts': `export const getRequest = () => ({ url: 'MARK_REQUEST_SECRET' })\n`,
  })

  async function loadClient(
    server: Awaited<ReturnType<typeof startDevServer>>,
  ) {
    const modules = await server.load('/src/a.ts', { skip: /^\/@vite\b/ })
    return {
      secret: modulesContaining(modules, 'MARK_REQUEST_SECRET'),
      functionId: await inClient(
        server,
        '/src/a.ts',
        'return typeof entry.fn.url',
      ),
    }
  }

  // On main: the client transform of a module calling a denied specifier fails
  // (500), so the page does not hydrate (#8554).
  test.for([
    {
      name: 'a denied file at the top level loads, without the denied code',
      denied: './request.server',
    },
    {
      name: 'a denied specifier at the top level loads',
      denied: '@tanstack/react-start/server',
    },
  ])(
    'client: a server fn module calling a function of $name',
    async ({ denied }) => {
      const server = await startBrowserStartDevServer({
        files: deniedCallFiles(denied),
        start: importProtection('a.ts'),
      })
      expect(await loadClient(server)).toEqual({
        secret: [],
        functionId: 'string',
      })
    },
  )

  async function removeMarker(edits: Record<string, string> = {}) {
    const server = await startBrowserStartDevServer({
      files: {
        'src/b.ts': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_B_CODE'
`,
        'src/a.ts': `import { secret } from './b'
export const read = () => secret()
`,
      },
      start: importProtection('a.ts'),
    })
    await server.load('/src/b.ts')
    expect(
      modulesContaining(await server.load('/src/a.ts'), 'MARK_B_CODE'),
    ).toEqual([])

    await server.edit({
      'src/b.ts': `export const secret = () => 'MARK_B_CODE'\n`,
      ...edits,
    })
    return inClient(
      server,
      '/src/a.ts',
      `const value = entry.read()
return typeof value === 'string' ? value : 'not the module value (' + typeof value + ')'`,
    )
  }

  // On main: importers of a module whose server-only marker was removed keep a
  // mock until edited or restarted.
  test('client: the importer of a module whose server-only marker was removed loads the module', async () => {
    expect(await removeMarker()).toBe('MARK_B_CODE')
  })

  async function inClientOf(
    files: Record<string, string>,
    script: string,
    protection: ImportProtectionOptions = {},
  ) {
    const server = await startBrowserStartDevServer({
      files: {
        'src/request.server.ts': `export const getRequest = () => ({ url: '/' })\n`,
        ...files,
      },
      start: { ...importProtection('c.ts'), importProtection: protection },
    })
    return {
      result: await inClient(
        server,
        '/src/c.ts',
        `${probeMockPrelude}${script}`,
      ),
      server,
    }
  }

  // SPEC J6.8. On main: a client module importing a name re-exported with
  // `export *` from a denied module fails to load.
  for (const app of starReexportApps) {
    test(`client: a name re-exported with \`export *\` from ${app.name} is a mock, or the server warns at the \`export *\``, async () => {
      const { files, importProtection: protection } = app
      const { result, server } = await inClientOf(
        files,
        `const secretIn = []
for (const { name } of performance.getEntriesByType('resource')) {
  if ((await (await fetch(name)).text()).includes('MARK_SECRET')) {
    secretIn.push(new URL(name).pathname)
  }
}
return { mock: isSafeMock(entry.v), secretIn }`,
        protection,
      )
      const run = result as { mock: boolean; secretIn: Array<string> }
      expect(typeof result === 'string' ? result : run.secretIn).toEqual([])
      if (!run.mock) {
        expectDiagnostic(server.diagnostics, {
          file: 'src/b.ts',
          root: server.root,
          position: { line: 1 },
        })
      }
    })
  }
})

// An exported call's arguments are part of the export: an edit of them
// re-plans the importers.
test('client: the importer of an isomorphic fn whose implementation an edit makes a server fn builder loads no server code', async () => {
  const server = await startBrowserStartDevServer({
    files: {
      'src/iso.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
export const iso = createIsomorphicFn()
`,
      'src/b.ts': `import { iso } from './iso'
export const make = iso.client(() => ({ handler: (fn: () => unknown) => fn }))
`,
      'src/db.ts': dbModule,
      'src/a.tsx': `import { make } from './b'
import { db } from './db'
export const fn = make().handler(async () => db.x())
`,
    },
  })
  expect(await inClient(server, '/src/a.tsx', 'return await entry.fn()')).toBe(
    'MARK_DB_SECRET',
  )
  await server.edit({
    'src/b.ts': `import { createServerFn } from '@tanstack/react-start'
import { iso } from './iso'
export const make = iso.client(() => createServerFn())
`,
  })
  const client = await server.load('/src/a.tsx').catch((e: Error) => e)
  expect(
    client instanceof Error ? [] : modulesContaining(client, 'MARK_DB_SECRET'),
  ).toEqual([])
})
