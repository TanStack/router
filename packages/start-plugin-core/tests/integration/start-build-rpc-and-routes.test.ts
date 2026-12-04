/**
 * A Start build on each bundler: a server fn is an RPC on the client and runs
 * by id on the server (SPEC J4.1, J4.4), and the route tree links a split route
 * (J1.4, J2.2, J2.6).
 */
import { describe, expect, test } from 'vitest'
import {
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { probeRoutePath } from '../request-probe'

describe.each(startBundlers)('%s', (bundler) => {
  test("a server fn is Start's RPC on the client: calling it fetches its URL, which carries its id; the SSR build runs the handler, directly and for a request of that id, and rejects an unknown id, an inherited object key included", async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(async () => 'hello')
`,
        'src/client-entry.ts': `export { greet } from './fns'\n`,
        'src/ssr-entry.ts': `export { greet } from './fns'
export { createSsrRpc } from '@tanstack/react-start/ssr-rpc'
${callByIdExports}`,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
    })
    const clientRpc = (
      await client.run(`${requestsOfPrelude}
return {
  url: entry.greet.url,
  requests: await requestsOf(entry.greet),
}`)
    ).result as {
      url: string
      requests: Array<{ url: string; method: string }>
    }
    expect(clientRpc).toEqual({
      url: expect.stringMatching(/^\/_serverFn\/./),
      requests: [{ url: clientRpc.url, method: 'GET' }],
    })
    const { result } = await ssr.run(`${callByIdPrelude}
const settle = async (run) => {
  try {
    return { value: await run() }
  } catch (error) {
    return { rejected: String(error?.message ?? error) }
  }
}
const id = serverFnId(${JSON.stringify(clientRpc.url)})
return {
  sameId: serverFnId(entry.greet) === id,
  called: await settle(() => entry.greet()),
  byId: await settle(() => callById(id)),
  unknown: await settle(() => callById('unknown-id')),
  inherited: await settle(() => callById('toString')),
  inheritedOnServer: await settle(() => entry.createSsrRpc('toString')()),
}`)
    expect(result).toEqual({
      sameId: true,
      called: { value: 'hello' },
      byId: { value: 'hello' },
      unknown: {
        rejected: expect.stringContaining(
          'Server function info not found for unknown-id',
        ),
      },
      inherited: {
        rejected: expect.stringContaining(
          'Server function info not found for toString',
        ),
      },
      inheritedOnServer: {
        rejected: expect.stringContaining(
          'Server function info not found for toString',
        ),
      },
    })
  })

  test('the route generator and code splitter run: the route tree links a route whose component loads on demand', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files: {
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => 'MARK_COMPONENT',
})
`,
        'src/entry.ts': `export { getRouter } from './router'
export { renderPath } from '../harness/render'
`,
      },
      entry: 'src/entry.ts',
    })
    expect(client.where('MARK_COMPONENT')).toBe('lazy')
    const { result } = await ssr.run(`const { routeTree } = entry.getRouter()
return {
  ids: Object.values(routeTree.children)
    .map((route) => route.options.id)
    .filter((id) => id !== ${JSON.stringify(probeRoutePath)}),
  rendered: await entry.renderPath(routeTree, '/'),
}`)
    expect(result).toEqual({
      ids: ['/'],
      rendered: expect.stringContaining('MARK_COMPONENT'),
    })
  })
})
