import {
  afterEach,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('HMR route refresh', () => {
  test('reloads retained routes with onStay lifecycle semantics', async () => {
    let generation = 1
    const loader = vi.fn(() => generation)
    const onEnter = vi.fn()
    const onLeave = vi.fn()
    const order: Array<string> = []
    const onStay = vi.fn(() => order.push('onStay'))
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader,
      onEnter,
      onLeave,
      onStay,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    const unsubLoad = router.subscribe('onLoad', () => order.push('onLoad'))
    const unsubMount = router.subscribe('onBeforeRouteMount', () =>
      order.push('onBeforeRouteMount'),
    )
    generation = 2
    await router._refreshRoute!()

    expect(loader).toHaveBeenCalledTimes(2)
    expect(router.state.matches.at(-1)?.loaderData).toBe(2)
    expect(onEnter).toHaveBeenCalledTimes(1)
    expect(onLeave).not.toHaveBeenCalled()
    expect(onStay).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['onStay', 'onLoad', 'onBeforeRouteMount'])
    unsubLoad()
    unsubMount()
  })

  test('a page stays on screen while its loader runs again', async () => {
    const reloaded = createControlledPromise<string>()
    const loader = vi.fn<() => unknown>().mockReturnValueOnce('old')
    loader.mockReturnValue(reloaded)
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader,
    })
    // Adapters declare the router default; core only reads it.
    const options = {
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      defaultPendingComponent: () => null,
      defaultPendingMs: 0,
    }
    const router = createTestRouter(options)
    await router.load()

    const refresh = router._refreshRoute!()
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
    await new Promise<void>((resolve) => setTimeout(resolve, 20))
    expect(router.state.matches.at(-1)).toMatchObject({
      status: 'success',
      loaderData: 'old',
    })

    reloaded.resolve('new')
    await refresh
    expect(router.state.matches.at(-1)!.loaderData).toBe('new')
  })

  test.each(['arrives', 'fails'])(
    'a route file that a hot update replaced is ignored when it %s',
    async (end) => {
      const oldFile = createControlledPromise<any>()
      const importOld = vi.fn(() => oldFile)
      const importNew = vi.fn(
        async (): Promise<any> => ({
          options: { component: newPage },
        }),
      )
      const oldPage = () => null
      const newPage = () => null
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
      }).lazy(importOld)
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory(),
      })
      await router.load()
      const navigation = router.navigate({ to: '/page' })
      await vi.waitFor(() => expect(importOld).toHaveBeenCalledOnce())

      // What the code of the router plugin does when a route file is saved.
      router._replaceRouteChunk!(pageRoute, importNew)
      const refresh = router._refreshRoute!()
      await vi.waitFor(() => expect(pageRoute.options.component).toBe(newPage))
      if (end === 'arrives') {
        oldFile.resolve({ options: { component: oldPage } })
      } else {
        oldFile.reject(new Error('The old file is gone'))
      }
      await Promise.all([navigation, refresh])
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: '/page',
        status: 'success',
      })

      await router.navigate({ to: '/' })
      await router.navigate({ to: '/page' })
      expect(pageRoute.options.component).toBe(newPage)
      expect(importNew).toHaveBeenCalledOnce()
    },
  )

  test('a refresh runs the new route context and loads cached pages again', async () => {
    const root = new BaseRootRoute({
      context: (): { version: string } => ({ version: 'old' }),
    })
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      staleTime: Infinity,
      loader: ({ context }) => context.version,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })
    await router.load()
    await router.navigate({ to: '/' })

    root.options.context = () => ({ version: 'new' })
    await router._refreshRoute!()
    expect(router.state.matches[0]?.context).toEqual({ version: 'new' })

    await router.navigate({ to: '/page' })
    expect(router.state.matches.at(-1)?.loaderData).toBe('new')
  })

  test('a link can be preloaded after a refresh', async () => {
    const otherLoader = vi.fn(() => 'other data')
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
    })
    const otherRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      loader: otherLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute, otherRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    await router._refreshRoute!()
    await router.preloadRoute({ to: '/other' })

    expect(otherLoader).toHaveBeenCalledOnce()
  })

  test('a load that a hook of a refresh starts runs the new code', async () => {
    let generation = 1
    const loader = vi.fn(() => generation)
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    generation = 2
    let reenter = true
    let reentrantLoad: Promise<void> | undefined
    const unsubscribe = router.subscribe('onBeforeNavigate', () => {
      if (reenter) {
        reenter = false
        reentrantLoad = router.load({ sync: true })
      }
    })
    onTestFinished(unsubscribe)

    await router._refreshRoute!()
    await reentrantLoad

    expect(loader).toHaveBeenCalledTimes(2)
    expect(router.state.matches.at(-1)?.loaderData).toBe(2)
  })

  test('a load that supersedes a refresh shows the data of the new code', async () => {
    let generation = 1
    let reenter = false
    let reentrantLoad: Promise<void> | undefined
    let router!: ReturnType<typeof createTestRouter>
    const loader = vi.fn(() => {
      if (reenter) {
        reenter = false
        reentrantLoad = router.load({ sync: true })
      }
      return generation
    })
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      loader,
    })
    router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    generation = 2
    reenter = true
    await router._refreshRoute!()
    await reentrantLoad

    // The second load joins the loader of the refresh.
    expect(loader).toHaveBeenCalledTimes(2)
    expect(router.state.matches.at(-1)?.loaderData).toBe(2)
  })

  test('the target of a redirect in a refresh runs the new code', async () => {
    let generation = 1
    let shouldRedirect = false
    const rootLoader = vi.fn(() => generation)
    const rootRoute = new BaseRootRoute({
      staleTime: Infinity,
      loader: rootLoader,
    })
    const sourceRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/source',
      beforeLoad: () => {
        if (shouldRedirect) {
          throw redirect({ to: '/target' })
        }
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([sourceRoute, targetRoute]),
      history: createMemoryHistory({ initialEntries: ['/source'] }),
    })

    await router.load()
    generation = 2
    shouldRedirect = true
    await router._refreshRoute!()

    expect(router.state.location.pathname).toBe('/target')
    expect(rootLoader).toHaveBeenCalledTimes(2)
    expect(router.state.matches[0]?.loaderData).toBe(2)
  })

  test('publishes refresh route errors without restoring the previous generation', async () => {
    let generation = 1
    const boom = new Error('refreshed loader failed')
    const onError = vi.fn()
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => {
        if (generation === 2) {
          throw boom
        }
        return generation
      },
      onError,
      errorComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    generation = 2
    await router._refreshRoute!()

    expect(onError).toHaveBeenCalledWith(boom)
    expect(router.state.status).toBe('idle')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'error',
      error: boom,
    })
  })

  test('rapid refreshes release obsolete generations and converge on the successor', async () => {
    let generation = 1
    const signals: Array<AbortSignal> = []
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return generation
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    const firstAck = createControlledPromise<boolean>()
    const firstPublished = createControlledPromise<void>()
    let transitions = 0
    router.startTransition = (fn) => {
      transitions++
      if (transitions === 1) {
        fn()
        firstPublished.resolve()
        return firstAck
      }
      firstAck.resolve(false)
      fn()
      return Promise.resolve(true)
    }

    generation = 2
    const firstSettled = vi.fn()
    const firstRefresh = router._refreshRoute!().then(firstSettled)
    await firstPublished

    expect(firstSettled).not.toHaveBeenCalled()
    expect(signals[0]?.aborted).toBe(true)
    expect(signals[1]?.aborted).toBe(false)
    expect(router.state.matches.at(-1)?.loaderData).toBe(2)

    generation = 3
    const secondRefresh = router._refreshRoute!()
    await Promise.all([firstRefresh, secondRefresh])

    expect(firstSettled).toHaveBeenCalledOnce()
    expect(signals[1]?.aborted).toBe(true)
    expect(signals[2]?.aborted).toBe(false)
    expect(router.state.matches.at(-1)?.loaderData).toBe(3)
    expect(router.state.status).toBe('idle')
    expect(router._cache.size).toBe(0)
  })

  test('a published refresh waits for the navigation that supersedes it', async () => {
    let generation = 1
    const destinationGate = createControlledPromise<void>()
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => generation,
    })
    const destinationRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/destination',
      loader: () => destinationGate,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute, destinationRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    const refreshAck = createControlledPromise<boolean>()
    const refreshPublished = createControlledPromise<void>()
    let transitionCount = 0
    router.startTransition = (fn) => {
      transitionCount++
      if (transitionCount === 1) {
        fn()
        refreshPublished.resolve()
        return refreshAck
      }
      refreshAck.resolve(false)
      fn()
      return Promise.resolve(true)
    }

    generation = 2
    const refreshSettled = vi.fn()
    const refresh = router._refreshRoute!().then(refreshSettled)
    await refreshPublished

    const navigationSettled = vi.fn()
    const navigation = router
      .navigate({ to: '/destination' })
      .then(navigationSettled)
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/destination'),
    )
    expect(refreshSettled).not.toHaveBeenCalled()
    expect(navigationSettled).not.toHaveBeenCalled()

    destinationGate.resolve()
    await Promise.all([refresh, navigation])
    expect(refreshSettled).toHaveBeenCalledOnce()
    expect(navigationSettled).toHaveBeenCalledOnce()
    expect(router.state.matches.at(-1)?.routeId).toBe(destinationRoute.id)
  })

  test('a refresh takes over a navigation that still loads', async () => {
    const destinationGate = createControlledPromise<void>()
    const destinationLoader = vi.fn(() => destinationGate)
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
    })
    const destinationRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/destination',
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => null,
      loader: destinationLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute, destinationRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    const navigation = router.navigate({ to: '/destination' })
    await vi.waitFor(() => {
      expect(router.state.status).toBe('pending')
      expect(router.state.matches.at(-1)?.routeId).toBe(destinationRoute.id)
    })
    const refreshSettled = vi.fn()
    const refresh = router._refreshRoute!().then(refreshSettled)
    await Promise.resolve()
    expect(refreshSettled).not.toHaveBeenCalled()

    destinationGate.resolve()
    await Promise.all([navigation, refresh])

    expect(router.state.status).toBe('idle')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: destinationRoute.id,
      status: 'success',
    })
    expect(destinationLoader).toHaveBeenCalledTimes(2)
    expect(refreshSettled).toHaveBeenCalledOnce()
  })

  test('a preload that a hook of a refresh starts runs the new code', async () => {
    let generation = 1
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => generation,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    generation = 2
    const unsubscribe = router.subscribe('onBeforeLoad', () => {
      void router.preloadRoute({ to: '/page' })
    })
    onTestFinished(unsubscribe)

    await router._refreshRoute!()

    expect(router.state.matches.at(-1)?.loaderData).toBe(2)
  })
})
