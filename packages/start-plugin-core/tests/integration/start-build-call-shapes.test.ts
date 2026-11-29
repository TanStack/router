/**
 * Server code in shapes the Start compiler may not recognise (SPEC J4.5, J4.6,
 * J4.12), in real Vite and Rsbuild builds: each shape works or the build fails
 * naming its file and line, never a silent leak. Shapes SPEC J4.5 lists as
 * recognised must work. When the shared build fails, each shape is built on its
 * own.
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { expectSourceError } from './source-errors'
import type { StartBuild, StartBundler } from '../build-harness'

interface Observed {
  where: string
  client: unknown
  ssr: unknown
}

interface Shape {
  name: string
  slug: string
  source: (db: string) => string
  /** `undefined`: an error naming the file is enough. */
  at: string | undefined
  files?: Record<string, string>
  client: string
  ssr: string
  expectWorks: (observed: Observed, result: string) => void
}

const dbModule = (
  marker: string,
  result: string,
) => `;(globalThis as Record<string, unknown>).${marker} = 'loaded'
export const db = {
  x: () => {
    ;(globalThis as Record<string, unknown>).${marker}_CALLED = true
    return '${result}'
  },
}
`

const clientServerFn = (fn: string) => `const fn = ${fn}
return { url: fn?.url ?? null, requests: await requestsOf(fn) }`

const ssrServerFn = (fn: string) => `return {
  called: await ${fn}(),
  byId: client && client.url ? await callById(serverFnId(client.url)) : null,
}`

function expectServerFnWorks(client: unknown, ssr: unknown, result: string) {
  const { url, requests } = client as {
    url: unknown
    requests: unknown
  }
  expect(url, 'client server fn url').toMatch(/^\/_serverFn\/./)
  expect(requests, 'requests of a client call').toEqual([
    { url, method: 'GET' },
  ])
  expect(ssr).toEqual({ called: result, byId: result })
}

const stringNamesStart = `export { createServerFn as 'create server fn', createServerOnlyFn as 'server only' } from '@tanstack/react-start'
`
const stringNamesSource = (
  db: string,
) => `import { 'create server fn' as createServerFn, 'server only' as createServerOnlyFn } from './stringNames-start'
import { db } from './${db}'
export const fn = createServerFn().handler(async () => db.x())
export const serverOnly = createServerOnlyFn(() => 'server-only')
`

const namespaceFactoryStart = `export { createServerOnlyFn as serverOnly, createClientOnlyFn as clientOnly } from '@tanstack/react-start'
`

const envOnlyCalls = `const run = (fn) => {
  try {
    return { value: fn() }
  } catch (error) {
    return { thrown: { name: error.name, message: error.message } }
  }
}
return { serverOnly: run(shape.impl), clientOnly: run(shape.clientImpl) }`

function expectEnvOnlyWorks(client: unknown, ssr: unknown, result: string) {
  type Calls = Record<
    'serverOnly' | 'clientOnly',
    { value?: unknown; thrown?: unknown }
  >
  const onClient = client as Calls
  const onServer = ssr as Calls
  expect(
    onClient.serverOnly.thrown,
    JSON.stringify(onClient.serverOnly),
  ).toBeDefined()
  expect(onClient.clientOnly).toEqual({ value: 'client-only-value' })
  expect(onServer.serverOnly).toEqual({ value: result })
  expect(
    onServer.clientOnly.thrown,
    JSON.stringify(onServer.clientOnly),
  ).toBeDefined()
}

const namespaceFactorySource =
  (slug: string, head = '') =>
  (db: string) => `${head}import * as factory from './${slug}-start'
import { db } from './${db}'
export const impl = factory.serverOnly(() => db.x())
export const clientImpl = factory.clientOnly(() => 'client-only-value')
`

const shapes: Array<Shape> = [
  {
    name: 'a server fn handler called through a computed member',
    slug: 'computedHandler',
    source: (db) => `import { createServerFn } from '@tanstack/react-start'
import { db } from './${db}'
export const fn = createServerFn()['handler'](async () => db.x())
`,
    at: `createServerFn()['handler']`,
    client: clientServerFn('shape.fn'),
    ssr: ssrServerFn('shape.fn'),
    expectWorks: ({ client, ssr }, result) =>
      expectServerFnWorks(client, ssr, result),
  },
  {
    name: 'a request middleware server implementation called through a computed member',
    slug: 'computedMiddleware',
    source: (db) => `import { createMiddleware } from '@tanstack/react-start'
import { db } from './${db}'
export const mw = createMiddleware()['server'](async ({ next }) => {
  db.x()
  return next()
})
`,
    at: `createMiddleware()['server']`,
    files: {
      'src/start.ts': `import { createStart } from '@tanstack/react-start'
import { mw } from './computedMiddleware'
export const startInstance = createStart(() => ({ requestMiddleware: [mw] }))
`,
    },
    client: `return typeof shape.mw`,
    ssr: `return { called: globalThis.MARK_COMPUTEDMIDDLEWARE_DB_CALLED ?? false }`,
    expectWorks: ({ client, ssr }) => {
      expect(client).toBe('object')
      expect(ssr).toEqual({ called: true })
    },
  },
  {
    name: 'an isomorphic server implementation called through a computed member',
    slug: 'computedIsomorphic',
    source: (db) => `import { createIsomorphicFn } from '@tanstack/react-start'
import { db } from './${db}'
export const fn = createIsomorphicFn()['server'](() => db.x()).client(() => 'client')
`,
    at: `createIsomorphicFn()['server']`,
    client: `return shape.fn()`,
    ssr: `return shape.fn()`,
    expectWorks: ({ client, ssr }, result) => {
      expect({ client, ssr }).toEqual({ client: 'client', ssr: result })
    },
  },
  {
    name: 'a createServerOnlyFn whose result is bound',
    slug: 'boundServerOnly',
    source: (db) => `import { createServerOnlyFn } from '@tanstack/react-start'
import { db } from './${db}'
export const read = createServerOnlyFn(() => db.x()).bind(null)
`,
    at: 'createServerOnlyFn(',
    client: `return { value: shape.read() }`,
    ssr: `return shape.read()`,
    expectWorks: ({ client, ssr }, result) => {
      expect(
        (client as { thrown?: unknown }).thrown,
        JSON.stringify(client),
      ).toBeDefined()
      expect(ssr).toBe(result)
    },
  },
  {
    // The types allow one argument; with a cast the client stub replaces the
    // whole list.
    name: 'a server fn handler called with a second argument',
    slug: 'secondArgument',
    source: (db) => `import { createServerFn } from '@tanstack/react-start'
import { db } from './${db}'
export const fn = (createServerFn() as any).handler(async () => 'first', async () => db.x())
`,
    at: 'createServerFn()',
    client: clientServerFn('shape.fn'),
    ssr: ssrServerFn('shape.fn'),
    expectWorks: ({ client, ssr }) => expectServerFnWorks(client, ssr, 'first'),
  },
  {
    name: 'a server fn declared in a top-level block',
    slug: 'topLevelBlock',
    source: (db) => `import { createServerFn } from '@tanstack/react-start'
import { db } from './${db}'
export const registry: Array<unknown> = []
{
  const inner = createServerFn().handler(async () => db.x())
  registry.push(inner)
}
`,
    at: 'createServerFn()',
    client: clientServerFn('shape.registry[0]'),
    ssr: ssrServerFn('shape.registry[0]'),
    expectWorks: ({ client, ssr }, result) =>
      expectServerFnWorks(client, ssr, result),
  },
  {
    name: 'a server fn whose handler is a createServerOnlyFn call',
    slug: 'serverOnlyHandler',
    source: (
      db,
    ) => `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { db } from './${db}'
export const fn = createServerFn().handler(createServerOnlyFn(async () => db.x()))
`,
    at: undefined,
    client: clientServerFn('shape.fn'),
    ssr: ssrServerFn('shape.fn'),
    expectWorks: ({ client, ssr }, result) =>
      expectServerFnWorks(client, ssr, result),
  },
  {
    name: 'a server fn whose handler is a createIsomorphicFn chain',
    slug: 'isomorphicHandler',
    source: (
      db,
    ) => `import { createServerFn, createIsomorphicFn } from '@tanstack/react-start'
import { db } from './${db}'
export const fn = createServerFn().handler(
  createIsomorphicFn()
    .server(async () => db.x())
    .client(() => 'client'),
)
`,
    at: undefined,
    client: clientServerFn('shape.fn'),
    ssr: ssrServerFn('shape.fn'),
    expectWorks: ({ client, ssr }, result) =>
      expectServerFnWorks(client, ssr, result),
  },
  {
    name: 'builders imported under string export names',
    slug: 'stringNames',
    source: stringNamesSource,
    at: 'createServerFn()',
    files: { 'src/stringNames-start.ts': stringNamesStart },
    client: `${clientServerFn('shape.fn').replace(
      /^return \{/m,
      `let serverOnly
try {
  serverOnly = { value: shape.serverOnly() }
} catch (error) {
  serverOnly = { thrown: { name: error.name, message: error.message } }
}
return { serverOnly,`,
    )}`,
    ssr: ssrServerFn('shape.fn').replace(
      /^return \{/,
      `return {
  serverOnly: shape.serverOnly(),`,
    ),
    expectWorks: ({ client, ssr }, result) => {
      const { serverOnly, ...fn } = client as {
        serverOnly: { thrown?: unknown }
      }
      expect(serverOnly.thrown, JSON.stringify(serverOnly)).toBeDefined()
      const { serverOnly: ssrServerOnly, ...ssrFn } = ssr as {
        serverOnly: unknown
      }
      expect(ssrServerOnly).toBe('server-only')
      expectServerFnWorks(fn, ssrFn, result)
    },
  },
  {
    name: 'renamed env-only factories read through a namespace import, next to a server fn',
    slug: 'namespaceFactoryNextToServerFn',
    source: namespaceFactorySource(
      'namespaceFactoryNextToServerFn',
      `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'fn')
`,
    ),
    at: 'factory.serverOnly(',
    files: {
      'src/namespaceFactoryNextToServerFn-start.ts': namespaceFactoryStart,
    },
    client: envOnlyCalls,
    ssr: envOnlyCalls,
    expectWorks: ({ client, ssr }, result) =>
      expectEnvOnlyWorks(client, ssr, result),
  },
  {
    name: 'renamed env-only factories read through a namespace import',
    slug: 'namespaceFactory',
    source: namespaceFactorySource('namespaceFactory'),
    at: 'factory.serverOnly(',
    files: { 'src/namespaceFactory-start.ts': namespaceFactoryStart },
    client: envOnlyCalls,
    ssr: envOnlyCalls,
    expectWorks: ({ client, ssr }, result) =>
      expectEnvOnlyWorks(client, ssr, result),
  },
]

const marker = (shape: Shape) => `MARK_${shape.slug.toUpperCase()}_DB`
const result = (shape: Shape) => `MARK_${shape.slug.toUpperCase()}_RESULT`

const recognisedForms = [
  'stringNames',
  'namespaceFactoryNextToServerFn',
  'namespaceFactory',
]

const envFnHandlers = ['serverOnlyHandler', 'isomorphicHandler']

function appFiles(list: Array<Shape>) {
  const files: Record<string, string> = {}
  for (const shape of list) {
    files[`src/${shape.slug}.ts`] = shape.source(`${shape.slug}-db`)
    files[`src/${shape.slug}-db.ts`] = dbModule(marker(shape), result(shape))
    Object.assign(files, shape.files)
  }
  files['src/entry.ts'] = list
    .map((shape) => `export * as ${shape.slug} from './${shape.slug}'\n`)
    .join('')
  files['src/ssr-entry.ts'] = `export * from './entry'\n${callByIdExports}`
  return files
}

const script = (list: Array<Shape>, part: 'client' | 'ssr') =>
  `const results = {}
${list
  .map(
    (shape) => `results[${JSON.stringify(shape.slug)}] = await (async () => {
  const shape = entry.${shape.slug}
  const client = clientResults[${JSON.stringify(shape.slug)}]
  try {
    ${shape[part]}
  } catch (error) {
    return { thrown: { name: error?.name, message: String(error?.message ?? error) } }
  }
})()`,
  )
  .join('\n')}
return results`

async function observe(
  bundler: StartBundler,
  list: Array<Shape>,
): Promise<Record<string, Observed>> {
  const build: StartBuild = await buildStart({
    bundler,
    files: appFiles(list),
    entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
  })
  const client = (
    await build.client.run(
      `${requestsOfPrelude}const clientResults = {}\n${script(list, 'client')}`,
    )
  ).result as Record<string, unknown>
  const ssr = (
    await build.ssr.run(
      `${callByIdPrelude}const clientResults = ${JSON.stringify(client)}\n${script(list, 'ssr')}`,
    )
  ).result as Record<string, unknown>
  return Object.fromEntries(
    list.map((shape) => [
      shape.slug,
      {
        where: build.client.where(marker(shape)),
        client: client[shape.slug],
        ssr: ssr[shape.slug],
      },
    ]),
  )
}

describe.each(startBundlers)('%s build', (bundler) => {
  let shared: Promise<Record<string, Observed> | undefined> | undefined

  async function outcomeOf(
    shape: Shape,
  ): Promise<{ observed: Observed } | { error: unknown }> {
    shared ??= observe(
      bundler,
      shapes.filter((other) => !envFnHandlers.includes(other.slug)),
    ).catch(() => undefined)
    const together = envFnHandlers.includes(shape.slug)
      ? undefined
      : await shared
    if (together) {
      return { observed: together[shape.slug]! }
    }
    return observe(bundler, [shape]).then(
      (alone) => ({ observed: alone[shape.slug]! }),
      (error: unknown) => ({ error }),
    )
  }

  function expectWorks(shape: Shape, observed: Observed) {
    expect(observed.where, 'the server-only module in the client bundle').toBe(
      'nowhere',
    )
    shape.expectWorks(observed, result(shape))
  }

  async function expectWorksOrRejected(shape: Shape) {
    const outcome = await outcomeOf(shape)
    if ('error' in outcome) {
      expectSourceError(outcome.error, {
        sites: [
          {
            file: `src/${shape.slug}.ts`,
            source: shape.source(`${shape.slug}-db`),
            at: shape.at,
          },
        ],
      })
      return
    }
    expectWorks(shape, outcome.observed)
  }

  test.each(
    shapes.filter(
      (shape) =>
        !recognisedForms.includes(shape.slug) &&
        !envFnHandlers.includes(shape.slug),
    ),
  )(
    '$name: the client bundle holds no server code and the shape works, or the build fails at the call',
    async (shape) => {
      await expectWorksOrRejected(shape)
    },
  )

  test.each(shapes.filter((shape) => recognisedForms.includes(shape.slug)))(
    '$name are recognised: the client bundle holds no server code and the shape works',
    async (shape) => {
      const outcome = await outcomeOf(shape)
      if ('error' in outcome) {
        throw outcome.error
      }
      expectWorks(shape, outcome.observed)
    },
  )

  test.each(shapes.filter((shape) => envFnHandlers.includes(shape.slug)))(
    '$name: the server fn works, or the build fails naming the file',
    async (shape) => {
      await expectWorksOrRejected(shape)
    },
  )
})
