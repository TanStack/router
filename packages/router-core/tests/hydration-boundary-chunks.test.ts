import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, isNotFound, notFound } from '../src'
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

  test('keeps a hydrated root notFound payload only on the same unmatched URL', async () => {
    const loader = vi.fn(() => {
      throw notFound({ data: 'missing post' })
    })
    const makeRouter = (isServer: boolean) =>
      createTestRouter({
        routeTree: new BaseRootRoute({ loader, shouldReload: false }),
        history: createMemoryHistory({ initialEntries: ['/missing'] }),
        isServer,
      })
    mockWindow.$_TSR = await dehydrateToBootstrap(
      makeRouter(true),
      testManifest,
    )
    const router = makeRouter(false)
    await hydrate(router)
    expect(router.state.matches[0]?.error).toMatchObject({
      data: 'missing post',
    })

    await router.load()
    expect(loader).toHaveBeenCalledOnce()
    expect(router.state.matches[0]?.error).toMatchObject({
      data: 'missing post',
    })

    await router.navigate({ to: '/other' })
    expect(loader).toHaveBeenCalledOnce()
    expect(router.state.matches[0]?._notFound).toBe(true)
    expect(router.state.matches[0]?.error).toBeUndefined()
  })

  const priorResults = ['none', 'undefined', 'value'] as const
  test.each(priorResults)('retries parent (prior: %s)', async (prior) => {
    const previous = prior === 'value' ? 'previous' : undefined
    let missingPost = prior === 'none'
    const loader = vi.fn(({ location }: { location: { pathname: string } }) => {
      if (missingPost && location.pathname === '/posts/missing') {
        throw notFound({ routeId: '/posts/missing' })
      }
      return missingPost ? 'loaded' : previous
    })
    const makeRouter = (isServer: boolean) => {
      const root = new BaseRootRoute({})
      const posts = new BaseRoute({
        getParentRoute: () => root,
        path: '/posts',
        loader,
        shouldReload: false,
      })
      const missing = new BaseRoute({
        getParentRoute: () => posts,
        path: 'missing',
      })
      const valid = new BaseRoute({
        getParentRoute: () => posts,
        path: 'valid',
      })
      return createTestRouter({
        routeTree: root.addChildren([posts.addChildren([missing, valid])]),
        history: createMemoryHistory({ initialEntries: ['/posts/missing'] }),
        defaultStaleReloadMode: 'blocking',
        isServer,
      })
    }
    const server = makeRouter(true)
    if (prior !== 'none') {
      await server.load()
      missingPost = true
      loader.mockClear()
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(server, testManifest)
    expect(server.state.matches[1]?.loaderData).toBe(previous)
    const router = makeRouter(false)
    await hydrate(router)
    expect(router.state.matches[2]?.status).toBe('notFound')
    expect(router.state.matches[1]?.loaderData).toBe(previous)
    expect('loaderData' in router.state.matches[1]!).toBe(prior !== 'none')
    expect(loader).toHaveBeenCalledOnce()

    await router.navigate({ to: '/posts/valid' })
    expect(loader).toHaveBeenCalledTimes(2)
    expect(router.state.matches[1]?.loaderData).toBe('loaded')
  })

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

  test('hydrates a bubbled ancestor _notFound boundary by preloading both parent component and notFoundComponent', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverParentRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/parent',
      loader: () => 'parent-ready',
      notFoundComponent: () => 'parent not found',
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverParentRoute,
      path: '/child',
      loader: () => {
        throw notFound()
      },
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverParentRoute.addChildren([serverChildRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    expect(serverRouter.state.matches[1]).toMatchObject({
      status: 'success',
      _notFound: true,
      loaderData: 'parent-ready',
    })

    const parentComponentPreload = vi.fn(() => Promise.resolve())
    const parentNotFoundPreload = vi.fn(() => Promise.resolve())
    const childComponentPreload = vi.fn(() =>
      Promise.reject(new Error('omitted child chunk')),
    )

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => 'unexpected',
      component: Object.assign(() => null, {
        preload: parentComponentPreload,
      }) as any,
      notFoundComponent: Object.assign(() => null, {
        preload: parentNotFoundPreload,
      }) as any,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      component: Object.assign(() => null, {
        preload: childComponentPreload,
      }) as any,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await expect(hydrate(router)).resolves.toBeUndefined()

    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      _notFound: true,
      loaderData: 'parent-ready',
    })
    expect(parentComponentPreload).toHaveBeenCalledTimes(1)
    expect(parentNotFoundPreload).toHaveBeenCalledTimes(1)
    expect(childComponentPreload).not.toHaveBeenCalled()
  })

  test('hydrates an ssr: false bubbled _notFound boundary by running its client loader before resolving', async () => {
    const serverParentLoader = vi.fn(() => 'server-unexpected')
    const serverRootRoute = new BaseRootRoute({})
    const serverParentRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/parent',
      ssr: false,
      loader: serverParentLoader,
      notFoundComponent: () => 'parent not found',
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverParentRoute,
      path: '/child',
      params: {
        parse: (): Record<string, string> => {
          throw notFound()
        },
      },
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverParentRoute.addChildren([serverChildRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    expect(serverParentLoader).not.toHaveBeenCalled()
    expect(serverRouter.state.matches[1]).toMatchObject({
      status: 'pending',
      ssr: false,
      _notFound: true,
    })

    const clientParentLoader = vi.fn(() => 'client-parent-data')
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      ssr: false,
      loader: clientParentLoader,
      notFoundComponent: () => 'parent not found',
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      params: {
        parse: (): Record<string, string> => {
          throw notFound()
        },
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)
    expect(router.state.matches[1]).toMatchObject({
      status: 'pending',
      ssr: false,
    })

    await router.load()
    expect(clientParentLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      _notFound: true,
      loaderData: 'client-parent-data',
    })
  })

  test('hydration handoff keeps a data-only bubbled _notFound boundary instead of relocating it to a deeper notFoundComponent', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverPostsRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/posts',
      ssr: 'data-only',
      loader: () => 'posts-ready',
      notFoundComponent: () => 'posts not found',
    })
    const serverPostRoute = new BaseRoute({
      getParentRoute: () => serverPostsRoute,
      path: '/$postId',
      loader: () => {
        throw notFound()
      },
    })
    const serverEditRoute = new BaseRoute({
      getParentRoute: () => serverPostRoute,
      path: '/edit',
      notFoundComponent: () => 'edit not found',
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverPostsRoute.addChildren([
          serverPostRoute.addChildren([serverEditRoute]),
        ]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/posts/1/edit'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    expect(serverRouter.state.matches[1]).toMatchObject({
      routeId: serverPostsRoute.id,
      status: 'success',
      _notFound: true,
      loaderData: 'posts-ready',
    })

    const clientPostLoader = vi.fn(() => {
      throw new Error('client child loader should not run')
    })
    const rootRoute = new BaseRootRoute({})
    const postsRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      ssr: 'data-only',
      loader: () => 'posts-client-unexpected',
      notFoundComponent: () => 'posts not found',
    })
    const postRoute = new BaseRoute({
      getParentRoute: () => postsRoute,
      path: '/$postId',
      loader: clientPostLoader,
    })
    const editRoute = new BaseRoute({
      getParentRoute: () => postRoute,
      path: '/edit',
      notFoundComponent: () => 'edit not found',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        postsRoute.addChildren([postRoute.addChildren([editRoute])]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/posts/1/edit'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)
    await router.load({ sync: true })

    expect(router.state.matches[1]).toMatchObject({
      routeId: postsRoute.id,
      status: 'success',
      _notFound: true,
      loaderData: 'posts-ready',
    })
    expect(router.state.matches[3]?._notFound).toBeFalsy()
    expect(clientPostLoader).not.toHaveBeenCalled()
  })

  test('hydration handoff still relocates a fuzzy global miss onto a deeper lazy notFoundComponent', async () => {
    const makeTree = () => {
      const rootRoute = new BaseRootRoute({
        notFoundComponent: () => 'root not found',
      })
      const aboutRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/about',
        loader: () => 'about-ready',
      }).lazy(() =>
        Promise.resolve({
          options: {
            notFoundComponent: () => 'about not found',
          },
        } as any),
      )
      return {
        rootRoute,
        aboutRoute,
        routeTree: rootRoute.addChildren([aboutRoute]),
      }
    }

    const serverTree = makeTree()
    const serverRouter = createTestRouter({
      routeTree: serverTree.routeTree,
      history: createMemoryHistory({ initialEntries: ['/about/xyz'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    expect(serverRouter.state.matches[1]).toMatchObject({
      routeId: serverTree.aboutRoute.id,
      status: 'success',
      _notFound: true,
    })

    const clientTree = makeTree()
    const clientRouter = createTestRouter({
      routeTree: clientTree.routeTree,
      history: createMemoryHistory({ initialEntries: ['/about/xyz'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(clientRouter)
    await clientRouter.load({ sync: true })

    expect(clientRouter.state.matches[0]?._notFound).toBeFalsy()
    expect(clientRouter.state.matches[1]).toMatchObject({
      routeId: clientTree.aboutRoute.id,
      status: 'success',
      _notFound: true,
      loaderData: 'about-ready',
    })
  })

  test.each([
    { childErrorComponent: undefined, shouldPreloadParent: false },
    { childErrorComponent: false as const, shouldPreloadParent: true },
  ])(
    'respects defaultErrorComponent and child errorComponent=$childErrorComponent when preloading ancestor errorComponent across client, server, and hydration',
    async ({ childErrorComponent, shouldPreloadParent }) => {
      const makeTree = (parentErrorPreload: ReturnType<typeof vi.fn>) => {
        const rootRoute = new BaseRootRoute({})
        const parentRoute = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/parent',
          errorComponent: Object.assign(() => null, {
            preload: parentErrorPreload,
          }) as any,
        })
        const childRoute = new BaseRoute({
          getParentRoute: () => parentRoute,
          path: '/child',
          errorComponent: childErrorComponent as any,
          loader: () => {
            throw new Error('child boom')
          },
        })
        return rootRoute.addChildren([parentRoute.addChildren([childRoute])])
      }

      // Client load
      const clientPreload = vi.fn(() => Promise.resolve())
      const clientRouter = createTestRouter({
        routeTree: makeTree(clientPreload),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        ...({ defaultErrorComponent: () => null } as any),
      })
      await clientRouter.load()
      expect(clientPreload).toHaveBeenCalledTimes(shouldPreloadParent ? 1 : 0)

      // Server load + hydration
      const serverPreload = vi.fn(() => Promise.resolve())
      const serverRouter = createTestRouter({
        routeTree: makeTree(serverPreload),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: true,
        ...({ defaultErrorComponent: () => null } as any),
      })
      const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
      expect(serverPreload).toHaveBeenCalledTimes(shouldPreloadParent ? 1 : 0)

      const hydratePreload = vi.fn(() => Promise.resolve())
      const hydrateRouter = createTestRouter({
        routeTree: makeTree(hydratePreload),
        history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        isServer: false,
        ...({ defaultErrorComponent: () => null } as any),
      })
      mockWindow.$_TSR = bootstrap
      await hydrate(hydrateRouter)
      expect(hydratePreload).toHaveBeenCalledTimes(shouldPreloadParent ? 1 : 0)
    },
  )

  test('hydrates a child error boundary by preloading catching ancestor lazy errorComponent', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverParentRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/parent',
      errorComponent: () => 'parent error',
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverParentRoute,
      path: '/child',
      loader: () => {
        throw new Error('child failed')
      },
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverParentRoute.addChildren([serverChildRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    const parentErrorPreload = vi.fn(() => Promise.resolve())
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      errorComponent: Object.assign(() => null, {
        preload: parentErrorPreload,
      }) as any,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await expect(hydrate(router)).resolves.toBeUndefined()

    expect(parentErrorPreload).toHaveBeenCalledTimes(1)
    expect(router.state.matches[2]?.status).toBe('error')
  })
})
