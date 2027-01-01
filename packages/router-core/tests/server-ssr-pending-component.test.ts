import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  notFound,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

function createLazyStub(preload: () => Promise<void>) {
  return Object.assign(() => null, { preload }) as any
}

describe('server preloading of pendingComponent for no-SSR routes', () => {
  test('preloads lazy pendingComponent for ssr: false without invoking component or lazyFn', async () => {
    const pendingGate = createControlledPromise<void>()
    const pendingPreload = vi.fn(() => pendingGate)
    const componentPreload = vi.fn(() => Promise.resolve())
    const lazyFn = vi.fn(() => Promise.resolve({ options: {} } as any))

    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/client-only',
      ssr: false,
      component: createLazyStub(componentPreload),
      pendingComponent: createLazyStub(pendingPreload),
    }).lazy(lazyFn)

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([clientOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/client-only'] }),
      isServer: true,
    })

    let settled = false
    const responsePromise = loadServerResponse(router, '/client-only').then(
      (response) => {
        settled = true
        return response
      },
    )

    await vi.waitFor(() => expect(pendingPreload).toHaveBeenCalledTimes(1))
    expect(settled).toBe(false)

    pendingGate.resolve()
    const response = await responsePromise

    expect(response.status).toBe(200)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(componentPreload).not.toHaveBeenCalled()
    expect(lazyFn).not.toHaveBeenCalled()
  })

  test('preloads lazy pendingComponent for ssr: data-only without invoking component or lazyFn', async () => {
    const pendingGate = createControlledPromise<void>()
    const pendingPreload = vi.fn(() => pendingGate)
    const componentPreload = vi.fn(() => Promise.resolve())
    const lazyFn = vi.fn(() => Promise.resolve({ options: {} } as any))
    const loader = vi.fn(() => 'server data')

    const rootRoute = new BaseRootRoute({})
    const dataOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/data-only',
      ssr: 'data-only',
      loader,
      component: createLazyStub(componentPreload),
      pendingComponent: createLazyStub(pendingPreload),
    }).lazy(lazyFn)

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([dataOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/data-only'] }),
      isServer: true,
    })

    let settled = false
    const responsePromise = loadServerResponse(router, '/data-only').then(
      (response) => {
        settled = true
        return response
      },
    )

    await vi.waitFor(() => expect(pendingPreload).toHaveBeenCalledTimes(1))
    expect(settled).toBe(false)

    pendingGate.resolve()
    const response = await responsePromise

    expect(response.status).toBe(200)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(componentPreload).not.toHaveBeenCalled()
    expect(lazyFn).not.toHaveBeenCalled()
  })

  test('preloads lazy defaultPendingComponent for ssr: false when the route declares none', async () => {
    const defaultPendingPreload = vi.fn(() => Promise.resolve())
    const componentPreload = vi.fn(() => Promise.resolve())
    const lazyFn = vi.fn(() => Promise.resolve({ options: {} } as any))

    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/client-only',
      ssr: false,
      component: createLazyStub(componentPreload),
    }).lazy(lazyFn)

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([clientOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/client-only'] }),
      defaultPendingComponent: createLazyStub(defaultPendingPreload),
      isServer: true,
    } as any)

    const response = await loadServerResponse(router, '/client-only')

    expect(response.status).toBe(200)
    expect(defaultPendingPreload).toHaveBeenCalledTimes(1)
    expect(componentPreload).not.toHaveBeenCalled()
    expect(lazyFn).not.toHaveBeenCalled()
  })

  test('prefers the route pendingComponent over defaultPendingComponent', async () => {
    const defaultPendingPreload = vi.fn(() => Promise.resolve())
    const pendingPreload = vi.fn(() => Promise.resolve())

    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/client-only',
      ssr: false,
      pendingComponent: createLazyStub(pendingPreload),
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([clientOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/client-only'] }),
      defaultPendingComponent: createLazyStub(defaultPendingPreload),
      isServer: true,
    } as any)

    const response = await loadServerResponse(router, '/client-only')

    expect(response.status).toBe(200)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(defaultPendingPreload).not.toHaveBeenCalled()
  })

  test('preloads lazy defaultPendingComponent on the terminal boundary of an ssr: data-only loader error', async () => {
    const defaultPendingPreload = vi.fn(() => Promise.resolve())

    const rootRoute = new BaseRootRoute({})
    const dataOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/failing',
      ssr: 'data-only',
      loader: () => {
        throw new Error('loader failed')
      },
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([dataOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/failing'] }),
      defaultPendingComponent: createLazyStub(defaultPendingPreload),
      isServer: true,
    } as any)

    const response = await loadServerResponse(router, '/failing')

    expect(response.status).toBe(500)
    expect(defaultPendingPreload).toHaveBeenCalledTimes(1)
  })

  test.each(['lazy', 'eager', 'absent'] as const)(
    'stops at the first no-SSR boundary when parent pendingComponent is %s',
    async (parentPendingMode) => {
      const parentPendingPreload = vi.fn(() => Promise.resolve())
      const childPendingPreload = vi.fn(() => Promise.resolve())
      const childComponentPreload = vi.fn(() => Promise.resolve())

      const rootRoute = new BaseRootRoute({})
      const parentRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        ssr: false,
        pendingComponent:
          parentPendingMode === 'lazy'
            ? createLazyStub(parentPendingPreload)
            : parentPendingMode === 'eager'
              ? () => null
              : undefined,
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        ssr: false,
        component: createLazyStub(childComponentPreload),
        pendingComponent: createLazyStub(childPendingPreload),
      })

      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          parentRoute.addChildren([childRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: true,
      })

      const response = await loadServerResponse(router, '/parent/child')

      expect(response.status).toBe(200)
      expect(parentPendingPreload).toHaveBeenCalledTimes(
        parentPendingMode === 'lazy' ? 1 : 0,
      )
      expect(childPendingPreload).not.toHaveBeenCalled()
      expect(childComponentPreload).not.toHaveBeenCalled()
    },
  )

  test('preloads boundary pendingComponent on ssr: data-only loader error when ancestors have ssr: true', async () => {
    const pendingPreload = vi.fn(() => Promise.resolve())
    const errorPreload = vi.fn(() => Promise.resolve())
    const componentPreload = vi.fn(() => Promise.resolve())
    const lazyFn = vi.fn(() => Promise.resolve({ options: {} } as any))

    const rootRoute = new BaseRootRoute({})
    const dataOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/failing',
      ssr: 'data-only',
      loader: () => {
        throw new Error('loader failed')
      },
      component: createLazyStub(componentPreload),
      pendingComponent: createLazyStub(pendingPreload),
      errorComponent: createLazyStub(errorPreload),
    }).lazy(lazyFn)

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([dataOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/failing'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/failing')

    expect(response.status).toBe(500)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(errorPreload).not.toHaveBeenCalled()
    expect(componentPreload).not.toHaveBeenCalled()
    expect(lazyFn).not.toHaveBeenCalled()
  })

  test('does not preload child pendingComponent on loader error when an ancestor is ssr: data-only', async () => {
    const parentPendingPreload = vi.fn(() => Promise.resolve())
    const childPendingPreload = vi.fn(() => Promise.resolve())
    const childErrorPreload = vi.fn(() => Promise.resolve())

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      ssr: 'data-only',
      loader: () => 'parent data',
      pendingComponent: createLazyStub(parentPendingPreload),
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: () => {
        throw new Error('child loader failed')
      },
      pendingComponent: createLazyStub(childPendingPreload),
      errorComponent: createLazyStub(childErrorPreload),
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/parent/child')

    expect(response.status).toBe(500)
    expect(parentPendingPreload).toHaveBeenCalledTimes(1)
    expect(childPendingPreload).not.toHaveBeenCalled()
    expect(childErrorPreload).not.toHaveBeenCalled()
  })

  test('preloads boundary pendingComponent on ssr: data-only loader notFound when ancestors have ssr: true', async () => {
    const pendingPreload = vi.fn(() => Promise.resolve())
    const notFoundPreload = vi.fn(() => Promise.resolve())
    const componentPreload = vi.fn(() => Promise.resolve())

    const rootRoute = new BaseRootRoute({})
    const dataOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/missing',
      ssr: 'data-only',
      loader: () => {
        throw notFound()
      },
      component: createLazyStub(componentPreload),
      pendingComponent: createLazyStub(pendingPreload),
      notFoundComponent: createLazyStub(notFoundPreload),
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([dataOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/missing'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/missing')

    expect(response.status).toBe(404)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(notFoundPreload).not.toHaveBeenCalled()
    expect(componentPreload).not.toHaveBeenCalled()
  })

  test('does not preload child pendingComponent on loader notFound when an ancestor is ssr: data-only', async () => {
    const parentPendingPreload = vi.fn(() => Promise.resolve())
    const childPendingPreload = vi.fn(() => Promise.resolve())
    const childNotFoundPreload = vi.fn(() => Promise.resolve())

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      ssr: 'data-only',
      loader: () => 'parent data',
      pendingComponent: createLazyStub(parentPendingPreload),
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: () => {
        throw notFound()
      },
      pendingComponent: createLazyStub(childPendingPreload),
      notFoundComponent: createLazyStub(childNotFoundPreload),
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/parent/child')

    expect(response.status).toBe(404)
    expect(parentPendingPreload).toHaveBeenCalledTimes(1)
    expect(childPendingPreload).not.toHaveBeenCalled()
    expect(childNotFoundPreload).not.toHaveBeenCalled()
  })

  test('routes a pendingComponent preload failure on ssr: false through onError once without retrying', async () => {
    const chunkError = new Error('pending chunk failed')
    const onError = vi.fn()
    const pendingPreload = vi.fn(() => Promise.reject(chunkError))

    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/broken-pending',
      ssr: false,
      onError,
      pendingComponent: createLazyStub(pendingPreload),
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([clientOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/broken-pending'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/broken-pending')

    expect(response.status).toBe(500)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(chunkError)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
  })

  test('does not invoke lazyFn of an ssr: false route when onError turns a pendingComponent preload failure into notFound', async () => {
    const lazyFn = vi.fn(() => Promise.resolve({ options: {} } as any))
    const pendingPreload = vi.fn(() =>
      Promise.reject(new Error('pending chunk failed')),
    )

    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/broken-pending',
      ssr: false,
      onError: () => {
        throw notFound()
      },
      pendingComponent: createLazyStub(pendingPreload),
    }).lazy(lazyFn)

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([clientOnlyRoute]),
      history: createMemoryHistory({ initialEntries: ['/broken-pending'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/broken-pending')

    expect(response.status).toBe(404)
    expect(pendingPreload).toHaveBeenCalledTimes(1)
    expect(lazyFn).not.toHaveBeenCalled()
  })
})
