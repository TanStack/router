import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRouteMatch } from '../src'

test.each([false, true])(
  'parentMatchPromise exposes successful parent state during loading with isServer=%s',
  async (isServer) => {
    const seen: Array<unknown> = []
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => 'parent data',
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: async ({ parentMatchPromise }) => {
        seen.push(await parentMatchPromise)
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer,
    })

    await router.load()

    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      routeId: parentRoute.id,
      loaderData: 'parent data',
      status: 'success',
      invalid: false,
      preload: false,
      isFetching: false,
    })
  },
)

test('client preload=false parentMatchPromise exposes the skipped pending parent', async () => {
  const seen: Array<unknown> = []
  const parentLoader = vi.fn()
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    preload: false,
    loader: parentLoader,
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: async ({ parentMatchPromise }) => {
      seen.push(await parentMatchPromise)
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      parentRoute.addChildren([childRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: false,
  })

  await router.preloadRoute({ to: '/parent/child' })

  expect(parentLoader).not.toHaveBeenCalled()
  expect(seen).toHaveLength(1)
  expect(seen[0]).toMatchObject({
    routeId: parentRoute.id,
    status: 'pending',
    invalid: false,
    preload: false,
    isFetching: false,
  })
})

test('a loaderless server parent resolves before its child loader starts', async () => {
  const order: Array<string> = []
  const rootRoute = new BaseRootRoute({})
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/child',
    loader: ({ parentMatchPromise }) => {
      void parentMatchPromise.then(() => order.push('parent'))
      queueMicrotask(() => order.push('child tick'))
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
  })

  await router.load()

  expect(order).toEqual(['parent', 'child tick'])
})

test('server loader can read a loaderless parent snapshot after projection', async () => {
  let readParent!: () => Promise<AnyRouteMatch>
  const rootRoute = new BaseRootRoute({ loader: () => 'root data' })
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    headers: () => ({ 'x-parent': 'projected' }),
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: (ctx) => {
      readParent = () => ctx.parentMatchPromise
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    isServer: true,
  })

  await router.load()

  const promise = readParent()
  const parent = await promise
  expect(readParent()).toBe(promise)
  expect(parent).not.toBe(router.state.matches[1])
  expect(parent.routeId).toBe(parentRoute.id)
  expect(parent.status).toBe('success')
  expect(parent.headers).toBeUndefined()
  expect(router.state.matches[1]?.headers).toEqual({ 'x-parent': 'projected' })
})

test('server parentMatchPromise exposes the error selected by onError', async () => {
  const original = new Error('original')
  const selected = new Error('selected')
  let seen: unknown
  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => {
      throw original
    },
    onError: () => {
      throw selected
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: async ({ parentMatchPromise }) => {
      seen = await parentMatchPromise
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    isServer: true,
  })

  await router.load()

  expect(seen).toMatchObject({
    routeId: parentRoute.id,
    status: 'error',
    error: selected,
  })
})
