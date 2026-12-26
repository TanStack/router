// @vitest-environment node

import { setImmediate as nextTurn } from 'node:timers/promises'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterAll, expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
  notFound,
  redirect,
} from '@tanstack/router-core'
import { createStartHandler } from '../src/createStartHandler'
import type { AnyRouter } from '@tanstack/router-core'

const mocks = vi.hoisted(() => {
  vi.stubEnv('TSS_SERVER_FN_BASE', '/_serverFn/')
  return {
    createRouter: undefined as undefined | (() => AnyRouter),
    serverFn: undefined as undefined | (() => unknown),
  }
})

vi.mock('#tanstack-start-entry', () => ({ startInstance: undefined }))
vi.mock('#tanstack-router-entry', () => ({
  getRouter: () => mocks.createRouter!(),
}))
vi.mock('#tanstack-start-server-fn-resolver', () => ({
  getServerFnById: () => mocks.serverFn,
}))

afterAll(() => {
  vi.unstubAllEnvs()
})

// Skipped by default, like the other tests that depend on garbage collections.
const testMemory = test.runIf(process.env.RUN_SSR_GC_TESTS === '1')

setFlagsFromString('--expose-gc')
const gc: (options: { type: 'minor' | 'major' }) => void = runInNewContext('gc')

const rootRoute = new BaseRootRoute({})
const createPage = (path: string, loader: () => unknown) =>
  new BaseRoute({ getParentRoute: () => rootRoute, path, loader })
const routeTree = rootRoute.addChildren([
  createPage('/page', () => ({ title: 'Page' })),
  createPage('/redirect', () => {
    throw redirect({ to: '/page' })
  }),
  createPage('/missing', () => {
    throw notFound()
  }),
  createPage('/error', () => {
    throw new Error('loader failed')
  }),
])

const handler = createStartHandler(({ router, responseHeaders }) =>
  Response.json(router.ssr!.manifest, { headers: responseHeaders }),
)

/** Requests a page and returns its router. */
async function requestDocument(path: string) {
  let routerRef!: WeakRef<object>
  mocks.createRouter = () => {
    const router = new RouterCore({ routeTree, isServer: true }, () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }))
    routerRef = new WeakRef(router)
    return router
  }
  const response = await handler(
    new Request(`http://localhost${path}`, {
      headers: { accept: 'text/html' },
    }),
  )
  await response.text()
  return routerRef
}

/** Calls a server function and returns its result. */
async function callServerFn() {
  let resultRef!: WeakRef<object>
  mocks.serverFn = () => {
    const result = { list: ['a', 'b'] }
    resultRef = new WeakRef(result)
    return { result, context: {} }
  }
  const response = await handler(
    new Request('http://localhost/_serverFn/test', {
      headers: {
        'x-tsr-serverFn': 'true',
        'sec-fetch-site': 'same-origin',
      },
    }),
  )
  expect(await response.text()).toContain('a')
  return resultRef
}

/** A server reclaims most memory with frequent, cheap collections like these. */
async function collectYoungObjects() {
  for (let i = 0; i < 3; i++) {
    gc({ type: 'minor' })
    await nextTurn()
  }
}

/** How many of ten requests stay in memory until a slow, full collection. */
async function countSurvivors(request: () => Promise<WeakRef<object>>) {
  // V8 keeps the first instances of every class.
  for (let i = 0; i < 20; i++) {
    await request()
  }
  // Now, so that no full collection starts by itself.
  gc({ type: 'major' })

  const finished: Array<WeakRef<object>> = []
  for (let i = 0; i < 10; i++) {
    finished.push(await request())
    // The next request of a server starts in another turn of the event loop.
    await nextTurn()
  }
  await collectYoungObjects()
  return finished.filter((ref) => ref.deref()).length
}

testMemory.each(['/page', '/redirect', '/missing', '/error', '/unknown-url'])(
  'a finished request to %s is freed without a full garbage collection',
  async (path) => {
    expect(await countSurvivors(() => requestDocument(path))).toBeLessThan(4)
  },
)

testMemory(
  'a finished server function call is freed without a full garbage collection',
  async () => {
    expect(await countSurvivors(callServerFn)).toBeLessThan(4)
  },
)

testMemory('these collections do not free everything', async () => {
  let old: { value?: object } | undefined = {}
  await collectYoungObjects()
  old.value = {}
  const ref = new WeakRef(old.value)
  old = undefined

  await collectYoungObjects()

  expect(ref.deref()).toBeDefined()
})
