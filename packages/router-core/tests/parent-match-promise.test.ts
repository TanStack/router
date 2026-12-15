import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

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
      const parent = parentMatchPromise.then((match) => {
        order.push(`${match.routeId}:${match.status}`)
      })
      queueMicrotask(() => order.push('child tick'))
      return parent
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([childRoute]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
  })

  await router.load()

  expect(order).toEqual([`${rootRoute.id}:success`, 'child tick'])
})

test('SSR publishes loaderless matches between child loader entry and its first continuation', async () => {
  let matches!: Array<import('../src').AnyRouteMatch>
  const statuses: Array<Array<string>> = []
  const rootRoute = new BaseRootRoute({
    beforeLoad: (ctx) => {
      matches = ctx.matches
    },
  })
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    beforeLoad: () => ({}),
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: async ({ parentMatchPromise }) => {
      statuses.push(matches.map((match) => match.status))
      await parentMatchPromise
      statuses.push(matches.map((match) => match.status))
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    isServer: true,
  })

  await router.load()

  expect(statuses).toEqual([
    ['pending', 'pending', 'pending'],
    ['success', 'success', 'pending'],
  ])
})

test('server loader can first read parentMatchPromise after an await', async () => {
  const rootRoute = new BaseRootRoute({ loader: () => 'root data' })
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => 'parent data',
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: async (ctx) => {
      await Promise.resolve()
      const promise = ctx.parentMatchPromise
      const parent = await promise
      return {
        samePromise: ctx.parentMatchPromise === promise,
        parentData: parent.loaderData,
      }
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    isServer: true,
  })

  await router.load()

  expect(router.state.matches.at(-1)?.loaderData).toEqual({
    samePromise: true,
    parentData: 'parent data',
  })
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
