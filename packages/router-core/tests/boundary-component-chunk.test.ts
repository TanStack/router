import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

/**
 * boundary component preloads should not be blocked by an unrelated
 * normal route component preload. A route load starts the normal component
 * preload before the loader settles; if that loader throws, the error boundary
 * asks to load only the route's errorComponent.
 *
 * This test uses a real client router load. It keeps the normal route component
 * preload pending, resolves the errorComponent preload, and expects the route
 * error state to be committed without waiting for the normal component chunk.
 */

const pendingGates: Array<ReturnType<typeof createControlledPromise<void>>> = []
const pendingLoads: Array<Promise<unknown>> = []

afterEach(async () => {
  for (const gate of pendingGates) {
    gate.resolve()
  }

  await Promise.allSettled(pendingLoads)

  pendingGates.length = 0
  pendingLoads.length = 0
})

describe('route boundary component preloads', () => {
  test('an aborted server request starts no further layout imports', async () => {
    const controller = new AbortController()
    const reason = new Error('disconnected')
    const preload = vi.fn(async () => {})
    const root = new BaseRootRoute({
      component: Object.assign(() => null, { preload }),
    })
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      loader: () => {
        throw new Error('offline')
      },
      errorComponent: Object.assign(() => null, {
        preload: async () => controller.abort(reason),
      }),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      isServer: true,
    })
    await expect(
      loadServerResponse(router, '/child', controller.signal),
    ).rejects.toBe(reason)
    expect(preload).not.toHaveBeenCalled()
  })

  test('a replacement during lazy discovery skips the obsolete fallback', async () => {
    const imported = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    const preload = vi.fn(async () => {})
    const root = new BaseRootRoute({
      errorComponent: Object.assign(() => null, { preload }),
    })
    let first = true
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      beforeLoad: () => {
        if (first) {
          first = false
          throw new Error('guard')
        }
      },
    }).lazy(async () => {
      started.resolve()
      await imported
      return { options: { id: '/child' } }
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
    })
    const loading = router.load({ sync: true })
    await started
    const replacement = router.load({ sync: true })
    imported.resolve()
    await Promise.all([loading, replacement])
    expect(router.state.matches[1]?.status).toBe('success')
    expect(preload).not.toHaveBeenCalled()
  })
  test.each([false, true])(
    'a failed layout does not wait for unreachable child options (server=%s)',
    async (isServer) => {
      const options = createControlledPromise<void>()
      pendingGates.push(options)
      const failure = new Error('layout')
      const root = new BaseRootRoute({})
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        errorComponent: () => null,
        loader: () => {
          throw failure
        },
      })
      const child = new BaseRoute({
        getParentRoute: () => layout,
        path: 'child',
        beforeLoad: () => {
          throw new Error('guard')
        },
      }).lazy(async () => {
        await options
        return { options: { id: '/app/child' } }
      })
      const router = createTestRouter({
        routeTree: root.addChildren([layout.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/app/child'] }),
        isServer,
      })
      pendingLoads.push(router.load())
      await vi.waitFor(() =>
        expect(router.state.matches[1]?.error).toBe(failure),
      )
    },
  )

  test.each([false, true])(
    'unused pending UI does not delay a lazy options failure (server=%s)',
    async (isServer) => {
      const pending = createControlledPromise<void>()
      pendingGates.push(pending)
      const preload = vi.fn(() => pending)
      const root = new BaseRootRoute({
        onError: () => {
          throw notFound({ routeId: parent.id })
        },
      })
      if (isServer) {
        root.lazy(async () => {
          throw new Error('root options')
        })
      }
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        pendingComponent: Object.assign(() => null, { preload }),
        notFoundComponent: () => null,
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
      })
      if (!isServer) {
        child.lazy(async () => {
          throw redirect({ to: '/login' })
        })
      }
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      const path = '/parent/child'
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child]), login]),
        history: createMemoryHistory({ initialEntries: [path] }),
        isServer,
      })
      const load = isServer ? loadServerResponse(router, path) : router.load()
      pendingLoads.push(load)
      const done = vi.fn()
      void load.then(done)
      await vi.waitFor(() => expect(done).toHaveBeenCalledOnce())
      expect(preload).toHaveBeenCalledOnce()
      if (isServer) {
        expect((await load)?.status).toBe(404)
      } else {
        expect(router.state.location.pathname).toBe('/login')
      }
    },
  )

  test('SSR cancels a hidden loader before waiting for the handling layout to render', async () => {
    const pending = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    const aborted = vi.fn()
    pendingGates.push(pending)
    const root = new BaseRootRoute({
      pendingComponent: Object.assign(() => null, {
        preload: () => {
          started.resolve()
          return pending
        },
      }),
      errorComponent: () => null,
    })
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      loader: ({ abortController }) => {
        abortController.signal.addEventListener('abort', aborted)
        throw new Error('offline')
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      isServer: true,
    })
    const response = loadServerResponse(router, '/child')
    pendingLoads.push(response)
    await started
    await vi.waitFor(() => expect(aborted).toHaveBeenCalledOnce())
    pending.resolve()
    expect((await response).status).toBe(500)
  })

  test('errorComponent preload resolves without waiting for a pending route component preload', async () => {
    const componentGate = createControlledPromise<void>()
    const errorComponentGate = createControlledPromise<void>()
    const routeError = new Error('loader failed')
    let errorComponentPreloadCalls = 0
    pendingGates.push(componentGate, errorComponentGate)

    const SlowRouteComponent = Object.assign(() => null, {
      preload: () => componentGate,
    })
    const ErrorBoundary = Object.assign(() => null, {
      preload: () => {
        errorComponentPreloadCalls++
        return errorComponentGate
      },
    })

    const rootRoute = new BaseRootRoute({})
    const route = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/chunked',
      loader: () => {
        throw routeError
      },
      component: SlowRouteComponent as any,
      errorComponent: ErrorBoundary as any,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([route]),
      history: createMemoryHistory({ initialEntries: ['/chunked'] }),
    })

    const loadPromise = router.load()
    pendingLoads.push(loadPromise)

    await vi.waitFor(() => expect(errorComponentPreloadCalls).toBe(1))
    errorComponentGate.resolve()

    // The route component chunk (componentGate) is still pending: the error
    // state and the public load promise must settle without waiting for it.
    await loadPromise
    expect(componentGate.status).toBe('pending')
    const match = router.state.matches.find((item) => item.routeId === route.id)
    expect(match?.status).toBe('error')
    expect(match?.error).toBe(routeError)

    componentGate.resolve()
  })

  test('an ancestor error does not wait for a hidden descendant component', async () => {
    const componentGate = createControlledPromise<void>()
    const routeError = new Error('parent loader failed')
    const childOnError = vi.fn()
    pendingGates.push(componentGate)

    const HiddenComponent = Object.assign(() => null, {
      preload: () => componentGate,
    })

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => {
        throw routeError
      },
      errorComponent: () => null,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      component: HiddenComponent as any,
      onError: childOnError,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    })

    const loading = router.load()
    pendingLoads.push(loading)
    await loading

    expect(router.state.matches[1]).toMatchObject({
      routeId: parentRoute.id,
      status: 'error',
      error: routeError,
    })
    expect(componentGate.status).toBe('pending')

    expect(childOnError).not.toHaveBeenCalled()
    expect(router.state.matches[1]?.error).toBe(routeError)
  })

  test('global notFound does not wait for component chunks below its boundary', async () => {
    const hiddenComponentGate = createControlledPromise<void>()
    const notFoundPreload = vi.fn(() => Promise.resolve())
    pendingGates.push(hiddenComponentGate)

    const NotFoundBoundary = Object.assign(() => null, {
      preload: notFoundPreload,
    })
    const HiddenComponent = Object.assign(() => null, {
      preload: () => hiddenComponentGate,
    })

    const rootRoute = new BaseRootRoute({})
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      id: '_layout',
      notFoundComponent: NotFoundBoundary as any,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/child',
      component: HiddenComponent as any,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([layoutRoute.addChildren([childRoute])]),
      history: createMemoryHistory({
        initialEntries: ['/child/does-not-exist'],
      }),
      notFoundMode: 'fuzzy',
    })

    const loading = router.load()
    pendingLoads.push(loading)
    await loading

    expect(hiddenComponentGate.status).toBe('pending')
    expect(notFoundPreload).toHaveBeenCalledOnce()
    expect(router.state.matches.find((match) => match._notFound)?.routeId).toBe(
      layoutRoute.id,
    )
  })

  test.each([false, true])(
    'a child miss prepares its fallback and the visible root together (server=%s)',
    async (isServer) => {
      const page = createControlledPromise<void>()
      const fallback = createControlledPromise<void>()
      pendingGates.push(page, fallback)
      const preload = vi.fn(() => fallback)
      const preparePage = vi.fn(() => page)
      const root = new BaseRootRoute({
        component: Object.assign(() => null, { preload: preparePage }),
        notFoundComponent: Object.assign(() => null, { preload }),
      })
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: 'child',
        beforeLoad: () => {
          throw notFound({ routeId: root.id })
        },
      })
      const router = createTestRouter({
        routeTree: root.addChildren([child]),
        history: createMemoryHistory({ initialEntries: ['/child'] }),
        isServer,
      })
      const done = vi.fn()
      const load = router.load().then(done)
      pendingLoads.push(load)
      await vi.waitFor(() => {
        expect(preload).toHaveBeenCalledOnce()
        expect(preparePage).toHaveBeenCalledOnce()
      })
      fallback.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(done).not.toHaveBeenCalled()
      page.resolve()
      await load
      expect(router.state.matches[0]).toMatchObject({
        status: 'success',
        _notFound: true,
      })
    },
  )

  test('a late normal component chunk cannot replace a selected not-found boundary', async () => {
    const componentGate = createControlledPromise<void>()
    const notFoundGate = createControlledPromise<void>()
    const notFoundPreload = vi.fn(() => notFoundGate)
    pendingGates.push(componentGate, notFoundGate)

    const ParentComponent = Object.assign(() => null, {
      preload: () => componentGate,
    })
    const NotFoundBoundary = Object.assign(() => null, {
      preload: notFoundPreload,
    })

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => 'ready',
      component: ParentComponent as any,
      notFoundComponent: NotFoundBoundary as any,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      beforeLoad: () => {
        throw notFound({ routeId: parentRoute.id })
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    })

    const loading = router.load()
    pendingLoads.push(loading)
    await vi.waitFor(() => expect(notFoundPreload).toHaveBeenCalledOnce())

    componentGate.resolve()
    await Promise.resolve()
    notFoundGate.resolve()
    await loading

    expect(
      router.state.matches.find((match) => match.routeId === parentRoute.id),
    ).toMatchObject({
      status: 'notFound',
      loaderData: 'ready',
    })
  })

  test('a required ancestor lazy chunk failure wins over a deeper loader notFound', async () => {
    const chunkError = new Error('ancestor lazy chunk failed')
    const rootRoute = new BaseRootRoute({})
    const ancestorRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/ancestor',
      errorComponent: () => null,
    }).lazy(() => Promise.reject(chunkError))
    const childRoute = new BaseRoute({
      getParentRoute: () => ancestorRoute,
      path: '/child',
      loader: () => {
        throw notFound()
      },
      notFoundComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        ancestorRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/ancestor/child'] }),
    })

    await router.load()

    expect(
      router.state.matches.find((match) => match.routeId === ancestorRoute.id),
    ).toMatchObject({ status: 'error', error: chunkError })
  })
})
