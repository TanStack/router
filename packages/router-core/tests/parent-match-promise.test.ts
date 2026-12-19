import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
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

test('a child sees a loaderless parent as ready while its layout is loading', async () => {
  const layout = createControlledPromise<void>()
  const root = new BaseRootRoute({}).lazy(async () => ({
    options: {
      id: '__root__',
      component: Object.assign(() => null, { preload: () => layout }),
    },
  }))
  const head = vi.fn(() => ({}))
  const child = new BaseRoute({
    getParentRoute: () => root,
    path: '/',
    loader: async ({ parentMatchPromise }) => {
      const { status } = await parentMatchPromise
      layout.resolve()
      return status
    },
    head,
  })
  const router = createTestRouter({ routeTree: root.addChildren([child]) })
  await router.load()
  expect(router.state.matches[1]?.loaderData).toBe('success')
  expect(head).toHaveBeenCalledOnce()
})

test('a parent refresh redirect is not presented as a stale success to its child', async () => {
  const root = new BaseRootRoute({})
  let calls = 0
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: 'parent',
    shouldReload: true,
    loader: () => (++calls === 1 ? 'old' : redirect({ to: '/login' })),
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    loader: async ({ parentMatchPromise }) => {
      const match = await parentMatchPromise
      if (match.status === 'success' && match.loaderData === 'old') {
        throw redirect({ to: '/wrong' })
      }
    },
  })
  const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
  const wrong = new BaseRoute({ getParentRoute: () => root, path: 'wrong' })
  const router = createTestRouter({
    routeTree: root.addChildren([parent.addChildren([child]), login, wrong]),
    history: createMemoryHistory({ initialEntries: ['/parent'] }),
  })
  await router.load()
  await router.navigate({ to: '/parent/child' })
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'))
})

test('a lazy layout reveals its child assets before committing', async () => {
  const options = createControlledPromise<void>()
  const layout = createControlledPromise<void>()
  const preload = vi.fn(() => layout)
  const root = new BaseRootRoute({}).lazy(async () => {
    await options
    return {
      options: {
        id: '__root__',
        component: Object.assign(() => null, { preload }),
      },
    }
  })
  const head = vi.fn(() => ({}))
  const child = new BaseRoute({ getParentRoute: () => root, path: '/', head })
  const router = createTestRouter({ routeTree: root.addChildren([child]) })
  const load = router.load()
  await new Promise((resolve) => setTimeout(resolve, 0))
  options.resolve()
  await vi.waitFor(() => expect(preload).toHaveBeenCalledOnce())
  layout.resolve()
  await load
  expect(head).toHaveBeenCalledOnce()
})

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
