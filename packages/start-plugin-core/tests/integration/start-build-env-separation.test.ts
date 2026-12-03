/**
 * Start's environment separation in real builds: server code never reaches the
 * client bundle, and the server build still runs it.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import {
  buildStartShared,
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { solidAppConfig } from './hydrate-pages'
import type { StartBuild } from '../build-harness'

async function expectCallsTheServer(client: StartBuild['client']) {
  const called = (
    await client.run(`${requestsOfPrelude}
return { url: entry.greet.url, requests: await requestsOf(entry.greet) }`)
  ).result as { url: string; requests: Array<unknown> }
  expect(called.url).toMatch(/^\/_serverFn\/./)
  expect(called.requests).toEqual([{ url: called.url, method: 'GET' }])
}

describe.each(startBundlers)('%s build', (bundler) => {
  describe.each(['react', 'solid'] as const)('%s app', (framework) => {
    const appConfig = framework === 'solid' ? solidAppConfig : {}

    // Whether the SSR build loads the handler eagerly or on demand is left
    // open.
    test('a server function handler is only in the SSR build, and runs there', async () => {
      const { client, ssr } = await buildStart({
        bundler,
        framework,
        ...appConfig,
        files: {
          'fns.ts': `import { createServerFn } from '@tanstack/${framework}-start'
export const greet = createServerFn().handler(() => 'MARK_HANDLER')
`,
          'entry.ts': `export { greet } from './fns'
`,
        },
      })
      expect(client.where('MARK_HANDLER')).toBe('nowhere')
      expect(ssr.where('MARK_HANDLER')).not.toBe('nowhere')
      expect((await ssr.run(`return await entry.greet()`)).result).toBe(
        'MARK_HANDLER',
      )
      await expectCallsTheServer(client)
    })

    test('an isomorphic function keeps the branch of each build', async () => {
      const { client, ssr } = await buildStart({
        bundler,
        framework,
        ...appConfig,
        files: {
          'entry.ts': `import { createIsomorphicFn } from '@tanstack/${framework}-start'
export const where = createIsomorphicFn()
  .server(() => 'MARK_SERVER')
  .client(() => 'MARK_CLIENT')
`,
        },
      })
      expect({
        client: [client.where('MARK_CLIENT'), client.where('MARK_SERVER')],
        ssr: [ssr.where('MARK_CLIENT'), ssr.where('MARK_SERVER')],
      }).toEqual({ client: ['eager', 'nowhere'], ssr: ['nowhere', 'eager'] })
      expect([
        (await client.run(`return entry.where()`)).result,
        (await ssr.run(`return entry.where()`)).result,
      ]).toEqual(['MARK_CLIENT', 'MARK_SERVER'])
    })
  })

  const library = (name: string, code: string) => ({
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: 'module',
      exports: './index.js',
      peerDependencies: { '@tanstack/react-start': '*' },
    }),
    [`node_modules/${name}/index.js`]: code,
  })

  test("a library's server fn: the client gets an RPC without the handler, and the SSR build runs it by that id", async () => {
    const { client, ssr } = await buildStart({
      bundler,
      packageJson: {
        name: 'app',
        private: true,
        type: 'module',
        dependencies: { 'server-fn-lib': '*' },
      },
      files: {
        ...library(
          'server-fn-lib',
          `import { createServerFn } from '@tanstack/react-start'
export const libFn = createServerFn().handler(async () => 'MARK_LIB_HANDLER')
`,
        ),
        'src/client-entry.ts': `export { libFn } from 'server-fn-lib'\n`,
        'src/ssr-entry.ts': `export { libFn } from 'server-fn-lib'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect(client.where('MARK_LIB_HANDLER')).toBe('nowhere')
    const url = (await client.run(`return entry.libFn.url`)).result
    const { result } = await ssr.run(`${callByIdPrelude}return {
  called: await entry.libFn(),
  byId: await callById(serverFnId(${JSON.stringify(url)})),
}`)
    expect(result).toEqual({
      called: 'MARK_LIB_HANDLER',
      byId: 'MARK_LIB_HANDLER',
    })
  })

  describe('server code of each construct', () => {
    const dependency = (name: string, marker: string) => ({
      [`src/deps/${name}.ts`]: `;(globalThis as Record<string, unknown>).${marker} = 'loaded'
export const ${name} = (..._args: Array<unknown>) => '${marker}'
`,
    })

    const files = {
      ...dependency('handlerDep', 'MARK_HANDLER_DEP'),
      ...dependency('baseHandlerDep', 'MARK_BASE_HANDLER_DEP'),
      ...dependency('middlewareServer', 'MARK_MIDDLEWARE_SERVER'),
      ...dependency('middlewareValidator', 'MARK_MIDDLEWARE_VALIDATOR'),
      ...dependency('isomorphicServer', 'MARK_ISOMORPHIC_SERVER'),
      ...dependency('serverOnlyDep', 'MARK_SERVER_ONLY'),
      ...dependency('routeHandler', 'MARK_ROUTE_HANDLER'),
      ...dependency('routeHeaders', 'MARK_ROUTE_HEADERS'),
      ...dependency('routeSsr', 'MARK_ROUTE_SSR'),
      ...dependency('destructuredDefault', 'MARK_DESTRUCTURED_DEFAULT'),
      ...dependency('restDefault', 'MARK_REST_DEFAULT'),
      ...dependency('splitFnDefault', 'MARK_SPLIT_FN_DEFAULT'),
      ...dependency('arrayServerOnly', 'MARK_ARRAY_SERVER_ONLY'),
      ...dependency('namespaceConst', 'MARK_NAMESPACE_CONST'),
      ...dependency('namespaceFunction', 'MARK_NAMESPACE_FUNCTION'),
      ...dependency('namespaceClass', 'MARK_NAMESPACE_CLASS'),
      ...dependency('routeServerFn', 'MARK_ROUTE_SERVER_FN'),
      ...dependency('serverRouteHandler', 'MARK_SERVER_ROUTE'),
      ...dependency('startMiddleware', 'MARK_START_MIDDLEWARE'),
      ...dependency('builderValidator', 'MARK_BUILDER_VALIDATOR'),
      ...dependency(
        'builderMiddlewareValidator',
        'MARK_BUILDER_MIDDLEWARE_VALIDATOR',
      ),
      ...dependency(
        'builderMiddlewareServer',
        'MARK_BUILDER_MIDDLEWARE_SERVER',
      ),
      'src/deps/typedSchema.ts': `;(globalThis as Record<string, unknown>).MARK_TYPED_VALIDATOR = 'loaded'
export const typedSchema = (_name: string) => (_data: unknown) =>
  'MARK_TYPED_VALIDATOR'
`,
      // The middleware module imports no server fn factory: with one, the
      // Rsbuild SSR build fails to resolve `createMiddleware` (pinned in
      // start-build-server-fn-cases.test.ts).
      'src/builder-middleware.ts': `import { createMiddleware } from '@tanstack/react-start'
import { builderMiddlewareValidator } from './deps/builderMiddlewareValidator'
import { builderMiddlewareServer } from './deps/builderMiddlewareServer'
const validatedBase = createMiddleware({ type: 'function' }).validator(
  (data: unknown) => builderMiddlewareValidator(data),
)
export const validatedMiddleware = validatedBase.server(({ next }) => next())
const serverBase = createMiddleware({ type: 'function' }).server(({ next }) =>
  next({ context: { marker: builderMiddlewareServer() } }),
)
export const serverMiddleware = serverBase.client(({ next }) => next())
`,
      'src/builders.ts': `import { createServerFn } from '@tanstack/react-start'
import { builderValidator } from './deps/builderValidator'
import { typedSchema } from './deps/typedSchema'
const withValidator = createServerFn({ method: 'POST' }).validator(
  (data: unknown) => builderValidator(data),
)
export const validatedFn = withValidator.handler(async ({ data }) => data)
const themeValidator = typedSchema('theme')
type Theme = ReturnType<typeof themeValidator>
export const setTheme = createServerFn({ method: 'POST' })
  .validator(themeValidator)
  .handler(async ({ data }): Promise<Theme> => data)
`,
      'src/iso-builders.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
const serverBase = createIsomorphicFn().server(() => 'iso-var-server')
export const isoServerVar = serverBase.client(() => 'iso-var-client')
export const clientBase = createIsomorphicFn().client(() => 'iso-var-client')
export const isoClientVar = clientBase.server(() => 'iso-var-server')
`,
      'src/iso-receivers.ts': `import { createIsomorphicFn } from '@tanstack/react-start'
import * as iso from './iso-builders'
const makeIso = (label: string) => createIsomorphicFn().client(() => label)
export const isoNamespace = iso.clientBase.server(() => 'iso-var-server')
export const isoHelper = makeIso('iso-var-client').server(() => 'iso-var-server')
`,
      'src/middleware.ts': `import { createMiddleware } from '@tanstack/react-start'
import { middlewareServer } from './deps/middlewareServer'
import { middlewareValidator } from './deps/middlewareValidator'
export const fnMiddleware = createMiddleware({ type: 'function' })
  .validator((data: unknown) => middlewareValidator(data))
  .server(({ next }) => next({ context: { marker: middlewareServer() } }))
`,
      'src/base.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
      'node_modules/postgres/package.json': JSON.stringify({
        name: 'postgres',
        type: 'module',
        exports: { '.': './index.js' },
      }),
      'node_modules/postgres/index.js': `globalThis.MARK_POSTGRES = 'loaded'
export default function postgres(url) {
  return { url }
}
`,
      'src/db-middleware.ts': `import { createMiddleware } from '@tanstack/react-start'
import postgres from 'postgres'
function connect() {
  return postgres('MARK_DB_CONNECT')
}
export function dbMiddleware() {
  const sql = connect()
  return createMiddleware({ type: 'function' }).server(({ next }) =>
    next({ context: { marker: sql.url } }),
  )
}
export const db = dbMiddleware()
`,
      'src/fns.ts': `import {
  createIsomorphicFn,
  createServerFn,
  createServerOnlyFn,
} from '@tanstack/react-start'
import { base } from './base'
import { fnMiddleware } from './middleware'
import { handlerDep } from './deps/handlerDep'
import { baseHandlerDep } from './deps/baseHandlerDep'
import { isomorphicServer } from './deps/isomorphicServer'
import { serverOnlyDep } from './deps/serverOnlyDep'
export const fn = createServerFn()
  .middleware([fnMiddleware])
  .handler(async () => handlerDep())
export const fromBase = base.handler(async () => baseHandlerDep())
export const isomorphic = createIsomorphicFn()
  .server(() => isomorphicServer())
  .client(() => 'MARK_ISOMORPHIC_CLIENT')
export const serverOnly = createServerOnlyFn(() => serverOnlyDep())
`,
      'src/namespace-model.ts': `import { createServerOnlyFn } from '@tanstack/react-start'
import { namespaceConst } from './deps/namespaceConst'
import { namespaceFunction } from './deps/namespaceFunction'
import { namespaceClass } from './deps/namespaceClass'
namespace Model {
  const viaConst = () => namespaceConst()
  function viaFunction() {
    return namespaceFunction()
  }
  class ViaClass {
    static read() {
      return namespaceClass()
    }
  }
  export const readConst = createServerOnlyFn(() => viaConst())
  export const readFunction = createServerOnlyFn(() => viaFunction())
  export const readClass = createServerOnlyFn(() => ViaClass.read())
}
export default Model
`,
      'src/middleware-fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { serverMiddleware, validatedMiddleware } from './builder-middleware'
import { fnMiddleware } from './middleware'
import { db } from './db-middleware'
type Context = { marker?: string }
export const viaFnMiddleware = createServerFn()
  .middleware([fnMiddleware])
  .handler(async ({ context, data }) => ({
    marker: (context as Context).marker,
    data,
  }))
export const viaBuilderMiddleware = createServerFn()
  .middleware([serverMiddleware])
  .handler(async ({ context }) => (context as Context).marker)
export const viaBuilderValidator = createServerFn()
  .middleware([validatedMiddleware])
  .handler(async ({ data }) => data)
export const viaMiddlewareFactory = createServerFn()
  .middleware([db])
  .handler(async ({ context }) => (context as Context).marker)
export const viaStartMiddleware = createServerFn().handler(
  async ({ context }) => (context as unknown as Context).marker,
)
`,
      'src/start.ts': `import { createMiddleware, createStart } from '@tanstack/react-start'
import { startMiddleware } from './deps/startMiddleware'
const marker = createMiddleware().server(({ next }) =>
  next({ context: { marker: startMiddleware() } }),
)
export const startInstance = createStart(() => ({ requestMiddleware: [marker] }))
`,
      'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { routeHandler } from '../deps/routeHandler'
import { routeHeaders } from '../deps/routeHeaders'
import { routeSsr } from '../deps/routeSsr'
import { routeServerFn } from '../deps/routeServerFn'
const getData = createServerFn().handler(async () => routeServerFn())
export const Route = createFileRoute('/')({
  server: { handlers: { GET: () => new Response(routeHandler()) } },
  headers: () => ({ 'x-marker': routeHeaders() }),
  ssr: () => routeSsr() === 'MARK_ROUTE_SSR',
  loader: () => getData(),
  component: () => 'MARK_ROUTE_COMPONENT',
})
`,
      'src/routes/destructured.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { destructuredDefault } from '../deps/destructuredDefault'
const { title, secret = destructuredDefault() } = { title: 'MARK_DESTRUCTURED_TITLE' }
export const Route = createFileRoute('/destructured')({
  server: { handlers: { GET: () => new Response(secret) } },
  component: () => title,
})
`,
      'src/routes/destructured-rest.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { restDefault } from '../deps/restDefault'
const { secret = restDefault(), ...rest } = { title: 'MARK_REST_TITLE' }
export const Route = createFileRoute('/destructured-rest')({
  server: { handlers: { GET: () => new Response(secret) } },
  component: () => rest.title,
})
`,
      'src/routes/destructured-array-env.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'
import { arrayServerOnly } from '../deps/arrayServerOnly'
const [title, readIt] = ['MARK_ARRAY_ENV_TITLE', createServerOnlyFn(() => arrayServerOnly())]
export const Route = createFileRoute('/destructured-array-env')({
  server: { handlers: { GET: () => new Response(readIt()) } },
  component: () => title,
})
`,
      'src/routes/destructured-split-fn.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'
import { splitFnDefault } from '../deps/splitFnDefault'
const { picked = splitFnDefault(), kept } = { kept: 'MARK_SPLIT_FN_KEPT' } as { picked?: string; kept: string }
export const Route = createFileRoute('/destructured-split-fn')({
  loader: () => kept,
  component: () => 'MARK_SPLIT_FN_COMPONENT' + typeof createServerOnlyFn(() => picked),
})
`,
      'src/routes/api.ts': `import { createFileRoute } from '@tanstack/react-router'
import { serverRouteHandler } from '../deps/serverRouteHandler'
export const Route = createFileRoute('/api')({
  server: { handlers: { GET: () => new Response(serverRouteHandler()) } },
})
`,
      'src/entry.ts': `export { fn, fromBase, isomorphic, serverOnly } from './fns'
export { setTheme, validatedFn } from './builders'
export { isoClientVar, isoServerVar } from './iso-builders'
export { isoHelper, isoNamespace } from './iso-receivers'
export { serverMiddleware, validatedMiddleware } from './builder-middleware'
export { fnMiddleware } from './middleware'
export {
  viaBuilderMiddleware,
  viaBuilderValidator,
  viaFnMiddleware,
  viaMiddlewareFactory,
  viaStartMiddleware,
} from './middleware-fns'
export { default as Model } from './namespace-model'
export { getRouter } from './router'
`,
      'src/ssr-entry.ts': `export * from './entry'
${callByIdExports}`,
    }

    const routes = `${callByIdPrelude}const route = (id) =>
  Object.values(entry.getRouter().routeTree.children).find(
    (candidate) => candidate.options.id === id,
  )
const get = async (path) =>
  (await entry.startServerEntry.fetch(new Request(new URL(path, 'http://localhost')))).text()
`

    let build: StartBuild
    const openBuild = closeAfterAll()
    beforeAll(async () => {
      build = await openBuild(() =>
        buildStartShared({
          bundler,
          files,
          entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
        }),
      )
    }, 60_000)

    test('the client keeps the client code of these modules', () => {
      expect({
        isomorphic: build.client.where('MARK_ISOMORPHIC_CLIENT'),
        component: build.client.where('MARK_ROUTE_COMPONENT'),
        destructured: build.client.where('MARK_DESTRUCTURED_TITLE'),
        rest: build.client.where('MARK_REST_TITLE'),
        splitFn: build.client.where('MARK_SPLIT_FN_KEPT'),
        splitFnComponent: build.client.where('MARK_SPLIT_FN_COMPONENT'),
      }).toEqual({
        isomorphic: 'eager',
        component: 'lazy',
        destructured: 'lazy',
        rest: 'lazy',
        splitFn: 'eager',
        splitFnComponent: 'lazy',
      })
    })

    test('a default value only a server-only fn in a route component reads is not in the client bundle', () => {
      expect(build.client.where('MARK_SPLIT_FN_DEFAULT')).toBe('nowhere')
    })

    test.each<{
      construct: string
      marker: string | RegExp
      run: string
      expected?: unknown
    }>([
      {
        construct: 'a server fn handler',
        marker: 'MARK_HANDLER_DEP',
        run: `return await entry.fn()`,
      },
      {
        construct:
          'a server fn handler of a builder imported from another module',
        marker: 'MARK_BASE_HANDLER_DEP',
        run: `return await entry.fromBase()`,
      },
      {
        construct: 'a function middleware .server()',
        marker: 'MARK_MIDDLEWARE_SERVER',
        run: `return (await callById(serverFnId(entry.viaFnMiddleware))).marker`,
      },
      {
        construct: 'a function middleware validator',
        marker: 'MARK_MIDDLEWARE_VALIDATOR',
        run: `return (await callById(serverFnId(entry.viaFnMiddleware))).data`,
      },
      {
        construct: 'an isomorphic fn .server()',
        marker: 'MARK_ISOMORPHIC_SERVER',
        run: `return entry.isomorphic()`,
      },
      {
        construct: 'a server-only fn',
        marker: 'MARK_SERVER_ONLY',
        run: `return entry.serverOnly()`,
      },
      {
        construct: 'route server.handlers',
        marker: 'MARK_ROUTE_HANDLER',
        run: `return await get('/')`,
      },
      {
        construct: 'route headers',
        marker: 'MARK_ROUTE_HEADERS',
        run: `return route('/').options.headers()['x-marker']`,
      },
      {
        construct: 'route ssr',
        marker: 'MARK_ROUTE_SSR',
        run: `return route('/').options.ssr()`,
        expected: true,
      },
      {
        construct:
          'route server.handlers reading a default value in a declaration the component reads',
        marker: 'MARK_DESTRUCTURED_DEFAULT',
        run: `return await get('/destructured')`,
      },
      {
        construct:
          'route server.handlers reading a default value next to a rest element the component reads',
        marker: 'MARK_REST_DEFAULT',
        run: `return await get('/destructured-rest')`,
      },
      {
        construct:
          'route server.handlers calling a server-only fn of an array literal a declaration the component reads destructures',
        marker: 'MARK_ARRAY_SERVER_ONLY',
        run: `return await get('/destructured-array-env')`,
      },
      {
        construct: 'a server fn of a route file the loader calls',
        marker: 'MARK_ROUTE_SERVER_FN',
        run: `return await route('/').options.loader()`,
      },
      {
        construct: 'a server route',
        marker: 'MARK_SERVER_ROUTE',
        run: `return await get('/api')`,
      },
      {
        construct: 'a request middleware of src/start.ts',
        marker: 'MARK_START_MIDDLEWARE',
        run: `return await callById(serverFnId(entry.viaStartMiddleware))`,
      },
      {
        construct:
          'a function middleware .server() of a factory reading a call of a same-module helper',
        marker: /MARK_DB_CONNECT|MARK_POSTGRES/,
        run: `return await callById(serverFnId(entry.viaMiddlewareFactory))`,
        expected: 'MARK_DB_CONNECT',
      },
      {
        construct: 'a function middleware .server() on a builder variable',
        marker: 'MARK_BUILDER_MIDDLEWARE_SERVER',
        run: `return await callById(serverFnId(entry.viaBuilderMiddleware))`,
      },
      ...(
        [
          ['const', 'Const'],
          ['function', 'Function'],
          ['class', 'Class'],
        ] as const
      ).map(([kind, name]) => ({
        construct: `a namespace-local ${kind} only a createServerOnlyFn reads`,
        marker: `MARK_NAMESPACE_${kind.toUpperCase()}`,
        run: `return entry.Model.read${name}()`,
      })),
      {
        construct: 'a server fn validator on a builder variable',
        marker: 'MARK_BUILDER_VALIDATOR',
        run: `return await entry.validatedFn({ data: 'input' })`,
      },
      {
        construct: 'a function middleware validator on a builder variable',
        marker: 'MARK_BUILDER_MIDDLEWARE_VALIDATOR',
        run: `return await callById(serverFnId(entry.viaBuilderValidator))`,
      },
      {
        construct: 'a server fn validator schema that a type alias reads',
        marker: 'MARK_TYPED_VALIDATOR',
        run: `return await entry.setTheme({ data: 'light' })`,
      },
    ])(
      '$construct: its server code is not in the client bundle, and runs in the SSR build',
      async ({ marker, run, expected = marker }) => {
        expect(build.client.where(marker)).toBe('nowhere')
        expect((await build.ssr.run(`${routes}${run}`)).result).toEqual(
          expected,
        )
      },
    )

    const callInBoth = async (run: string) => {
      const [client, ssr] = await Promise.all([
        build.client.run(run),
        build.ssr.run(run),
      ])
      return { client: client.result, ssr: ssr.result }
    }

    test.each([
      { name: '.server() link', run: `return entry.isoServerVar()` },
      { name: '.client() link', run: `return entry.isoClientVar()` },
    ])(
      'an isomorphic fn whose $name is stored in a variable runs its implementation in each build',
      async ({ run }) => {
        expect(await callInBoth(run)).toEqual({
          client: 'iso-var-client',
          ssr: 'iso-var-server',
        })
      },
    )

    test.each([
      { name: 'a namespace member', run: `return entry.isoNamespace()` },
      { name: "a helper's call", run: `return entry.isoHelper()` },
    ])(
      'an isomorphic fn continued from $name runs its implementation in each build',
      async ({ run }) => {
        expect(await callInBoth(run)).toEqual({
          client: 'iso-var-client',
          ssr: 'iso-var-server',
        })
      },
    )

    // Its own build: Start's server entry renders with the real
    // `@tanstack/react-router`, not the shared build's stand-in.
    test('each server fn of the client runs by its id in the SSR build', async () => {
      const fnFiles = [
        'src/deps/handlerDep.ts',
        'src/deps/baseHandlerDep.ts',
        'src/deps/middlewareServer.ts',
        'src/deps/middlewareValidator.ts',
        'src/deps/isomorphicServer.ts',
        'src/deps/serverOnlyDep.ts',
        'src/deps/startMiddleware.ts',
        'src/middleware.ts',
        'src/base.ts',
        'src/fns.ts',
        'src/start.ts',
      ]
      const { client, ssr } = await buildStart({
        bundler,
        files: {
          ...Object.fromEntries(
            fnFiles.map((file) => [
              file,
              (files as Record<string, string>)[file]!,
            ]),
          ),
          'src/ssr-entry.ts': `export * from './fns'
${callByIdExports}`,
        },
        entry: { client: 'src/fns.ts', ssr: 'src/ssr-entry.ts' },
      })
      const urls = (
        await client.run(`return [entry.fn.url, entry.fromBase.url]`)
      ).result
      const { result } = await ssr.run(`${callByIdPrelude}const results = []
for (const url of ${JSON.stringify(urls)}) {
  results.push(await callById(serverFnId(url)))
}
return results`)
      expect(result).toEqual(['MARK_HANDLER_DEP', 'MARK_BASE_HANDLER_DEP'])
    })
  })
})

describe("Vite build with Vite's default client target", () => {
  // Vite's default client target lowers newer syntax after Start compiled the
  // module.
  test('a server function handler is only in the SSR build, and the client calls the server', async () => {
    const { client, ssr } = await buildStart({
      files: {
        'fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { secret } from './secret'
export const greet = createServerFn().handler(async () => secret?.() ?? 'MARK_NONE')
export const label = () => 'MARK_CLIENT_LABEL'
`,
        'secret.ts': `export const secret = () => 'MARK_HANDLER'\n`,
        'entry.ts': `export { greet, label } from './fns'\n`,
      },
      viteConfig: {
        environments: {
          client: { build: { target: 'baseline-widely-available' } },
        },
      },
    })
    expect({
      handler: client.where('MARK_HANDLER'),
      label: client.where('MARK_CLIENT_LABEL'),
    }).toEqual({ handler: 'nowhere', label: 'eager' })
    expect((await ssr.run(`return await entry.greet()`)).result).toBe(
      'MARK_HANDLER',
    )
    await expectCallsTheServer(client)
  })
})

describe('Vite: an environment built twice by one builder', () => {
  // `@vitejs/plugin-rsc` scans each environment besides its real build, with
  // the same plugins: the later build compiles server fns again.
  test('the second build compiles the server fns of its modules', async () => {
    let ssrBuilds = 0
    const { client, ssr } = await buildStart({
      bundler: 'vite',
      files: {
        'src/direct.ts': `import { createServerFn } from '@tanstack/react-start'
export const direct = createServerFn().handler(async () => 'MARK_DIRECT')
`,
        'src/base.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
        'src/fns.ts': `import { base } from './base'
export const greet = base.handler(async () => 'MARK_HANDLER')
`,
        'src/client-entry.ts': `export { direct } from './direct'
export { greet } from './fns'
`,
        'src/ssr-entry.ts': `export { direct } from './direct'
export { greet } from './fns'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      viteConfig: {
        plugins: [
          {
            name: 'build-ssr-again',
            buildApp: {
              order: 'post',
              handler: async (builder) => {
                await builder.build(builder.environments.ssr!)
              },
            },
            writeBundle() {
              if (this.environment.name === 'ssr') {
                ssrBuilds++
              }
            },
          },
        ],
      },
    })
    expect(ssrBuilds).toBe(2)
    expect(client.where('MARK_HANDLER')).toBe('nowhere')
    const urls = (
      await client.run(`return [entry.direct.url, entry.greet.url]`)
    ).result
    const { result } = await ssr.run(`${callByIdPrelude}const results = []
for (const url of ${JSON.stringify(urls)}) {
  results.push(await callById(serverFnId(url)))
}
return { byId: results, direct: await entry.greet() }`)
    expect(result).toEqual({
      byId: ['MARK_DIRECT', 'MARK_HANDLER'],
      direct: 'MARK_HANDLER',
    })
  })
})

describe('Rsbuild: a build restored from the persistent cache', () => {
  test('each server fn of the client runs by its id in the SSR build', async () => {
    const { client, ssr } = await buildStart({
      bundler: 'rsbuild',
      builds: 2,
      rsbuildConfig: { performance: { buildCache: true } },
      files: {
        'src/base.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { base } from './base'
export const greet = createServerFn().handler(async () => 'MARK_GREET')
export const fromBase = base.handler(async () => 'MARK_FROM_BASE')
`,
        'src/client-entry.ts': `export { greet, fromBase } from './fns'\n`,
        'src/ssr-entry.ts': `export { greet, fromBase } from './fns'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect(client.where(/MARK_GREET|MARK_FROM_BASE/)).toBe('nowhere')
    const urls = (
      await client.run(`return [entry.greet.url, entry.fromBase.url]`)
    ).result
    const { result } = await ssr.run(`${callByIdPrelude}const results = []
for (const url of ${JSON.stringify(urls)}) {
  results.push(await callById(serverFnId(url)))
}
return results`)
    expect(result).toEqual(['MARK_GREET', 'MARK_FROM_BASE'])
  })

  test('a module whose import became a server fn builder meanwhile is compiled again', async () => {
    const cold = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: { performance: { buildCache: true } },
      files: {
        'src/base.ts': `export const base = {
  handler: (fn: () => Promise<string>) => fn,
}
`,
        'src/fns.ts': `import { base } from './base'
export const fromBase = base.handler(async () => 'MARK_FROM_BASE')
`,
        'src/entry.ts': `export { fromBase } from './fns'\n`,
      },
      entry: 'src/entry.ts',
    })
    expect(cold.client.where('MARK_FROM_BASE')).not.toBe('nowhere')
    const warm = await cold.rebuild({
      'src/base.ts': `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`,
    })
    expect(warm.client.where('MARK_FROM_BASE')).toBe('nowhere')
  })
})

describe('Vite: a plugin that loads a module under every id', () => {
  // The loader owns the file's text (R11): the server fn's modules Start
  // derives from the file are compiled from what it loads, as the file's
  // own module is.
  test.for([
    { order: 'a normal', enforce: undefined },
    { order: "an `enforce: 'post'`", enforce: 'post' as const },
  ])(
    '$order loader: the server fn runs the loaded handler, directly and by its id',
    async ({ enforce }) => {
      const loaded = `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_LOADED')
`
      const { client, ssr } = await buildStart({
        bundler: 'vite',
        files: {
          'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'MARK_DISK')
`,
          'src/client-entry.ts': `export { greet } from './fns'\n`,
          'src/ssr-entry.ts': `export { greet } from './fns'
${callByIdExports}`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        viteConfig: {
          plugins: [
            {
              name: 'fns-loader',
              enforce,
              load(id: string) {
                return /src\/fns\.ts(\?|$)/.test(id) ? loaded : null
              },
            },
          ],
        },
      })
      const url = (await client.run(`return entry.greet.url`)).result
      const { result } = await ssr.run(`${callByIdPrelude}
return { byId: await callById(serverFnId(${JSON.stringify(url)})), direct: await entry.greet() }`)
      expect(result).toEqual({ byId: 'MARK_LOADED', direct: 'MARK_LOADED' })
    },
  )
})
