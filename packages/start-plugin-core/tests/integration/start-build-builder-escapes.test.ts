/**
 * On each bundler, a Start builder used only in code the client erases, or
 * whose options are read by name, builds with no server code in the client
 * (SPEC J4.5, J4.12, G5).
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import {
  pageEntries,
  rootDocument,
  routerFile,
  startPageEntries,
} from './start-compose-app'

describe.each(startBundlers)('%s build', (bundler) => {
  test('builders used only in code the client erases build, and no server code reaches the client', async () => {
    const head = `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { wrap } from '../wrap'
`
    const build = await buildStart({
      bundler,
      files: {
        ...startPageEntries,
        ...pageEntries,
        'src/router.ts': routerFile,
        'src/wrap.ts': `export function wrap(builder: any) {
  return Object.assign(builder, {})
}
`,
        'src/routes/__root.tsx': rootDocument(['/']),
        'src/routes/index.tsx': `${head}const registry = { builder: createServerFn() }
export const getMark = createServerFn().handler(async () =>
  wrap(createServerFn()) && registry.builder ? 'MARK_HANDLER' : '',
)
export const readMark = createServerOnlyFn(() =>
  wrap(createServerFn()) ? 'MARK_SERVER_ONLY' : '',
)
export const Route = createFileRoute('/')({
  server: {
    handlers: {
      POST: () => new Response(wrap(createServerFn()) && 'MARK_ROUTE_HANDLER'),
    },
  },
  component: () => <p>MARK_HOME</p>,
})
`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect({
      handler: build.client.where('MARK_HANDLER'),
      serverOnly: build.client.where('MARK_SERVER_ONLY'),
      routeHandler: build.client.where('MARK_ROUTE_HANDLER'),
      page: build.client.where('MARK_HOME') === 'nowhere',
    }).toEqual({
      handler: 'nowhere',
      serverOnly: 'nowhere',
      routeHandler: 'nowhere',
      page: false,
    })
  })

  // (what the implementation returns is no builder: only it reaches the
  // stub's callers)
  test('a builder a server-only implementation keeps to itself builds, and the implementation stays on the server', async () => {
    const build = await buildStart({
      bundler,
      files: {
        'src/entry.ts': `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
export const count = createServerOnlyFn(() => {
  const builders = [createServerFn()]
  return builders.length + 'MARK_SERVER_ONLY'.length
})
`,
        'src/ssr-entry.ts': `export * from './entry'\n${callByIdExports}`,
      },
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect({
      client: build.client.where('MARK_SERVER_ONLY'),
      ssr: (await build.ssr.run('return entry.count()')).result,
    }).toEqual({ client: 'nowhere', ssr: 17 })
  })

  test("a builder's options read by name build, and no server code reaches the client", async () => {
    const build = await buildStart({
      bundler,
      files: {
        'src/db.ts': `export const db = { x: (mark: string) => 'MARK_DB:' + mark }\n`,
        'src/entry.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { db } from './db'
const auth = createMiddleware({ type: 'function' })
export const authType = auth.options.type
const base = createServerFn({ method: 'POST' })
export const method = base.options.method
export const fn = base.handler(async () => db.x('MARK_SERVER_SECRET'))
`,
        'src/ssr-entry.ts': `export * from './entry'\n${callByIdExports}`,
      },
      entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    expect({
      secret: build.client.where('MARK_SERVER_SECRET'),
      db: build.client.where('MARK_DB'),
      serverHoldsIt: build.ssr.where('MARK_SERVER_SECRET') !== 'nowhere',
    }).toEqual({ secret: 'nowhere', db: 'nowhere', serverHoldsIt: true })
    const { result: read } = await build.client.run(
      `return [entry.method, entry.authType]`,
    )
    expect(read).toEqual(['POST', 'function'])
    const url = (await build.client.run(`return entry.fn.url`)).result
    const { result } = await build.ssr.run(
      `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}), null, 'POST')`,
    )
    expect(result).toBe('MARK_DB:MARK_SERVER_SECRET')
  })
})
