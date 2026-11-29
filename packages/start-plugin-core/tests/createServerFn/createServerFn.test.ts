import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { linkWorkspacePackages } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAfterAll } from '../file-end'
import {
  callFromClient,
  callOnServer,
  callServerFnThroughCallers,
  compileError,
  createStartHost,
  expectCompileError,
  inPage,
  serveCase,
  serverFnUrls,
} from '../regression-helpers'
import {
  factoryBuilderModule,
  queryDistinctModule,
  virtualFactories,
} from '../compiler-inputs'
import { untilInDom } from '../page-values'
import type { StartHost } from '../start-host'
import type { Plugin } from 'vite'

/** A user plugin serving one virtual module by its exact id, re-exporting Start's factory. */
function exactVirtualFactory(): Plugin {
  const id = 'virtual:exact-server-fn-factory'
  return {
    name: 'test:exact-virtual-server-fn-factory',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load: (loaded) =>
      loaded === `\0${id}`
        ? `export { createServerFn as createAppServerFn } from '@tanstack/react-start'`
        : null,
  }
}

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() =>
    createStartHost({
      plugins: [virtualFactories(), exactVirtualFactory()],
    }),
  )
}, 60_000)

describe('createServerFn compiles correctly', () => {
  // SPEC G5, §5.7: a server fn without its handler fails at its line, counting \n, \r\n, \r, U+2028, U+2029
  test.each([
    ['\\n', '\n'],
    ['\\r\\n', '\r\n'],
    ['a lone \\r', '\r'],
    ['U+2028', ' '],
    ['U+2029', ' '],
  ])(
    'reports the location of a diagnostic with %s line endings',
    async (_name, eol) => {
      const source = [
        `import { createServerFn } from '@tanstack/react-start'`,
        `export const fn = createServerFn().handler()`,
      ].join(eol)
      expectCompileError(
        await compileError(await host.case({ 'module.tsx': source })),
        { source, at: 'createServerFn()' },
      )
    },
  )

  test('reports the location of a diagnostic deep in the module', async () => {
    const source = [
      `import { createServerFn } from '@tanstack/react-start'`,
      ...Array.from({ length: 10 }, (_, i) => `export const v${i} = ${i}`),
      `export const fn = createServerFn().handler()`,
    ].join('\n')
    expectCompileError(
      await compileError(await host.case({ 'module.tsx': source })),
      { source, at: 'createServerFn()' },
    )
  })

  // SPEC §8, G5: destructuring a server fn (TS2339) fails at the declaration
  test('rejects a destructured server fn', async () => {
    const source = `import { createServerFn } from '@tanstack/react-start'
export const { fn } = createServerFn().handler(async () => 1)`
    expectCompileError(
      await compileError(await host.case({ 'module.tsx': source })),
      { source, at: '{ fn }' },
    )
  })

  test('should not remove handler identifier bindings that are still referenced', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerFn } from '@tanstack/react-start'
import { getUsers } from './server'

export const getUsersFn = createServerFn().handler(getUsers)
export const ref = getUsers`,
      'server.ts': `export const getUsers = async () => 'users'\n`,
    })
    expect(
      await inPage(
        served,
        `return [module.ref === (await load('server.ts')).getUsers, typeof module.getUsersFn.url]`,
      ),
    ).toEqual([true, 'string'])
    expect(await callServerFnThroughCallers(served, 'module.getUsersFn')).toBe(
      'users',
    )
  })

  // a second argument (through a cast) must not reach the client either
  test('a handler called with a second argument leaves the client with it', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
export const fn = (createServerFn() as any).handler(async () => 'first', async () => db.x())`,
      'db.server.ts': `export const db = { x: () => 'second' }\n`,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('first')
  })

  test('keeps query-bearing virtual module identities distinct', async () => {
    // two virtual modules differing only by their query
    const served = await serveCase(
      host,
      { 'test.ts': queryDistinctModule },
      { file: 'test.ts' },
    )
    expect(served.code.client).not.toContain('issue-handler')
    expect(
      await serverFnUrls(served, 'module', { file: 'test.ts' }),
    ).toHaveLength(1)
    expect(
      await callServerFnThroughCallers(
        served,
        'module.issueServerFn',
        undefined,
        { file: 'test.ts' },
      ),
    ).toBe('issue-handler')
  })
})

// a factory a virtual module provides
test('a server fn whose factory a virtual module serves by its exact id compiles in dev', async () => {
  const served = await serveCase(host, {
    'module.tsx': `import { createAppServerFn } from 'virtual:exact-server-fn-factory'
export const fn = createAppServerFn().handler(async () => 'virtual-factory-handler')`,
  })
  expect(served.code.client).not.toContain('virtual-factory-handler')
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe(
    'virtual-factory-handler',
  )
})

describe('server fns need a handler', () => {
  // SPEC G5: a user error reported at the server fn in every environment
  test('require a handler function', async () => {
    const source = `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler()`
    const startCase = await host.case({ 'module.tsx': source })
    for (const environment of ['client', 'ssr'] as const) {
      expectCompileError(await compileError(startCase, environment), {
        source,
        at: 'createServerFn()',
      })
    }
  })
})

describe('server fns of builders, route files and reformatted code', () => {
  test('a server fn builder with middleware is callable as a factory', async () => {
    const served = await serveCase(host, {
      'module.tsx': factoryBuilderModule,
    })
    expect(served.code.client).not.toContain('MARK_AUTHED_HANDLER_BODY')
    expect(served.code.client).not.toContain('MARK_DELETE_HANDLER_BODY')
    expect(await serverFnUrls(served)).toHaveLength(2)
    expect(await inPage(served, 'return module.x')).toBe('fakeFn')
    const expected = [
      ['myAuthedFn', { auth: 'auth' }],
      ['deleteUserFn', { auth: 'auth', admin: 'admin' }],
    ]
    expect([
      await callFromClient(served, 'module.myAuthedFn'),
      await callFromClient(served, 'module.deleteUserFn'),
    ]).toEqual(expected)
    expect([
      await callOnServer(served, 'module.myAuthedFn'),
      await callOnServer(served, 'module.deleteUserFn'),
    ]).toEqual(expected)
  })

  test('a route file: the provider runs the server fns, each output runs its isomorphic branch', async () => {
    const code = `import { createFileRoute } from '@tanstack/react-router'
import { createIsomorphicFn, createServerFn } from '@tanstack/react-start'
import { useState } from 'react'

const getEnv = createIsomorphicFn()
  .server(() => 'server')
  .client(() => 'client')

const getServerEnv = createServerFn().handler(() => getEnv())

const getEcho = createIsomorphicFn()
  .server((input: string) => 'server received ' + input)
  .client((input) => 'client received ' + input)

const getServerEcho = createServerFn()
  .validator((input: string) => input)
  .handler(({ data }) => getEcho(data))

export const Route = createFileRoute('/isomorphic-fns')({
  component: RouteComponent,
  loader() {
    return { envOnLoad: getEnv() }
  },
})

function RouteComponent() {
  const [results, setResults] = useState<Partial<Record<string, string>>>()
  async function handleClick() {
    const [serverEnv, serverEcho] = await Promise.all([
      getServerEnv(),
      getServerEcho({ data: 'hello' }),
    ])
    setResults({ envOnClick: getEnv(), echo: getEcho('hello'), serverEnv, serverEcho })
  }
  return <button onClick={handleClick}>{JSON.stringify(results)}</button>
}`
    const served = await serveCase(host, {
      'module.tsx': code,
      'mount.tsx': `import { createRoot } from 'react-dom/client'
import { Route } from './module'
export function mount(element: HTMLElement) {
  const Component = Route.options.component!
  createRoot(element).render(<Component />)
}
`,
    })
    expect(
      await inPage(
        served,
        `${untilInDom}
const element = document.createElement('div')
document.body.append(element)
const { mount } = await load('mount.tsx')
mount(element)
const button = await untilInDom(element, () => element.querySelector('button') ?? undefined)
button.click()
const results = await untilInDom(element, () => button.textContent ? JSON.parse(button.textContent) : undefined)
element.remove()
return results`,
      ),
    ).toEqual({
      envOnClick: 'client',
      echo: 'client received hello',
      serverEnv: 'server',
      serverEcho: 'server received hello',
    })
    expect(
      await inPage(served, 'return module.Route.options.loader()'),
    ).toEqual({ envOnLoad: 'client' })
    expect((await served.ssr()).Route.options.loader()).toEqual({
      envOnLoad: 'server',
    })
  })

  // reformatted code (the dot on its own line) and a builder from another module (TanStack/router#7280)
  describe.each<{
    where: string
    files: Record<string, string>
    head: string
  }>([
    {
      where: 'the module',
      files: {},
      head: `import { createServerFn } from '@tanstack/react-start'
const base = createServerFn()`,
    },
    {
      where: 'another module',
      files: {
        'builder.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()`,
      },
      head: `import { base } from './builder'`,
    },
  ])('with the builder of $where', ({ files, head }) => {
    test.each([
      { name: 'spaces before the call', call: '.handler  (' },
      { name: 'a newline before the call', call: '.handler\n(' },
      { name: 'a newline after the dot', call: '.\n  handler(' },
      { name: 'a tab before the call', call: '.handler\t(' },
      { name: 'a comment after the dot', call: './* c */handler(' },
    ])('a handler called with $name is extracted', async ({ call }) => {
      const served = await serveCase(host, {
        'module.tsx': `${head}
import { db } from './db.server'
export const fn = base${call}async () => db.x())`,
        'db.server.ts': `export const db = { x: () => 'x' }\n`,
        ...files,
      })
      expectNotLoaded(await served.loads(), ['./db.server'])
      expect(await serverFnUrls(served)).toHaveLength(1)
      expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('x')
    })
  })
})

describe('server fns outside the app root', () => {
  // a module outside the Vite root (`/@fs/`): called by id, its server-only modules off the client
  test('dev: a server fn in a module outside the app root runs by id', async () => {
    const shared = await mkdtemp(
      path.join(path.dirname(host.root), '.start-shared-'),
    )
    try {
      await linkWorkspacePackages(shared, ['@tanstack/react-start'])
      await writeFile(
        path.join(shared, 'fn.ts'),
        `import { createServerFn } from '@tanstack/react-start'
import { db } from './db.server'
export const sharedFn = createServerFn().handler(async () => db.x())
`,
      )
      await writeFile(
        path.join(shared, 'db.server.ts'),
        `export const db = { x: () => 'from outside the root' }\n`,
      )
      const specifier = path
        .relative(path.join(host.root, 'src/cases/c'), path.join(shared, 'fn'))
        .split(path.sep)
        .join('/')
      const served = await serveCase(host, {
        'module.tsx': `export { sharedFn as fn } from '${specifier}'\n`,
      })
      expect(await serverFnUrls(served)).toHaveLength(1)
      expect(await callServerFnThroughCallers(served, 'module.fn')).toBe(
        'from outside the root',
      )
      expect(
        (await served.loads()).filter((loaded) => loaded.includes('db.server')),
      ).toEqual([])
    } finally {
      await rm(shared, { recursive: true, force: true })
    }
  })
})

// cross-module prefetch may reach one (module, export) from two imports at once
describe('builders derived from one imported builder', () => {
  const dbFile = `export const db = { x: () => 'x', secret: () => 'secret' }\n`
  const baseFile = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()`

  // Control: one derived builder alone is recognised.
  test('one builder derived from an imported builder: its handler leaves the client', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { authed } from './builders'
import { db } from './db.server'
export const fn = authed.handler(async () => db.secret())`,
      'builders.ts': `import { base } from './base'
export const authed = base.middleware([])`,
      'base.ts': baseFile,
      'db.server.ts': dbFile,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(await serverFnUrls(served)).toHaveLength(1)
    expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('secret')
  })

  test('two builders of one module derived from one imported builder: both handlers leave the client', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { authedGet, authedPost } from './builders'
import { db } from './db.server'
export const getFn = authedGet.handler(async () => db.x())
export const postFn = authedPost.handler(async () => db.secret())`,
      'builders.ts': `import { base } from './base'
export const authedGet = base.middleware([])
export const authedPost = base.middleware([])`,
      'base.ts': baseFile,
      'db.server.ts': dbFile,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(await serverFnUrls(served)).toHaveLength(2)
    expect(await callServerFnThroughCallers(served, 'module.postFn')).toBe(
      'secret',
    )
  })

  // two lookups entering one import cycle at once from each side must both settle
  test('two imports entering one import cycle at once: compiling settles and both handlers leave the client', async () => {
    const served = await serveCase(host, {
      'module.tsx': `import { authedA, f } from './a'
import { authedB, g } from './b'
import { db } from './db.server'
export const fnA = authedA.handler(async () => db.x())
export const fnB = authedB.handler(async () => db.secret())
export const calls = [f, g]`,
      'a.ts': `import { base } from './base'
import { g } from './b'
export const authedA = base.middleware([])
export function f(): unknown {
  return g()
}`,
      'b.ts': `import { base } from './base'
import { f } from './a'
export const authedB = base.middleware([])
export function g(): unknown {
  return f()
}`,
      'base.ts': baseFile,
      'db.server.ts': dbFile,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(await serverFnUrls(served)).toHaveLength(2)
    expect(await callServerFnThroughCallers(served, 'module.fnB')).toBe(
      'secret',
    )
  })
})
