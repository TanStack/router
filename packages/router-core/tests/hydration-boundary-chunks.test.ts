import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  isNotFound,
  isNotFoundMatch,
  notFound,
  redirect,
} from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { TsrSsrGlobal } from '../src/ssr/types'
import type { ServerManifest } from '../src/manifest'

const testManifest: ServerManifest = { routes: {} }

describe('hydration route chunks below a server boundary', () => {
  let mockWindow: { $_TSR?: TsrSsrGlobal }

  beforeEach(() => {
    mockWindow = {}
    vi.stubGlobal('window', mockWindow)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  test('a shell leaves fuzzy 404 selection to the lazy client routes', async () => {
    const create = (isServer: boolean) => {
      const root = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: 'parent',
        notFoundComponent: () => null,
      })
      const child = new BaseRoute({
        getParentRoute: () => parent,
        path: 'child',
      }).lazy(async () => ({
        options: { id: '/parent/child', notFoundComponent: () => null },
      }))
      return createTestRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        history: createMemoryHistory({
          initialEntries: [isServer ? '/parent' : '/parent/child/missing'],
        }),
        isServer,
        isShell: isServer,
      })
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(create(true), testManifest)
    const router = create(false)
    await hydrate(router)
    await router.load()
    expect(
      router.state.matches.filter(isNotFoundMatch).map((m) => m.routeId),
    ).toEqual(['/parent/child'])
  })

  test.each([false, true])(
    'an explicit 404 keeps an accepted undefined layout result (hydrated=%s)',
    async (hydrated) => {
      const loader = vi.fn(() => undefined)
      const make = (isServer: boolean) => {
        const root = new BaseRootRoute({})
        const section = new BaseRoute({
          getParentRoute: () => root,
          path: 'section',
          shouldReload: false,
          loader,
          notFoundComponent: () => null,
        })
        const item = new BaseRoute({
          getParentRoute: () => section,
          path: 'item',
          loader: () => {
            throw notFound({ routeId: section.id })
          },
        })
        const other = new BaseRoute({
          getParentRoute: () => section,
          path: 'other',
        })
        return createTestRouter({
          isServer,
          routeTree: root.addChildren([section.addChildren([item, other])]),
          history: createMemoryHistory({ initialEntries: ['/section/item'] }),
        })
      }
      const router = make(false)
      if (hydrated) {
        mockWindow.$_TSR = await dehydrateToBootstrap(make(true), testManifest)
        await hydrate(router)
      } else {
        await router.load()
      }
      expect(router.state.matches[1]?.status).toBe('notFound')
      await router.navigate({ to: '/section/other' })
      expect(router.state.matches[1]?.status).toBe('success')
      expect(loader).toHaveBeenCalledOnce()
      await router.invalidate({ sync: true })
      expect(loader).toHaveBeenCalledTimes(2)
    },
  )

  test('a search change before client-only loading resolves its own lazy URL miss', async () => {
    const create = (isServer: boolean) => {
      const root = new BaseRootRoute({ notFoundComponent: () => null })
      const app = new BaseRoute({
        getParentRoute: () => root,
        path: 'app',
        ssr: false,
        validateSearch: (search: Record<string, unknown>) => ({
          generation: Number(search.generation ?? 0),
        }),
        loaderDeps: ({ search }) => ({ generation: search.generation }),
        loader: ({ deps }) => deps.generation,
      }).lazy(async () => ({
        options: { id: '/app', notFoundComponent: () => null },
      }))
      const known = new BaseRoute({ getParentRoute: () => app, path: 'known' })
      return createTestRouter({
        routeTree: root.addChildren([app.addChildren([known])]),
        history: createMemoryHistory({
          initialEntries: ['/app/missing?generation=0'],
        }),
        isServer,
      })
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(create(true), testManifest)
    const router = create(false)
    await hydrate(router)
    expect(router.state.matches[1]).toMatchObject({
      routeId: '/app',
      status: 'pending',
    })
    await router.navigate({ href: '/app/missing?generation=1' })
    expect(router.state.matches[1]).toMatchObject({
      routeId: '/app',
      _notFound: true,
      loaderData: 1,
    })
  })

  test.each(['error', 'notFound'])(
    'a required client-only layout can redirect after child validation fails with %s',
    async (kind) => {
      const failure = new Error('missing layout')
      const preload = vi.fn(async () => {
        throw failure
      })
      const onError = vi.fn(() => {
        throw redirect({ to: '/login' })
      })
      const create = (isServer: boolean) => {
        const root = new BaseRootRoute({})
        const app = new BaseRoute({
          getParentRoute: () => root,
          path: 'app',
          ssr: false,
          component: Object.assign(() => null, { preload }),
          errorComponent: () => null,
          notFoundComponent: () => null,
          onError,
        })
        const page = new BaseRoute({
          getParentRoute: () => app,
          path: '$id',
          params: {
            parse: (): { id: string } => {
              throw kind === 'error' ? new Error('invalid id') : notFound()
            },
          },
        })
        const login = new BaseRoute({
          getParentRoute: () => root,
          path: 'login',
        })
        return createTestRouter({
          routeTree: root.addChildren([app.addChildren([page]), login]),
          history: createMemoryHistory({ initialEntries: ['/app/invalid'] }),
          isServer,
        })
      }
      mockWindow.$_TSR = await dehydrateToBootstrap(create(true), testManifest)
      const router = create(false)
      await hydrate(router)
      expect(preload).not.toHaveBeenCalled()
      await router.load()
      expect(router.state.location.pathname).toBe('/login')
      expect(preload).toHaveBeenCalledOnce()
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
    },
  )

  test('hydrates an error boundary without requiring its normal component chunk', async () => {
    const serverError = new Error('server beforeLoad failed')
    const serverBeforeLoad = vi.fn(() => {
      throw serverError
    })
    const serverRootRoute = new BaseRootRoute({})
    const serverAppRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/app',
      beforeLoad: serverBeforeLoad,
      errorComponent: () => null,
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverAppRoute]),
      history: createMemoryHistory({ initialEntries: ['/app'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    expect(serverBeforeLoad).toHaveBeenCalledTimes(1)
    expect(serverRouter.state.location.pathname).toBe('/app')
    expect(serverRouter.state.matches.map((match) => match.routeId)).toEqual([
      serverRootRoute.id,
      serverAppRoute.id,
    ])
    expect(serverRouter.state.matches.at(-1)).toMatchObject({
      status: 'error',
      error: serverError,
    })
    const transportedError = bootstrap.router?.matches.at(-1)?.e
    expect(transportedError).not.toBe(serverError)
    expect(transportedError).toMatchObject({
      name: serverError.name,
      message: serverError.message,
    })

    const normalChunkError = new Error('normal component chunk unavailable')
    const normalComponentPreload = vi.fn(() => Promise.reject(normalChunkError))
    const errorComponentPreload = vi.fn(() => Promise.resolve())
    const clientBeforeLoad = vi.fn(() => {
      throw new Error('client beforeLoad should not run')
    })
    const NormalComponent = Object.assign(() => null, {
      preload: normalComponentPreload,
    })
    const ErrorComponent = Object.assign(() => null, {
      preload: errorComponentPreload,
    })

    const rootRoute = new BaseRootRoute({})
    const appRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/app',
      beforeLoad: clientBeforeLoad,
      component: NormalComponent,
      errorComponent: ErrorComponent,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([appRoute]),
      history: createMemoryHistory({ initialEntries: ['/app'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await expect(hydrate(router)).resolves.toBeUndefined()

    const appMatch = router.state.matches.find(
      (match) => match.routeId === appRoute.id,
    )
    expect(appMatch?.status).toBe('error')
    expect(appMatch?.error).toBe(transportedError)
    expect(appMatch?.error).toMatchObject({
      name: serverError.name,
      message: serverError.message,
    })
    expect(router.state.location.pathname).toBe('/app')
    expect(router.state.resolvedLocation?.pathname).toBe('/app')
    expect(clientBeforeLoad).not.toHaveBeenCalled()
    expect(normalComponentPreload).not.toHaveBeenCalled()
    expect(errorComponentPreload).toHaveBeenCalledTimes(1)
  })

  test.each([
    { ssr: undefined, hydratedStatus: 'notFound', resolved: true },
    {
      ssr: 'data-only' as const,
      hydratedStatus: 'pending',
      resolved: false,
    },
  ])(
    'hydrates an ancestor notFound boundary with ssr=$ssr without loading an omitted descendant chunk',
    async ({ ssr, hydratedStatus, resolved }) => {
      const serverRootRoute = new BaseRootRoute({})
      const serverParentRoute = new BaseRoute({
        getParentRoute: () => serverRootRoute,
        path: '/parent',
        ssr,
        notFoundComponent: () => 'not found',
      })
      const serverChildLoader = vi.fn(() => {
        throw notFound({ routeId: serverParentRoute.id })
      })
      const serverChildRoute = new BaseRoute({
        getParentRoute: () => serverParentRoute,
        path: '/child',
        loader: serverChildLoader,
      })
      const serverRouter = createTestRouter({
        routeTree: serverRootRoute.addChildren([
          serverParentRoute.addChildren([serverChildRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: true,
      })

      const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

      expect(serverChildLoader).toHaveBeenCalledTimes(1)
      expect(serverRouter.state.matches.map((match) => match.routeId)).toEqual([
        serverRootRoute.id,
        serverParentRoute.id,
        serverChildRoute.id,
      ])
      expect(serverRouter.state.matches[1]?.status).toBe('notFound')
      expect(isNotFound(serverRouter.state.matches[1]?.error)).toBe(true)
      const childChunkError = new Error('omitted child chunk unavailable')
      const childComponentPreload = vi.fn(() => Promise.reject(childChunkError))
      const ChildComponent = Object.assign(() => null, {
        preload: childComponentPreload,
      })

      const rootRoute = new BaseRootRoute({})
      const parentRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        ssr,
        notFoundComponent: () => 'not found',
      })
      const childLoader = vi.fn(() => {
        throw new Error('client child loader should not run')
      })
      const childRoute = new BaseRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: childLoader,
        component: ChildComponent,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          parentRoute.addChildren([childRoute]),
        ]),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: false,
      })
      mockWindow.$_TSR = bootstrap

      await expect(hydrate(router)).resolves.toBeUndefined()

      expect(router.state.matches.map((match) => match.routeId)).toEqual([
        rootRoute.id,
        parentRoute.id,
        childRoute.id,
      ])
      expect(router.state.matches[1]?.status).toBe(hydratedStatus)
      expect(isNotFound(router.state.matches[1]?.error)).toBe(true)
      expect(router.state.matches[2]?.status).toBe('pending')
      expect(router.state.location.pathname).toBe('/parent/child')
      expect(router.state.resolvedLocation?.pathname).toBe(
        resolved ? '/parent/child' : undefined,
      )
      expect(childComponentPreload).not.toHaveBeenCalled()
      expect(childLoader).not.toHaveBeenCalled()

      if (ssr === 'data-only') {
        await router.load()

        expect(router.state.resolvedLocation?.pathname).toBe('/parent/child')
        expect(router.state.matches[1]?.status).toBe('notFound')
        expect(isNotFound(router.state.matches[1]?.error)).toBe(true)
        expect(childComponentPreload).not.toHaveBeenCalled()
        expect(childLoader).not.toHaveBeenCalled()
      }
    },
  )
})
