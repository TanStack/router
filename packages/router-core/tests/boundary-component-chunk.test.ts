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
  test.each(['none', 'plain', 'preload'])(
    'a component failure notifies onError while its loader is blocked (pending UI=%s)',
    async (pending) => {
      const loader = createControlledPromise<void>()
      pendingGates.push(loader)
      const onError = vi.fn()
      const root = new BaseRootRoute({})
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: 'blocked',
        loader: () => loader,
        pendingComponent:
          pending === 'none'
            ? undefined
            : Object.assign(() => null, {
                preload: pending === 'preload' ? async () => {} : undefined,
              }),
        component: Object.assign(() => null, {
          preload: async () => {
            throw new Error('component')
          },
        }),
        onError,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([page]),
        history: createMemoryHistory({ initialEntries: ['/blocked'] }),
      })
      const loading = router.load()
      pendingLoads.push(loading)
      await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
      loader.resolve()
      await loading
      expect(onError).toHaveBeenCalledOnce()
    },
  )

  test('a skipped preload stays pending above a child miss', async () => {
    const head = vi.fn()
    const root = new BaseRootRoute({ preload: false, loader: () => 'root' })
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      loader: () => notFound(),
      notFoundComponent: () => null,
      head,
    })
    const router = createTestRouter({ routeTree: root.addChildren([child]) })
    const matches = await router.preloadRoute({ to: '/child' })
    expect(matches?.[0]?.status).toBe('pending')
    expect(head).not.toHaveBeenCalled()
  })

  test.each([false, true])(
    'a root URL miss runs the guard before waiting for lazy options (server=%s)',
    async (isServer) => {
      const gate = createControlledPromise<void>()
      pendingGates.push(gate)
      const fallback = vi.fn(async () => {})
      const beforeLoad = vi.fn()
      const root = new BaseRootRoute({
        beforeLoad: ({ location }) => {
          beforeLoad()
          if (location.pathname === '/missing') {
            throw redirect({ to: '/login' })
          }
        },
      }).lazy(async () => {
        await gate
        return {
          options: {
            id: '__root__',
            notFoundComponent: Object.assign(() => null, { preload: fallback }),
          },
        }
      })
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      const router = createTestRouter({
        routeTree: root.addChildren([login]),
        history: createMemoryHistory({ initialEntries: ['/missing'] }),
        notFoundMode: 'root',
        isServer,
      })
      const load = isServer
        ? loadServerResponse(router, '/missing')
        : router.load()
      pendingLoads.push(load)
      await vi.waitFor(() => expect(beforeLoad).toHaveBeenCalled())
      gate.resolve()
      const response = await load
      if (response) {
        expect(response.status).toBe(307)
        expect(response.headers.get('location')).toBe('/login')
      } else {
        expect(router.state.location.pathname).toBe('/login')
      }
      expect(fallback).not.toHaveBeenCalled()
    },
  )

  test.each([false, true])(
    'a root URL miss loads the lazy fallback after its guard allows it (server=%s)',
    async (isServer) => {
      const events: Array<string> = []
      const root = new BaseRootRoute({
        beforeLoad: () => {
          events.push('guard')
        },
      }).lazy(async () => {
        events.push('lazy')
        return {
          options: {
            id: '__root__',
            notFoundComponent: Object.assign(() => null, {
              preload: async () => {
                events.push('fallback')
              },
            }),
          },
        }
      })
      const router = createTestRouter({
        routeTree: root,
        history: createMemoryHistory({ initialEntries: ['/unknown'] }),
        notFoundMode: 'root',
        isServer,
      })
      await router.load()
      expect(events).toEqual(['guard', 'lazy', 'fallback'])
    },
  )

  test('an ancestor selected by a guard miss uses its original lazy attempt', async () => {
    const lazy = vi.fn(async () => {
      throw new Error('layout import failed')
    })
    const fallback = vi.fn(async () => {})
    const root = new BaseRootRoute({
      notFoundComponent: Object.assign(() => null, { preload: fallback }),
    }).lazy(lazy)
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      beforeLoad: () => notFound(),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
    })
    await router.load()
    expect(fallback).toHaveBeenCalledOnce()
    expect(lazy).toHaveBeenCalledOnce()
  })

  test('a root URL miss starts its lazy layout and offers pending UI while the loader runs', async () => {
    const data = createControlledPromise<void>()
    pendingGates.push(data)
    const preload = vi.fn(async () => {})
    const root = new BaseRootRoute({
      loader: () => data,
      pendingMs: 0,
      pendingMinMs: 0,
    }).lazy(async () => ({
      options: {
        id: '__root__',
        component: Object.assign(() => null, { preload }),
        pendingComponent: () => null,
        notFoundComponent: () => null,
      },
    }))
    const router = createTestRouter({
      routeTree: root,
      history: createMemoryHistory({ initialEntries: ['/missing'] }),
      notFoundMode: 'root',
    })
    const loading = router.load()
    pendingLoads.push(loading)
    await vi.waitFor(() => {
      expect(preload).toHaveBeenCalledOnce()
      expect(router.state.matches[0]?.status).toBe('pending')
    })
    data.resolve()
    await loading
    expect(preload).toHaveBeenCalledOnce()
    expect(router.state.matches[0]?._notFound).toBe(true)
  })

  test('a guard-selected outlet starts the visible layout with its loader', async () => {
    const data = createControlledPromise<void>()
    const layout = createControlledPromise<void>()
    pendingGates.push(data, layout)
    const preload = vi.fn(() => layout)
    const root = new BaseRootRoute({
      loader: () => data,
      component: Object.assign(() => null, { preload }),
      notFoundComponent: () => null,
    })
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      beforeLoad: () => notFound(),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
    })
    pendingLoads.push(router.load())
    await vi.waitFor(() => expect(preload).toHaveBeenCalledOnce())
  })

  test('the child sees its parent loader result before the layout chunk is ready', async () => {
    const layout = createControlledPromise<void>()
    pendingGates.push(layout)
    const root = new BaseRootRoute({
      loader: () => 'data',
      component: Object.assign(() => null, { preload: () => layout }),
    })
    const received = vi.fn()
    const child = new BaseRoute({
      getParentRoute: () => root,
      path: 'child',
      loader: async ({ parentMatchPromise }) => {
        const parent = await parentMatchPromise
        received(parent.status, parent.loaderData)
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
    })
    pendingLoads.push(router.load())
    await vi.waitFor(() => expect(received).toHaveBeenCalledOnce())
    expect(received).toHaveBeenCalledWith('success', 'data')
  })

  test.each([
    [false, false],
    [false, true],
    [true, false],
  ] as const)(
    'a failed required layout cannot own a child error in its outlet (server=%s, sync=%s)',
    async (isServer, sync) => {
      const layoutError = new Error('layout failed')
      const preload = vi.fn(() => {
        if (sync) {
          throw layoutError
        }
        return Promise.reject(layoutError)
      })
      const root = new BaseRootRoute({})
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        errorComponent: () => null,
        component: Object.assign(() => null, { preload }),
      })
      const child = new BaseRoute({
        getParentRoute: () => layout,
        path: 'child',
        loader: () => {
          throw new Error('child')
        },
      })
      const router = createTestRouter({
        routeTree: root.addChildren([layout.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/app/child'] }),
        isServer,
      })
      await router.load()
      expect(router.state.matches[1]).toMatchObject({
        status: 'error',
        error: layoutError,
      })
      expect(preload).toHaveBeenCalledOnce()
    },
  )

  test('SSR handles a required ancestor import failure once and retries on the next request', async () => {
    const cause = new Error('parent import')
    const lazy = vi
      .fn(async () => ({ options: { id: '/parent' } }))
      .mockRejectedValueOnce(cause)
    const onError = vi.fn(() => {
      throw redirect({ to: '/login' })
    })
    const childError = new Error('child loader')
    const childOnError = vi.fn()
    const root = new BaseRootRoute({})
    const parent = new BaseRoute({
      getParentRoute: () => root,
      path: 'parent',
      onError,
    }).lazy(lazy)
    const child = new BaseRoute({
      getParentRoute: () => parent,
      path: 'child',
      loader: () => {
        throw childError
      },
      onError: childOnError,
    })
    const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
    const routeTree = root.addChildren([parent.addChildren([child]), login])
    const request = (path: string) =>
      loadServerResponse(createTestRouter({ routeTree, isServer: true }), path)

    const response = await request('/parent/child')
    expect(lazy).toHaveBeenCalledOnce()
    expect(childOnError).toHaveBeenCalledExactlyOnceWith(childError)
    expect(onError).toHaveBeenCalledExactlyOnceWith(cause)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('/login')

    expect((await request('/parent')).status).toBe(200)
    expect(lazy).toHaveBeenCalledTimes(2)
  })

  test.each(['lazy', 'onError'])(
    'SSR resolves a shared %s redirect against each request independently',
    async (source) => {
      const loginRedirect = redirect({ to: '/login', search: true })
      const lazy = vi.fn(async () => {
        throw source === 'lazy' ? loginRedirect : new Error('parent import')
      })
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        onError: () => {
          throw loginRedirect
        },
      }).lazy(lazy)
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
        loader: () => {
          throw new Error('child')
        },
      })
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      const routeTree = root.addChildren([parent.addChildren([child]), login])
      const responses = await Promise.all(
        [1, 2].map((v) =>
          loadServerResponse(
            createTestRouter({ routeTree, isServer: true }),
            `/parent/child?v=${v}`,
          ),
        ),
      )
      expect(lazy).toHaveBeenCalledOnce()
      expect(responses.map((r) => r.headers.get('location'))).toEqual([
        '/login?v=1',
        '/login?v=2',
      ])
    },
  )

  test.each([false, true])(
    'pending UI cannot block a required ancestor redirect after a child miss (server=%s)',
    async (isServer) => {
      const pending = createControlledPromise<void>()
      pendingGates.push(pending)
      const root = new BaseRootRoute({
        pendingComponent: Object.assign(() => null, { preload: () => pending }),
      })
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        onError: () => {
          throw redirect({ to: '/login' })
        },
      }).lazy(async () => {
        throw new Error('required parent')
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
        loader: () => notFound(),
        notFoundComponent: () => null,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer,
      })
      const load = isServer
        ? loadServerResponse(router, '/parent/child')
        : router.load()
      const settled = vi.fn()
      pendingLoads.push(load.then(settled))
      await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce())
      const response = await load
      expect(
        response?.headers.get('location') ?? router.state.location.pathname,
      ).toBe('/login')
    },
  )

  test.each(['pending', 'lazy'])(
    'a failed %s import cannot mask a required outlet layout failure',
    async (source) => {
      const cause = new Error('layout')
      const onError = vi.fn((error: unknown) => {
        if (error === cause) {
          throw redirect({ to: '/login' })
        }
      })
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        onError,
        errorComponent: () => null,
        component: Object.assign(() => null, {
          preload: async () => {
            await Promise.resolve()
            throw cause
          },
        }),
        pendingComponent: Object.assign(() => null, {
          preload: async () => {
            throw new Error('pending')
          },
        }),
      })
      if (source === 'lazy') {
        parent.lazy(async () => {
          throw new Error('discovery')
        })
      }
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
        loader: () => {
          throw new Error('child')
        },
      })
      const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child]), login]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      })
      await router.load()
      expect(onError).toHaveBeenCalledExactlyOnceWith(cause)
      expect(router.state.location.pathname).toBe('/login')
    },
  )

  test('a failed lazy option import still allows an eager layout and fallback on the server', async () => {
    const failure = new Error('child')
    const lazy = vi.fn(async () => {
      throw new Error('lazy')
    })
    const preload = vi.fn(async () => {})
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: 'layout',
      errorComponent: () => null,
      component: Object.assign(() => null, { preload }),
    }).lazy(lazy)
    const child = new BaseRoute({
      getParentRoute: () => layout,
      path: 'child',
      loader: () => {
        throw failure
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([child])]),
      history: createMemoryHistory({ initialEntries: ['/layout/child'] }),
      isServer: true,
    })
    await router.load()
    expect(lazy).toHaveBeenCalledOnce()
    expect(preload).toHaveBeenCalledOnce()
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      error: failure,
    })
  })

  test.each([false, true])(
    'an unreachable descendant cannot block a failed root loader (server=%s)',
    async (isServer) => {
      const rootError = new Error('root failed')
      const root = new BaseRootRoute({
        errorComponent: () => null,
        loader: () => {
          throw rootError
        },
      })
      const gate = createControlledPromise<void>()
      pendingGates.push(gate)
      const child = new BaseRoute({
        getParentRoute: () => root,
        path: 'child',
        beforeLoad: () => {
          throw new Error('guard')
        },
      }).lazy(async () => {
        await gate
        return { options: { id: '/child' } }
      })
      const router = createTestRouter({
        routeTree: root.addChildren([child]),
        history: createMemoryHistory({ initialEntries: ['/child'] }),
        isServer,
      })
      const loading = router.load()
      pendingLoads.push(loading)
      await vi.waitFor(() =>
        expect(router.state.matches[0]?.error).toBe(rootError),
      )
    },
  )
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

  test('an error boundary ignores a late normal component failure', async () => {
    const componentGate = createControlledPromise<void>()
    const errorComponentGate = createControlledPromise<void>()
    const routeError = new Error('loader failed')
    const componentError = new Error('component chunk failed')
    const onError = vi.fn()
    let errorComponentPreloadCalls = 0
    pendingGates.push(errorComponentGate)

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
      onError,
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
    await loadPromise

    const match = router.state.matches.find((item) => item.routeId === route.id)
    expect(match?.status).toBe('error')
    expect(match?.error).toBe(routeError)
    expect(onError).toHaveBeenCalledOnce()

    componentGate.reject(componentError)
    await expect(componentGate).rejects.toBe(componentError)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(onError).toHaveBeenCalledOnce()
    expect(match?.error).toBe(routeError)
  })

  test('an ancestor error boundary ignores a hidden descendant component failure', async () => {
    const componentGate = createControlledPromise<void>()
    const routeError = new Error('parent loader failed')
    const componentError = new Error('child component chunk failed')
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

    componentGate.reject(componentError)
    await expect(componentGate).rejects.toBe(componentError)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(childOnError).not.toHaveBeenCalled()
    expect(router.state.matches[1]?.error).toBe(routeError)
  })

  test('global notFound does not wait for component chunks below its boundary', async () => {
    const hiddenComponentGate = createControlledPromise<void>()
    const componentError = new Error('hidden component chunk failed')
    const hiddenOnError = vi.fn()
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
      onError: hiddenOnError,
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

    hiddenComponentGate.reject(componentError)
    await expect(hiddenComponentGate).rejects.toBe(componentError)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(hiddenOnError).not.toHaveBeenCalled()
  })

  test('a root not-found boundary ignores a late root component failure', async () => {
    const componentGate = createControlledPromise<void>()
    const notFoundGate = createControlledPromise<void>()
    const componentError = new Error('root component chunk failed')
    const onError = vi.fn()
    const notFoundPreload = vi.fn(() => notFoundGate)
    pendingGates.push(componentGate, notFoundGate)

    const RootComponent = Object.assign(() => null, {
      preload: () => componentGate,
    })
    const NotFoundBoundary = Object.assign(() => null, {
      preload: notFoundPreload,
    })
    const rootRoute = new BaseRootRoute({
      component: RootComponent as any,
      notFoundComponent: NotFoundBoundary as any,
      onError,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      beforeLoad: () => {
        throw notFound({ routeId: rootRoute.id })
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([childRoute]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
    })

    const loading = router.load()
    pendingLoads.push(loading)
    await vi.waitFor(() => expect(notFoundPreload).toHaveBeenCalledOnce())
    componentGate.reject(componentError)
    await expect(componentGate).rejects.toBe(componentError)
    notFoundGate.resolve()
    await loading

    expect(router.state.matches[0]).toMatchObject({
      status: 'success',
      _notFound: true,
    })

    expect(onError).not.toHaveBeenCalled()
  })

  test.each(['client', 'server', 'failed import'])(
    'an outlet 404 waits for its layout but not pending UI (%s)',
    async (mode) => {
      const layout = createControlledPromise<void>()
      const pending = createControlledPromise<void>()
      pendingGates.push(layout, pending)
      const fallback = vi.fn(async () => {})
      const root = new BaseRootRoute({})
      const components = {
        component: Object.assign(() => null, { preload: () => layout }),
        pendingComponent: Object.assign(() => null, { preload: () => pending }),
        notFoundComponent: Object.assign(() => null, { preload: fallback }),
      }
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        ...(mode === 'failed import' && components),
      }).lazy(async () => {
        if (mode === 'failed import') {
          throw new Error('parent chunk unavailable')
        }
        return { options: { id: '/parent', ...components } }
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
        loader: () => {
          throw notFound()
        },
      })
      const router = createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: mode === 'server',
      })

      const settled = vi.fn()
      const loading = router.load().then(settled)
      pendingLoads.push(loading)
      await vi.waitFor(() => expect(fallback).toHaveBeenCalledOnce())
      expect(settled).not.toHaveBeenCalled()
      layout.resolve()
      await loading
      expect(router.state.matches[1]?._notFound).toBe(true)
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
    const preload = vi.fn(async () => {})
    const rootRoute = new BaseRootRoute({
      errorComponent: Object.assign(() => null, { preload }),
    })
    const ancestorRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/ancestor',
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

    expect(preload).toHaveBeenCalledOnce()
    expect(router.state.matches[0]).toMatchObject({
      status: 'success',
      error: chunkError,
    })
    expect(router.state.matches[1]?.error).toBeUndefined()
  })
})
