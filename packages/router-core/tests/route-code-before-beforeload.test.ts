import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, lazyFn, redirect } from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'

/**
 * Split-off route code does not depend on `beforeLoad` context. Requesting it
 * only after every `beforeLoad` in the branch settled added each async guard's
 * latency to the download of the route's code.
 */
describe('split-off route code loads while beforeLoad runs', () => {
  function setup(objectLoader = false) {
    let releaseGuard!: () => void
    const guard = new Promise<void>((resolve) => {
      releaseGuard = resolve
    })
    const loader = vi.fn(() => 'data')
    const importLoader = vi.fn(() => Promise.resolve({ loader }))
    const preloadComponent = vi.fn(() => Promise.resolve())
    const preloadPendingComponent = vi.fn(() => Promise.resolve())
    const preloadLazyComponent = vi.fn(() => Promise.resolve())
    const importLazyRoute = vi.fn(() =>
      Promise.resolve({
        options: {
          component: Object.assign(() => null, {
            preload: preloadLazyComponent,
          }),
        },
      } as any),
    )

    const rootRoute = new BaseRootRoute({})
    const guardRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      id: '_guard',
      beforeLoad: () => guard,
    })
    const splitRoute = new BaseRoute({
      getParentRoute: () => guardRoute,
      path: '/split',
      component: Object.assign(() => null, { preload: preloadComponent }),
      pendingComponent: Object.assign(() => null, {
        preload: preloadPendingComponent,
      }),
      loader: objectLoader
        ? { handler: lazyFn(importLoader, 'loader') }
        : lazyFn(importLoader, 'loader'),
    })
    const lazyRoute = new BaseRoute({
      getParentRoute: () => guardRoute,
      path: '/lazy',
    }).lazy(importLazyRoute)
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        guardRoute.addChildren([splitRoute, lazyRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    return {
      router,
      splitRoute,
      releaseGuard,
      loader,
      importLoader,
      preloadComponent,
      preloadPendingComponent,
      preloadLazyComponent,
      importLazyRoute,
    }
  }

  test.each([false, true])(
    'a navigation requests split components and the split loader before beforeLoad settles (object loader: %s)',
    async (objectLoader) => {
      const {
        router,
        splitRoute,
        releaseGuard,
        loader,
        importLoader,
        preloadComponent,
        preloadPendingComponent,
      } = setup(objectLoader)
      await router.load()

      const navigation = router.navigate({ to: '/split' })
      await new Promise((resolve) => setTimeout(resolve))

      expect(preloadComponent).toHaveBeenCalledTimes(1)
      expect(preloadPendingComponent).toHaveBeenCalledTimes(1)
      expect(importLoader).toHaveBeenCalledTimes(1)
      expect(loader).not.toHaveBeenCalled()

      releaseGuard()
      await navigation

      expect(router.state.location.pathname).toBe('/split')
      expect(
        router.state.matches.find((match) => match.routeId === splitRoute.id)
          ?.loaderData,
      ).toBe('data')
      expect(preloadComponent).toHaveBeenCalledTimes(1)
      expect(importLoader).toHaveBeenCalledTimes(1)
    },
  )

  test('a preload requests a .lazy() route chunk and its component before beforeLoad settles', async () => {
    const { router, releaseGuard, importLazyRoute, preloadLazyComponent } =
      setup()
    await router.load()

    const preload = router.preloadRoute({ to: '/lazy' })
    await new Promise((resolve) => setTimeout(resolve))

    expect(importLazyRoute).toHaveBeenCalledTimes(1)
    expect(preloadLazyComponent).toHaveBeenCalled()

    releaseGuard()
    await preload

    expect(importLazyRoute).toHaveBeenCalledTimes(1)
  })

  test('a route chunk that fails while beforeLoad runs fails the navigation without another request', async () => {
    const { router, splitRoute, releaseGuard, preloadComponent } = setup()
    const chunkError = new Error('Failed to fetch dynamically imported module')
    preloadComponent.mockRejectedValueOnce(chunkError)
    await router.load()

    const navigation = router.navigate({ to: '/split' })
    await new Promise((resolve) => setTimeout(resolve))
    expect(preloadComponent).toHaveBeenCalledTimes(1)
    releaseGuard()
    await navigation

    expect(
      router.state.matches.find((match) => match.routeId === splitRoute.id),
    ).toMatchObject({ status: 'error', error: chunkError })
    expect(preloadComponent).toHaveBeenCalledTimes(1)
  })

  test('a split loader whose import failed while beforeLoad ran imports again when it runs', async () => {
    const { router, splitRoute, releaseGuard, importLoader } = setup()
    importLoader.mockRejectedValueOnce(
      new Error('Failed to fetch dynamically imported module'),
    )
    await router.load()

    const navigation = router.navigate({ to: '/split' })
    await new Promise((resolve) => setTimeout(resolve))
    expect(importLoader).toHaveBeenCalledTimes(1)
    releaseGuard()
    await navigation

    expect(
      router.state.matches.find((match) => match.routeId === splitRoute.id),
    ).toMatchObject({ status: 'success', loaderData: 'data' })
    expect(importLoader).toHaveBeenCalledTimes(2)
  })

  test('a navigation does not import the split loader of a hydrated match that keeps its data', async () => {
    const createRouteTree = (rootLoader: () => unknown) => {
      const rootRoute = new BaseRootRoute({ loader: rootLoader })
      return rootRoute.addChildren([
        new BaseRoute({ getParentRoute: () => rootRoute, path: '/' }),
        new BaseRoute({ getParentRoute: () => rootRoute, path: '/other' }),
      ])
    }
    const bootstrap = await dehydrateToBootstrap(
      createTestRouter({
        routeTree: createRouteTree(() => 'server data'),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        isServer: true,
      }),
      { routes: {} },
    )
    const importRootLoader = vi.fn(() =>
      Promise.resolve({ loader: () => 'client data' }),
    )
    const router = createTestRouter({
      routeTree: createRouteTree(lazyFn(importRootLoader, 'loader')),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: false,
    })
    vi.stubGlobal('window', { $_TSR: bootstrap })
    try {
      await hydrate(router)
      await router.navigate({ to: '/other' })
    } finally {
      vi.unstubAllGlobals()
    }

    expect(router.state.location.pathname).toBe('/other')
    expect(router.state.matches[0]?.loaderData).toBe('server data')
    expect(importRootLoader).not.toHaveBeenCalled()
  })

  test('requests discarded by a redirecting beforeLoad do not leak rejections', async () => {
    const chunkError = new Error('Failed to fetch dynamically imported module')
    const importLoader = vi.fn<() => Promise<{ loader: () => void }>>(() =>
      Promise.reject(chunkError),
    )
    const importLazyRoute = vi.fn(() => Promise.reject(chunkError))
    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const guardRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      id: '_guard',
      beforeLoad: async () => {
        await new Promise((resolve) => setTimeout(resolve))
        throw redirect({ to: '/' })
      },
    })
    const splitRoute = new BaseRoute({
      getParentRoute: () => guardRoute,
      path: '/split',
      component: Object.assign(() => null, {
        preload: () => Promise.reject(chunkError),
      }),
      loader: lazyFn(importLoader, 'loader'),
    }).lazy(importLazyRoute)
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        guardRoute.addChildren([splitRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()

    await router.navigate({ to: '/split' })

    expect(router.state.location.pathname).toBe('/')
    expect(importLoader).toHaveBeenCalledTimes(1)
    expect(importLazyRoute).toHaveBeenCalledTimes(1)
  })

  test('pending UI from .lazy() route options waits for a retained beforeLoad', async () => {
    let guardLoads = 0
    let releaseGuard!: () => void
    const rootRoute = new BaseRootRoute({})
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      id: '_layout',
      beforeLoad: () => {
        if (++guardLoads > 1) {
          return new Promise<void>((resolve) => {
            releaseGuard = resolve
          })
        }
        return undefined
      },
    })
    const sourceRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/source',
    })
    const lazyRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/lazy',
      pendingMs: 0,
    }).lazy(() =>
      Promise.resolve({ options: { pendingComponent: () => null } } as any),
    )
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        layoutRoute.addChildren([sourceRoute, lazyRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/source'] }),
    })
    await router.load()

    const navigation = router.navigate({ to: '/lazy' })
    await new Promise((resolve) => setTimeout(resolve))

    expect(router.state.matches.map((match) => match.routeId)).toEqual([
      rootRoute.id,
      layoutRoute.id,
      sourceRoute.id,
    ])

    releaseGuard()
    await navigation
    expect(router.state.location.pathname).toBe('/lazy')
  })
})
