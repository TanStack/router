// @module-tag process
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest'
import { createBrowserHistory, createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  _getAssetMatches,
  _getRenderedMatches,
  createControlledPromise,
  createSerializationAdapter,
  notFound,
  redirect,
} from '../src'
import { hydrate } from '../src/ssr/client'
import { dehydrateSsrMatchId } from '../src/ssr/ssr-match-id'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { AnyRouteMatch, LocationRewrite } from '../src'
import type { DehydratedRouter, TsrSsrGlobal } from '../src/ssr/types'
import type { ServerManifest } from '../src/manifest'

const testManifest: ServerManifest = { routes: {} }
const browserWindow = window

function installHydrationPayload(
  mockWindow: { $_TSR?: TsrSsrGlobal },
  matches: DehydratedRouter['matches'],
) {
  mockWindow.$_TSR = {
    router: {
      manifest: testManifest,
      dehydratedData: {},
      matches,
    },
    h() {},
    e() {},
    c() {},
    p() {},
    buffer: [],
  }
}

describe('public hydration contracts', () => {
  let mockWindow: { $_TSR?: TsrSsrGlobal }

  beforeEach(() => {
    mockWindow = {}
    vi.stubGlobal('window', mockWindow)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  test('starts head and scripts together and swallows a head failure', async () => {
    const error = new Error('head failed')
    const headGate = createControlledPromise<void>()
    const head = vi.fn(async () => {
      await headGate
      throw error
    })
    const scripts = vi.fn(() => [
      { children: 'window.hydrationScriptRan = true' },
    ])
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      head,
      scripts,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    const hydration = hydrate(router)
    await vi.waitFor(() => {
      expect(head).toHaveBeenCalledTimes(1)
      expect(scripts).toHaveBeenCalledTimes(1)
    })

    headGate.resolve()
    await expect(hydration).resolves.toBeUndefined()

    expect(consoleError).toHaveBeenCalledWith(error)
    expect(router.state.resolvedLocation?.pathname).toBe('/page')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
    })
  })

  test('adopts a shorter selective-SSR prefix ending at a pending client-only match', async () => {
    const serverLoader = vi.fn(() => 'server data')
    const serverRootRoute = new BaseRootRoute({})
    const serverClientOnlyRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/client-only',
      ssr: false,
      loader: serverLoader,
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverClientOnlyRoute,
      path: '/child',
      ssr: true,
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverClientOnlyRoute.addChildren([serverChildRoute]),
      ]),
      history: createMemoryHistory({
        initialEntries: ['/client-only/child'],
      }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    expect(bootstrap.router?.matches).toHaveLength(2)
    expect(bootstrap.router?.matches.at(-1)).toMatchObject({
      s: 'pending',
      ssr: false,
    })
    expect(serverLoader).not.toHaveBeenCalled()

    const routeContext = vi.fn(() => ({ routeContext: true }))
    const beforeLoad = vi.fn(() => ({ clientContext: true }))
    const loader = vi.fn(
      ({ context }) => context.clientContext && context.routeContext,
    )
    const rootRoute = new BaseRootRoute({})
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/client-only',
      ssr: false,
      context: routeContext,
      beforeLoad,
      loader,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => clientOnlyRoute,
      path: '/child',
      ssr: true,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        clientOnlyRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({
        initialEntries: ['/client-only/child'],
      }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)

    expect(router.state.matches.map((match) => match.routeId)).toEqual([
      rootRoute.id,
      clientOnlyRoute.id,
      childRoute.id,
    ])
    expect(router.state.matches.slice(1)).toMatchObject([
      { routeId: clientOnlyRoute.id, status: 'pending', ssr: false },
      { routeId: childRoute.id, ssr: true },
    ])
    expect(router.state.resolvedLocation).toBeUndefined()
    expect(router.state.matches[1]?.context).toEqual({ routeContext: true })
    expect(routeContext).toHaveBeenCalledTimes(1)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()

    await router.load()

    expect(beforeLoad).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(routeContext).toHaveBeenCalledTimes(1)
    expect(router.state.matches[1]).toMatchObject({
      routeId: clientOnlyRoute.id,
      status: 'success',
      loaderData: true,
    })
    expect(router.state.resolvedLocation?.href).toBe('/client-only/child')
  })

  test('the loader of a client-only page gets the layout of the document as its parent', async () => {
    const create = (isServer: boolean) => {
      const seen = vi.fn()
      const root = new BaseRootRoute({})
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/layout',
        loader: () => (isServer ? 'server data' : 'client data'),
      })
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/page',
        ssr: false,
        loader: async ({ parentMatchPromise }) =>
          seen(await parentMatchPromise),
      })
      const router = createTestRouter({
        routeTree: root.addChildren([layout.addChildren([page])]),
        history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
        isServer,
      })
      return { router, seen }
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(
      create(true).router,
      testManifest,
    )
    const { router, seen } = create(false)

    await hydrate(router)
    await router.load()

    expect(seen).toHaveBeenCalledOnce()
    expect(seen.mock.calls[0]![0]).toMatchObject({
      routeId: '/layout',
      loaderData: 'server data',
    })
  })

  test('a client-only root computes its route context once', async () => {
    const create = (isServer: boolean) => {
      const routeContext = vi.fn(() => ({ routeContext: true }))
      const loader = vi.fn(({ context }) => context.routeContext)
      const root = new BaseRootRoute({
        ssr: false,
        context: routeContext,
        loader,
      })
      const router = createTestRouter({
        routeTree: root,
        history: createMemoryHistory({ initialEntries: ['/'] }),
        isServer,
      })
      return { router, routeContext, loader }
    }
    mockWindow.$_TSR = await dehydrateToBootstrap(
      create(true).router,
      testManifest,
    )
    const { router, routeContext, loader } = create(false)

    await hydrate(router)

    expect(router.state.matches[0]).toMatchObject({
      status: 'pending',
      ssr: false,
    })
    expect(routeContext).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()

    await router.load()

    expect(routeContext).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(router.state.matches[0]).toMatchObject({
      status: 'success',
      loaderData: true,
    })
  })

  const splitPage = Object.assign(() => null, { preload: async () => {} })
  test.each<
    [
      name: string,
      root: Record<string, unknown>,
      layout: Record<string, unknown>,
      assets: Array<string>,
    ]
  >([
    [
      'a client-only root without work',
      { ssr: false },
      {},
      ['__root__', '/layout', '/layout/page'],
    ],
    [
      'a client-only root above a layout with split code',
      { ssr: false },
      { component: splitPage },
      ['__root__', '/layout'],
    ],
    [
      'a client-only root with a loader',
      { ssr: false, loader: () => 'data' },
      {},
      ['__root__'],
    ],
    [
      'a client-only layout below a data-only root',
      { ssr: 'data-only' },
      { ssr: false },
      ['__root__', '/layout', '/layout/page'],
    ],
  ])(
    'the hydrated page has the assets of the document: %s',
    async (_name, rootOptions, layoutOptions, expected) => {
      const create = (isServer: boolean) => {
        const rootRoute = new BaseRootRoute(rootOptions as {})
        const layoutRoute = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/layout',
          ...(layoutOptions as {}),
        })
        const pageRoute = new BaseRoute({
          getParentRoute: () => layoutRoute,
          path: '/page',
          component: splitPage,
        } as any)
        return createTestRouter({
          routeTree: rootRoute.addChildren([
            layoutRoute.addChildren([pageRoute]),
          ]),
          history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
          isServer,
        })
      }
      const assets = (router: ReturnType<typeof create>) =>
        _getAssetMatches(router.stores.published.get()).map(
          (match) => match.routeId,
        )
      const serverRouter = create(true)
      mockWindow.$_TSR = await dehydrateToBootstrap(serverRouter, testManifest)
      expect(assets(serverRouter)).toEqual(expected)

      const router = create(false)
      await hydrate(router)
      expect(assets(router)).toEqual(expected)
    },
  )

  test('matches created after hydration keep the SSR decision the server made for their route', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverPostRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/posts/$postId',
      ssr: false,
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverPostRoute]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    // A Start client build removes the `ssr` option from its routes.
    const rootRoute = new BaseRootRoute({})
    const postRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts/$postId',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([postRoute]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)
    await router.load()
    expect(router.state.matches[1]).toMatchObject({
      pathname: '/posts/1',
      status: 'success',
      ssr: false,
    })

    await router.navigate({ to: '/posts/$postId', params: { postId: '2' } })
    expect(router.state.matches[1]).toMatchObject({
      pathname: '/posts/2',
      status: 'success',
      ssr: false,
    })
  })

  test('selective SSR exposes the complete accepted lane to route context and head hooks', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverClientOnlyRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/client-only',
      ssr: false,
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverClientOnlyRoute,
      path: '/child',
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([
        serverClientOnlyRoute.addChildren([serverChildRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/client-only/child'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    const contextLanes: Array<Array<string>> = []
    const headLanes: Array<Array<string>> = []
    const rootRoute = new BaseRootRoute({
      context: ({ matches }) => {
        contextLanes.push(matches.map((match) => match.routeId))
        return { hydrated: true }
      },
      head: ({ matches }) => {
        headLanes.push(matches.map((match) => match.routeId))
        return {
          meta: [
            {
              title: String(matches[1]?.loaderData),
            },
          ],
        }
      },
    })
    const clientOnlyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/client-only',
      ssr: false,
      loader: () => 'client data',
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => clientOnlyRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        clientOnlyRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/client-only/child'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)

    const fullLane = [rootRoute.id, clientOnlyRoute.id, childRoute.id]
    expect(contextLanes).toEqual([fullLane])
    expect(headLanes).toEqual([fullLane])
    expect(router.state.matches.map((match) => match.routeId)).toEqual(fullLane)
    expect(router.state.matches[0]?.context).toMatchObject({ hydrated: true })
    expect(router.state.matches[0]?.meta).toEqual([{ title: 'undefined' }])

    await router.load()

    expect(router.state.matches[0]?.meta).toEqual([{ title: 'client data' }])
  })

  test('shell hydration exposes the complete accepted lane to route context and head hooks', async () => {
    const contextLanes: Array<Array<string>> = []
    const headLanes: Array<Array<string>> = []
    const rootRoute = new BaseRootRoute({
      context: ({ matches }) => {
        contextLanes.push(matches.map((match) => match.routeId))
        return { hydrated: true }
      },
      head: ({ matches }) => {
        headLanes.push(matches.map((match) => match.routeId))
        return { meta: [{ title: 'Shell hydration' }] }
      },
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      ssr: false,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([childRoute]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
    ])

    await hydrate(router)

    const fullLane = [rootRoute.id, childRoute.id]
    expect(contextLanes).toEqual([fullLane])
    expect(headLanes).toEqual([fullLane])
    expect(router.state.matches.map((match) => match.routeId)).toEqual(fullLane)
    expect(router.state.matches[0]?.context).toMatchObject({ hydrated: true })
    expect(router.state.matches[0]?.meta).toEqual([
      { title: 'Shell hydration' },
    ])
  })

  test('terminal hydration exposes the full structural lane to route context and head hooks', async () => {
    const contextLanes: Array<Array<string>> = []
    const headLanes: Array<Array<string>> = []
    const observeContext = ({ matches }: { matches: Array<AnyRouteMatch> }) => {
      contextLanes.push(matches.map((match) => match.routeId))
      return {}
    }
    const observeHead = ({ matches }: { matches: Array<AnyRouteMatch> }) => {
      headLanes.push(matches.map((match) => match.routeId))
      return { meta: [{ title: 'Terminal hydration' }] }
    }
    const rootRoute = new BaseRootRoute({
      context: observeContext,
      head: observeHead,
    })
    const boundaryRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/app',
      context: observeContext,
      head: observeHead,
      errorComponent: () => 'App error',
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => boundaryRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        boundaryRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/app/child'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'error',
        e: new Error('App failed on the server'),
        ssr: true,
        u: Date.now(),
      },
    ])

    await hydrate(router)

    const fullLane = [rootRoute.id, boundaryRoute.id, childRoute.id]
    expect(contextLanes).toEqual([fullLane, fullLane])
    expect(headLanes).toEqual([fullLane, fullLane])
    expect(router.state.matches.map((match) => match.routeId)).toEqual(fullLane)
    expect(router.state.matches[1]).toMatchObject({
      routeId: boundaryRoute.id,
      status: 'error',
    })
    expect(router.state.matches[2]?.status).toBe('success')
  })

  test('retries a terminal lane after ancestor context reconstruction fails', async () => {
    const serverError = new Error('Server boundary failed')
    const clientError = new Error('Client boundary failed')
    const contextError = new Error('Root context failed during hydration')
    const context = vi
      .fn<() => { clientContext: true }>()
      .mockImplementationOnce(() => {
        throw contextError
      })
      .mockReturnValue({ clientContext: true })
    const beforeLoad = vi.fn(() => {
      throw clientError
    })
    const rootRoute = new BaseRootRoute({ context })
    const boundaryRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/app',
      beforeLoad,
      errorComponent: () => 'App error',
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => boundaryRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        boundaryRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/app/child'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'error',
        e: serverError,
        ssr: true,
        u: Date.now(),
      },
    ])

    await hydrate(router)

    expect(context).toHaveBeenCalledTimes(1)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(router.state.resolvedLocation).toBeUndefined()
    expect(router.state.matches.map((match) => match.routeId)).toEqual([
      rootRoute.id,
      boundaryRoute.id,
      childRoute.id,
    ])

    await router.load()

    expect(context).toHaveBeenCalledTimes(2)
    expect(beforeLoad).toHaveBeenCalledTimes(1)
    expect(router.state.resolvedLocation?.href).toBe('/app/child')
    expect(router.state.matches[0]?.context).toMatchObject({
      clientContext: true,
    })
    expect(router.state.matches[1]).toMatchObject({
      status: 'error',
      error: clientError,
    })
  })

  test.each(['error', 'notFound'])(
    'loads the outlet of a layout again after an ancestor context failed (server %s)',
    async (kind) => {
      const context = vi
        .fn<() => { clientContext: true }>()
        .mockImplementationOnce(() => {
          throw new Error('Root context failed during hydration')
        })
        .mockReturnValue({ clientContext: true })
      const createRouteTree = (isServer: boolean) => {
        const rootRoute = new BaseRootRoute({
          context: isServer ? undefined : context,
        })
        const layoutRoute = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/app',
          loader: () => 'layout data',
          errorComponent: () => 'App error',
          notFoundComponent: () => 'App not found',
        })
        const pageRoute = new BaseRoute({
          getParentRoute: () => layoutRoute,
          path: '/page',
          loader: () => {
            if (isServer) {
              throw kind === 'error' ? new Error('Server failed') : notFound()
            }
            return 'page data'
          },
        })
        return rootRoute.addChildren([layoutRoute.addChildren([pageRoute])])
      }
      const createRouter = (isServer: boolean) =>
        createTestRouter({
          routeTree: createRouteTree(isServer),
          history: createMemoryHistory({ initialEntries: ['/app/page'] }),
          isServer,
        })
      mockWindow.$_TSR = await dehydrateToBootstrap(
        createRouter(true),
        testManifest,
      )
      const router = createRouter(false)

      await hydrate(router)
      expect(router.state.resolvedLocation).toBeUndefined()
      await router.load()

      expect(context).toHaveBeenCalledTimes(2)
      expect(router.state.matches[1]).toMatchObject({
        status: 'success',
        loaderData: 'layout data',
        error: undefined,
      })
      expect(router.state.matches[2]).toMatchObject({
        status: 'success',
        loaderData: 'page data',
        context: { clientContext: true },
      })
    },
  )

  test('does not repeat data-only assets during client continuation', async () => {
    const serverRootRoute = new BaseRootRoute({})
    const serverPageRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/page',
      ssr: 'data-only',
      loader: () => 'server data',
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverPageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)

    const head = vi.fn(({ loaderData }) => ({
      meta: [{ title: String(loaderData) }],
    }))
    const scripts = vi.fn(({ loaderData }) => [
      { children: `window.pageData = ${JSON.stringify(loaderData)}` },
    ])
    const loader = vi.fn(() => 'client data')
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: 'data-only',
      loader,
      head,
      scripts,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'pending',
      loaderData: 'server data',
      meta: [{ title: 'server data' }],
      scripts: [{ children: 'window.pageData = "server data"' }],
    })
    expect(head).toHaveBeenCalledTimes(1)
    expect(scripts).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.resolvedLocation?.pathname).toBe('/page')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
      loaderData: 'server data',
      meta: [{ title: 'server data' }],
      scripts: [{ children: 'window.pageData = "server data"' }],
    })
    expect(head).toHaveBeenCalledTimes(1)
    expect(scripts).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()
  })

  test('adopts the complete nested data-only server prefix', async () => {
    const serverParentBeforeLoad = vi.fn(() => ({ source: 'server' }))
    const serverParentLoader = vi.fn(() => 'server parent')
    const serverChildBeforeLoad = vi.fn()
    const serverChildLoader = vi.fn(() => 'server child')
    const serverRootRoute = new BaseRootRoute({})
    const serverParentRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/parent',
      ssr: 'data-only',
      beforeLoad: serverParentBeforeLoad,
      loader: serverParentLoader,
    })
    const serverChildRoute = new BaseRoute({
      getParentRoute: () => serverParentRoute,
      path: '/child',
      beforeLoad: serverChildBeforeLoad,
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

    expect(serverParentBeforeLoad).toHaveBeenCalledTimes(1)
    expect(serverChildBeforeLoad).toHaveBeenCalledTimes(1)
    expect(serverParentLoader).toHaveBeenCalledTimes(1)
    expect(serverChildLoader).toHaveBeenCalledTimes(1)

    const parentBeforeLoad = vi.fn(() => ({ source: 'client' }))
    const parentLoader = vi.fn(() => 'client parent')
    const childBeforeLoad = vi.fn()
    const childLoader = vi.fn(() => 'client child')
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      ssr: 'data-only',
      beforeLoad: parentBeforeLoad,
      loader: parentLoader,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      beforeLoad: childBeforeLoad,
      loader: childLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)

    expect(router.state.matches[1]).toMatchObject({
      routeId: parentRoute.id,
      status: 'pending',
      loaderData: 'server parent',
    })
    expect(router.state.matches[2]).toMatchObject({
      routeId: childRoute.id,
      status: 'success',
      loaderData: 'server child',
    })
    expect(parentBeforeLoad).not.toHaveBeenCalled()
    expect(childBeforeLoad).not.toHaveBeenCalled()
    expect(parentLoader).not.toHaveBeenCalled()
    expect(childLoader).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.resolvedLocation?.pathname).toBe('/parent/child')
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      context: { source: 'server' },
      loaderData: 'server parent',
    })
    expect(router.state.matches[2]).toMatchObject({
      status: 'success',
      loaderData: 'server child',
    })
    expect(parentBeforeLoad).not.toHaveBeenCalled()
    expect(childBeforeLoad).not.toHaveBeenCalled()
    expect(parentLoader).not.toHaveBeenCalled()
    expect(childLoader).not.toHaveBeenCalled()
  })

  test('keeps an ssr-false route-context error authoritative', async () => {
    const serverError = new Error('server route context failed')
    const serverRootRoute = new BaseRootRoute({})
    const serverPageRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/page',
      ssr: false,
      context: () => {
        throw serverError
      },
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverPageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    const transportedError = bootstrap.router?.matches.at(-1)?.e

    expect(transportedError).toMatchObject({
      name: serverError.name,
      message: serverError.message,
    })

    const context = vi.fn(() => ({ source: 'client' }))
    const beforeLoad = vi.fn()
    const loader = vi.fn()
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      context,
      beforeLoad,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await hydrate(router)

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'pending',
      error: transportedError,
    })
    expect(context).toHaveBeenCalledTimes(1)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'error',
      error: transportedError,
    })
    expect(context).toHaveBeenCalledTimes(1)
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()
  })

  test.each(['error', 'notFound'])(
    'a layout that shows the %s of its page reports a context that fails in the browser',
    async (failure) => {
      const contextError = new Error('client context failed')
      const onError = vi.fn()
      const create = (isServer: boolean) => {
        const rootRoute = new BaseRootRoute({})
        const layoutRoute = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/layout',
          // For example a browser that blocks the storage API.
          context: () => {
            if (!isServer) {
              throw contextError
            }
            return { user: 'Ada' }
          },
          onError,
          errorComponent: () => 'Layout error',
          notFoundComponent: () => 'Layout not found',
        })
        const pageRoute = new BaseRoute({
          getParentRoute: () => layoutRoute,
          path: '/page',
          loader: () => {
            throw failure === 'error' ? new Error('page failed') : notFound()
          },
        })
        return createTestRouter({
          routeTree: rootRoute.addChildren([
            layoutRoute.addChildren([pageRoute]),
          ]),
          history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
          isServer,
        })
      }
      mockWindow.$_TSR = await dehydrateToBootstrap(create(true), testManifest)
      expect(onError).not.toHaveBeenCalled()
      const router = create(false)

      await hydrate(router)
      // The provider only loads a location that is not resolved yet.
      expect(router.state.resolvedLocation).toBeUndefined()
      await router.load()

      expect(onError.mock.calls).toEqual([[contextError]])
      expect(router.state.matches[1]).toMatchObject({
        status: 'error',
        error: contextError,
      })
    },
  )

  test('aborts the hydrated route context generation when the route is later left', async () => {
    const capturedSignals: Array<AbortSignal> = []
    const rootRoute = new BaseRootRoute({})
    const oldRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/old',
      context: ({ abortController }) => {
        capturedSignals.push(abortController.signal)
        return { hydrated: true }
      },
    })
    const newRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/new',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([oldRoute, newRoute]),
      history: createMemoryHistory({ initialEntries: ['/old'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    const hydratedSignal = capturedSignals.at(-1)!
    await router.load()
    const reloadedSignal = router.state.matches.find(
      (match) => match.routeId === oldRoute.id,
    )!.abortController.signal
    expect(hydratedSignal.aborted).toBe(true)
    expect(reloadedSignal).not.toBe(hydratedSignal)
    expect(reloadedSignal.aborted).toBe(false)

    await router.navigate({ to: '/new' })

    expect(reloadedSignal.aborted).toBe(true)
    expect(router.state.resolvedLocation?.pathname).toBe('/new')
  })

  test('keeps hydrated route context alive when the initial load is synchronously superseded', async () => {
    let capturedSignal: AbortSignal | undefined
    const beforeLoadGate = createControlledPromise<void>()
    const rootRoute = new BaseRootRoute({
      context: ({ abortController }) => {
        capturedSignal = abortController.signal
        return { hydrated: true }
      },
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      beforeLoad: async () => {
        await beforeLoadGate
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match, index) => ({
        i: dehydrateSsrMatchId(match.id),
        s: index ? ('pending' as const) : ('success' as const),
        ssr: index ? false : true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    expect(router.state.resolvedLocation).toBeUndefined()
    let winningLoad: Promise<void> | undefined
    const unsubscribe = router.subscribe('onBeforeNavigate', () => {
      unsubscribe()
      winningLoad = router.load()
    })

    const supersededLoad = router.load()
    await vi.waitFor(() => {
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: pageRoute.id,
        status: 'pending',
      })
    })
    expect(router.state.matches.at(-1)!.abortController.signal.aborted).toBe(
      false,
    )

    beforeLoadGate.resolve()
    await supersededLoad
    await winningLoad

    expect(capturedSignal?.aborted).toBe(false)
    expect(router.state.resolvedLocation?.pathname).toBe('/page')
  })

  test('does not hand transported context to a reentrant navigation for another location', async () => {
    const rootBeforeLoad = vi.fn(() => ({ source: 'client' }))
    const newLoader = vi.fn(
      ({ context }: { context: { source?: string } }) => context.source,
    )
    const rootRoute = new BaseRootRoute({ beforeLoad: rootBeforeLoad })
    const oldRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/old',
      ssr: false,
    })
    const newRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/new',
      loader: newLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([oldRoute, newRoute]),
      history: createMemoryHistory({ initialEntries: ['/old'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { source: 'server old' },
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    let winningNavigation: Promise<void> | undefined
    const unsubscribe = router.subscribe('onBeforeNavigate', () => {
      unsubscribe()
      winningNavigation = router.navigate({ to: '/new' })
    })

    await router.load()
    await winningNavigation

    expect(router.state.resolvedLocation?.pathname).toBe('/new')
    expect(rootBeforeLoad).toHaveBeenCalledTimes(1)
    expect(newLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches.at(-1)?.loaderData).toBe('client')
  })

  test('keeps the data of the server when another history entry is loaded first', async () => {
    const guard = vi.fn()
    const loader = vi.fn(() => 'client data')
    const rootRoute = new BaseRootRoute({ beforeLoad: guard })
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/layout',
      loader,
      staleTime: Infinity,
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/page',
      ssr: false,
      loader: () => 'page data',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
      history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      (['success', 'success', 'pending'] as const).map((status, index) => ({
        i: dehydrateSsrMatchId(matches[index]!.id),
        s: status,
        l: index === 1 ? 'server data' : undefined,
        ssr: status === 'success',
        u: Date.now(),
      })),
    )

    await hydrate(router)
    router.history.replace('/layout/page', { changed: true } as any)
    await router.load()

    expect(guard).toHaveBeenCalledTimes(1)
    expect(loader).not.toHaveBeenCalled()
    expect(router.state.matches.map((match) => match.loaderData)).toEqual([
      undefined,
      'server data',
      'page data',
    ])
  })

  test('leaving a page of the server aborts the controller of its match', async () => {
    const rootRoute = new BaseRootRoute({})
    const oldRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/old',
    })
    const newRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/new',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([oldRoute, newRoute]),
      history: createMemoryHistory({ initialEntries: ['/old'] }),
    })
    installHydrationPayload(
      mockWindow,
      router.matchRoutes(router.stores.location.get()).map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    const { signal } = router.state.matches.at(-1)!.abortController
    expect(signal.aborted).toBe(false)

    await router.navigate({ to: '/new' })
    expect(signal.aborted).toBe(true)
  })

  test('a page is restored with the history entry that is open by then', async () => {
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })
    installHydrationPayload(
      mockWindow,
      router.matchRoutes(router.stores.location.get()).map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )
    // Like a click on a plain link to a heading while the scripts still load.
    router.history.push('/page#details')

    await hydrate(router)
    expect(router.state.location.hash).toBe('details')
    expect(router.state.resolvedLocation?.hash).toBe('details')
  })

  test.each([
    { name: 'the context of the router', context: { theme: 'dark' } },
    { name: 'an empty object', context: undefined },
  ])('the root is restored with $name', async ({ context }) => {
    const rootContext = vi.fn()
    const rootRoute = new BaseRootRoute({ context: rootContext })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      context,
    })
    installHydrationPayload(
      mockWindow,
      router.matchRoutes(router.stores.location.get()).map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    expect(rootContext).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ context: context ?? {} }),
    )
    expect(router.state.matches.at(-1)?.context).toEqual(context ?? {})
  })

  test('the head of a restored page gets the nonce of the document', async () => {
    const meta = document.createElement('meta')
    meta.setAttribute('property', 'csp-nonce')
    meta.content = 'abc'
    document.head.append(meta)
    onTestFinished(() => meta.remove())
    const head = vi.fn()
    const rootRoute = new BaseRootRoute({ head })
    const router = createTestRouter({
      routeTree: rootRoute,
      history: createMemoryHistory(),
    })
    installHydrationPayload(
      mockWindow,
      router.matchRoutes(router.stores.location.get()).map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    expect(head).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ssr: { nonce: 'abc' } }),
    )
  })

  test('a restored page has the tags of its asynchronous head at once', async () => {
    const meta = [{ title: 'Page' }]
    const rootRoute = new BaseRootRoute({
      head: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        return { meta }
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute,
      history: createMemoryHistory(),
    })
    installHydrationPayload(
      mockWindow,
      router.matchRoutes(router.stores.location.get()).map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    expect(router.state.matches[0]!.meta).toEqual(meta)
  })

  test('a not-found view in a route file keeps its layout', async () => {
    const createTree = (fileView: unknown, view?: () => null) => {
      const root = new BaseRootRoute({ notFoundComponent: () => null })
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/layout',
        notFoundComponent: view,
      })
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/page',
      })
      if (!view) {
        layout.lazy(
          async (): Promise<any> => ({
            options: { notFoundComponent: fileView },
          }),
        )
      }
      return root.addChildren([layout.addChildren([page])])
    }
    const view = () => null
    const history = () =>
      createMemoryHistory({ initialEntries: ['/layout/missing'] })
    mockWindow.$_TSR = await dehydrateToBootstrap(
      createTestRouter({
        routeTree: createTree(undefined, view),
        history: history(),
        isServer: true,
      }),
      testManifest,
    )
    const router = createTestRouter({
      routeTree: createTree(view),
      history: history(),
    })

    await hydrate(router)
    expect(
      _getRenderedMatches(router.state.matches).map((match) => match.routeId),
    ).toEqual(['__root__', '/layout'])
  })

  test('scripts that arrive after the hydration began run at once', async () => {
    const adapter = createSerializationAdapter({
      key: 'date',
      test: (value): value is Date => value instanceof Date,
      toSerializable: (value) => value.getTime(),
      fromSerializable: (value) => new Date(value),
    })
    const createRouter = (isServer: boolean) => {
      const router = createTestRouter({
        routeTree: new BaseRootRoute({}),
        history: createMemoryHistory(),
        isServer,
      })
      router.options.serializationAdapters = [adapter]
      return router
    }
    const bootstrap = await dehydrateToBootstrap(
      createRouter(true),
      testManifest,
    )
    mockWindow.$_TSR = bootstrap
    const early = vi.fn()
    bootstrap.p(early)
    expect(early).not.toHaveBeenCalled()

    await hydrate(createRouter(false))
    expect(early).toHaveBeenCalledOnce()
    const late = vi.fn()
    bootstrap.p(late)
    expect(late).toHaveBeenCalledOnce()
  })

  test('data that the server loaded a while ago is stale', async () => {
    const loader = vi.fn(() => 'client data')
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader,
      staleTime: 10_000,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        l: 'server data',
        ssr: true,
        // For example a document that a CDN kept for a minute.
        u: Date.now() - 60_000,
      })),
    )

    await hydrate(router)
    expect(router.state.matches.at(-1)?.loaderData).toBe('server data')
    expect(loader).not.toHaveBeenCalled()

    // Another visit of the page loads its stale data again.
    await router.navigate({ to: '/page' })
    await vi.waitFor(() => {
      expect(router.state.matches.at(-1)?.loaderData).toBe('client data')
    })
    expect(loader).toHaveBeenCalledTimes(1)
  })

  test('route context gets the loader deps of its match', async () => {
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      validateSearch: (search: { offset?: number }) => ({
        offset: search.offset ?? 0,
      }),
      loaderDeps: ({ search }) => ({ offset: search.offset }),
      context: ({ deps }) => ({ first: deps.offset + 1 }),
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page?offset=20'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)

    expect(router.state.matches.at(-1)).toMatchObject({
      status: 'success',
      context: { first: 21 },
    })
  })

  test('does not hand transported context to a reentrant history-state change', async () => {
    const rootBeforeLoad = vi.fn(({ location }: { location: any }) => ({
      auth: location.state.auth,
    }))
    const pageLoader = vi.fn(
      ({ context }: { context: { auth?: string } }) => context.auth,
    )
    const rootRoute = new BaseRootRoute({ beforeLoad: rootBeforeLoad })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      loader: pageLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { auth: 'server old' },
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    let winningNavigation: Promise<void> | undefined
    const unsubscribe = router.subscribe('onBeforeNavigate', () => {
      unsubscribe()
      winningNavigation = router.navigate({
        to: '/page',
        state: { auth: 'client new' } as any,
      })
    })

    await router.load()
    await winningNavigation

    expect(router.state.resolvedLocation?.pathname).toBe('/page')
    expect(rootBeforeLoad).toHaveBeenCalledTimes(1)
    expect(pageLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches.at(-1)?.loaderData).toBe('client new')
  })

  test('does not hand transported context to a replaced public URL generation', async () => {
    vi.spyOn(browserWindow, 'scrollTo').mockImplementation(() => undefined)
    browserWindow.history.replaceState({}, '', '/public-a')
    const history = createBrowserHistory({ window: browserWindow })
    const rewrite: LocationRewrite = {
      input: ({ url }) => {
        if (url.pathname === '/public-a' || url.pathname === '/public-b') {
          url.pathname = '/internal'
        }
        return url
      },
      output: ({ url }) => url,
    }
    const beforeLoad = vi.fn(({ location }: { location: any }) => ({
      publicHref: location.publicHref,
    }))
    const loader = vi.fn(
      ({ context: routeContext }: { context: { publicHref: string } }) =>
        routeContext.publicHref,
    )
    const rootRoute = new BaseRootRoute({ beforeLoad })
    const internalRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/internal',
      ssr: false,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([internalRoute]),
      history,
      rewrite,
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { publicHref: '/public-a' },
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])
    onTestFinished(() => {
      history.destroy()
      browserWindow.history.replaceState({}, '', '/')
    })

    await hydrate(router)
    browserWindow.history.replaceState(
      browserWindow.history.state,
      '',
      '/public-b',
    )

    await router.load()

    expect(
      beforeLoad.mock.calls.map(([options]) => options.location.publicHref),
    ).toEqual(['/public-b'])
    expect(loader).toHaveBeenCalledTimes(1)
    expect(router.state.matches.at(-1)?.loaderData).toBe('/public-b')
  })

  test('keeps a hydration handoff when a provider initializes an empty context', async () => {
    const rootBeforeLoad = vi.fn(() => ({ source: 'client' }))
    const rootLoader = vi.fn(() => 'client root')
    const pageLoader = vi.fn(
      ({ context }: { context: { source?: string } }) => context.source,
    )
    const rootRoute = new BaseRootRoute({
      beforeLoad: rootBeforeLoad,
      loader: rootLoader,
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      loader: pageLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { source: 'server' },
        l: 'server root',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    router.update({
      ...router.options,
      context: { ...router.options.context },
    })
    await router.load()

    expect(rootBeforeLoad).not.toHaveBeenCalled()
    expect(rootLoader).not.toHaveBeenCalled()
    expect(pageLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches[0]).toMatchObject({
      context: { source: 'server' },
      loaderData: 'server root',
    })
    expect(router.state.matches[1]).toMatchObject({ loaderData: 'server' })
  })

  test('keeps a hydration handoff when the location is parsed again', async () => {
    const beforeLoad = vi.fn()
    const loader = vi.fn(() => 'client')
    const rootRoute = new BaseRootRoute({ beforeLoad })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      loader,
    })
    const input = vi.fn(({ url }: { url: URL }): undefined => {
      url.pathname = url.pathname.replace(/^\/de/, '')
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({
        initialEntries: ['/de/page?day=%222026-12-24%22'],
      }),
      isServer: false,
      rewrite: { input },
      // Every date is another object.
      parseSearch: (search) => ({
        day: new Date(new URLSearchParams(search).get('day')!.slice(1, 11)),
      }),
      stringifySearch: ({ day }) =>
        `?day=%22${day.toISOString().slice(0, 10)}%22`,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    input.mockClear()
    await router.load()

    expect(input).toHaveBeenCalled()
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).toHaveBeenCalledOnce()
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderData: 'client',
    })
  })

  test('keeps a hydration handoff when the router gets another history of the same page', async () => {
    vi.stubGlobal('window', browserWindow)
    const url = window.location.href
    window.history.replaceState(null, '', '/page')
    const beforeLoad = vi.fn()
    const rootRoute = new BaseRootRoute({ beforeLoad })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      loader: () => 'client',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createBrowserHistory(),
      isServer: false,
    })
    onTestFinished(() => {
      router.history.destroy()
      delete (window as typeof mockWindow).$_TSR
      window.history.replaceState(null, '', url)
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(window as typeof mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    router.history.destroy()
    router.update({ history: createBrowserHistory() })
    await router.load()

    expect(beforeLoad).not.toHaveBeenCalled()
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderData: 'client',
    })
  })

  test('drops the hydration handoff when the rewrite leads to another page', async () => {
    let page = '/welcome'
    const rootRoute = new BaseRootRoute({})
    const router = createTestRouter({
      routeTree: rootRoute.addChildren(
        ['/welcome', '/dashboard'].map(
          (path) =>
            new BaseRoute({
              getParentRoute: () => rootRoute,
              path,
              ssr: false,
              loader: () => path,
            }),
        ),
      ),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: false,
      rewrite: {
        input: ({ url }): undefined => {
          url.pathname = page
        },
      },
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    // The visitor turns out to be signed in.
    page = '/dashboard'
    await router.load()

    expect(router.state.matches.at(-1)).toMatchObject({
      fullPath: '/dashboard',
      loaderData: '/dashboard',
    })
  })

  test('keeps transported hydration context across a cyclic router-context replacement', async () => {
    const rootBeforeLoad = vi.fn(({ context }: { context: any }) => ({
      value: context.value,
    }))
    const rootLoader = vi.fn(() => 'client root')
    const pageContext = vi.fn(({ context }: { context: any }) => ({
      value: context.value,
    }))
    const pageLoader = vi.fn(({ context }: { context: any }) => context.value)
    const rootRoute = new BaseRootRoute({
      beforeLoad: rootBeforeLoad,
      loader: rootLoader,
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      context: pageContext,
      loader: pageLoader,
    })
    const initialValue: Record<string, unknown> = {}
    initialValue.self = initialValue
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
      context: { value: initialValue },
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { value: initialValue },
        l: 'server root',
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    const nextValue: Record<string, unknown> = {}
    nextValue.self = nextValue
    router.update({
      ...router.options,
      context: { value: nextValue },
    })

    await expect(router.load()).resolves.toBeUndefined()

    expect(rootBeforeLoad).not.toHaveBeenCalled()
    expect(pageContext).toHaveBeenCalledTimes(1)
    expect(rootLoader).not.toHaveBeenCalled()
    expect(pageLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches[0]?.loaderData).toBe('server root')
    expect(router.state.matches[1]?.loaderData).toBe(initialValue)
  })

  test('does not hand transported context across an invalidation', async () => {
    const rootBeforeLoad = vi.fn(({ context }: { context: any }) => ({
      auth: context.auth,
    }))
    const pageLoader = vi.fn(
      ({ context }: { context: { auth?: string } }) => context.auth,
    )
    const rootRoute = new BaseRootRoute({ beforeLoad: rootBeforeLoad })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      ssr: false,
      loader: pageLoader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
      context: { auth: 'server old' },
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(matches[0]!.id),
        s: 'success',
        b: { auth: 'server old' },
        ssr: true,
        u: Date.now(),
      },
      {
        i: dehydrateSsrMatchId(matches[1]!.id),
        s: 'pending',
        ssr: false,
        u: Date.now(),
      },
    ])

    await hydrate(router)
    router.update({
      ...router.options,
      context: { auth: 'client new' },
    })
    await router.invalidate()

    expect(rootBeforeLoad).toHaveBeenCalledTimes(1)
    expect(pageLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches.at(-1)?.loaderData).toBe('client new')
  })

  test('turns a client route-context reconstruction failure into a route error', async () => {
    const contextError = new Error('client context failed')
    const onError = vi.fn()
    const loader = vi.fn(() => 'client data')
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      context: () => {
        throw contextError
      },
      loader,
      onError,
      errorComponent: () => 'Page error',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        l: match.routeId === pageRoute.id ? 'server data' : undefined,
        ssr: true,
        u: Date.now(),
      })),
    )

    await expect(hydrate(router)).resolves.toBeUndefined()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'pending',
      ssr: false,
      error: undefined,
      loaderData: 'server data',
    })
    expect(router.state.resolvedLocation).toBeUndefined()
    expect(onError).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'error',
      error: contextError,
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(contextError)
    expect(loader).not.toHaveBeenCalled()
  })

  test.each([
    ['fails again', 'error'],
    ['works the second time', 'success'],
  ])(
    'a route-context failure that %s repeats no other work of the server',
    async (_, status) => {
      const rootGuard = vi.fn()
      const rootLoader = vi.fn(() => 'client root')
      const pageLoader = vi.fn(() => 'client page')
      const rootRoute = new BaseRootRoute({
        beforeLoad: rootGuard,
        loader: rootLoader,
      })
      const context = vi.fn(() => {
        if (status === 'error' || context.mock.calls.length === 1) {
          throw new Error('client context failed')
        }
        return {}
      })
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        context,
        loader: pageLoader,
        staleTime: Infinity,
        errorComponent: () => 'Page error',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory({ initialEntries: ['/page'] }),
        isServer: false,
      })
      const matches = router.matchRoutes(router.stores.location.get())
      installHydrationPayload(
        mockWindow,
        matches.map((match) => ({
          i: dehydrateSsrMatchId(match.id),
          s: 'success' as const,
          l: `server ${match.routeId}`,
          ssr: true,
          u: Date.now(),
        })),
      )

      await hydrate(router)
      await router.load()

      expect(router.state.matches).toMatchObject([
        { status: 'success', loaderData: `server ${rootRoute.id}` },
        { status, loaderData: `server ${pageRoute.id}` },
      ])
      expect(context).toHaveBeenCalledTimes(2)
      expect(rootGuard).not.toHaveBeenCalled()
      expect(rootLoader).not.toHaveBeenCalled()
      expect(pageLoader).not.toHaveBeenCalled()
    },
  )

  test('a layout whose context fails is neither skipped nor hidden from what follows', async () => {
    // The server sent an error page. The browser fails above it, once.
    const context = vi.fn(() => {
      if (context.mock.calls.length === 1) {
        throw new Error('client context failed')
      }
      return { user: 'Ada' }
    })
    const head = vi.fn(
      ({ match }: { match: { context: { user: string } } }) => ({
        meta: [{ title: `Hello ${match.context.user.toUpperCase()}` }],
      }),
    )
    const rootRoute = new BaseRootRoute({})
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/layout',
      context,
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/page',
      loader: () => 'client page',
      head: head as any,
      errorComponent: () => 'Page error',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
      history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        ...(match.routeId === pageRoute.id
          ? { s: 'error' as const, e: new Error('server page failed') }
          : { s: 'success' as const }),
        ssr: true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    // Without the context of its layout, the page cannot render its head.
    expect(head).not.toHaveBeenCalled()

    await router.load()
    expect(router.state.matches).toMatchObject([
      { status: 'success' },
      { status: 'success', context: { user: 'Ada' } },
      {
        status: 'success',
        loaderData: 'client page',
        meta: [{ title: 'Hello ADA' }],
      },
    ])
  })

  test('a data-only layout keeps its pending UI when the context of its page fails', async () => {
    const context = vi.fn(() => {
      if (context.mock.calls.length === 1) {
        throw new Error('client context failed')
      }
      return {}
    })
    const rootRoute = new BaseRootRoute({})
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/layout',
      ssr: 'data-only',
      pendingComponent: () => 'Loading',
    })
    const pageRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      path: '/page',
      context,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
      history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match, index) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: index ? ('data-only' as const) : true,
        u: Date.now(),
      })),
    )

    await hydrate(router)
    // The server rendered the pending UI of the layout.
    expect(router.state.matches[1]).toMatchObject({
      routeId: layoutRoute.id,
      status: 'pending',
      ssr: 'data-only',
    })

    await router.load()
    expect(router.state.matches.map((match) => match.status)).toEqual([
      'success',
      'success',
      'success',
    ])
  })

  test('a page that the server did not know shows its pending UI with its route context and assets', async () => {
    const rootRoute = new BaseRootRoute({ context: () => ({ root: 'root' }) })
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      context: ({ context }) => ({ page: `page of ${context.root}` }),
      loader: () => 'client page',
      pendingComponent: () => 'Loading',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    const [root] = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(mockWindow, [
      {
        i: dehydrateSsrMatchId(root!.id),
        s: 'success',
        ssr: true,
        u: Date.now(),
      },
      // The server rendered another page. Its guard says nothing about this one.
      {
        i: 'another page',
        s: 'success',
        b: { secret: 'of the other page' },
        ssr: true,
        u: Date.now(),
      },
    ])

    await hydrate(router)

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'pending',
    })
    expect(router.state.matches.at(-1)!.context).toEqual({
      root: 'root',
      page: 'page of root',
    })
    expect(
      _getAssetMatches(router.state.matches).map((match) => match.routeId),
    ).toEqual([rootRoute.id, pageRoute.id])
  })

  test('preserves route-context redirect control during hydration reconstruction', async () => {
    const rootRoute = new BaseRootRoute({})
    const sourceRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/source',
      context: () => {
        throw redirect({ to: '/target' })
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([sourceRoute, targetRoute]),
      history: createMemoryHistory({ initialEntries: ['/source'] }),
      isServer: false,
    })
    const matches = router.matchRoutes(router.stores.location.get())
    installHydrationPayload(
      mockWindow,
      matches.map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        s: 'success' as const,
        ssr: true,
        u: Date.now(),
      })),
    )

    await expect(hydrate(router)).resolves.toBeUndefined()

    expect(router.state.location.pathname).toBe('/source')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: sourceRoute.id,
      status: 'pending',
      ssr: false,
    })
    expect(router.state.resolvedLocation).toBeUndefined()

    await router.load()

    expect(router.state.location.pathname).toBe('/target')
    expect(router.state.resolvedLocation?.pathname).toBe('/target')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: targetRoute.id,
      status: 'success',
    })
  })

  test('keeps a transported terminal route-context error authoritative', async () => {
    const serverError = new Error('server context failed')
    const serverRootRoute = new BaseRootRoute({})
    const serverPageRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '/page',
      context: () => {
        throw serverError
      },
      errorComponent: () => 'Page error',
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverPageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: true,
    })
    const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
    const transportedError = bootstrap.router?.matches.at(-1)?.e

    const clientContextError = new Error('client context failed')
    const beforeLoad = vi.fn()
    const loader = vi.fn(
      ({ context }: { context: { recovered?: boolean } }) => context.recovered,
    )
    const onError = vi.fn()
    const clientContext = vi.fn((): { recovered: boolean } => {
      throw clientContextError
    })
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      context: clientContext,
      beforeLoad,
      loader,
      onError,
      errorComponent: () => 'Page error',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: false,
    })
    mockWindow.$_TSR = bootstrap

    await expect(hydrate(router)).resolves.toBeUndefined()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'error',
      error: transportedError,
    })
    expect(router.state.matches.at(-1)?.error).not.toBe(clientContextError)
    expect(router.state.resolvedLocation?.pathname).toBe('/page')
    expect(onError).not.toHaveBeenCalled()
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()

    clientContext.mockImplementation(() => ({ recovered: true }))
    await router.invalidate()

    expect(clientContext).toHaveBeenCalledTimes(2)
    expect(router.state.matches.at(-1)).toMatchObject({
      status: 'success',
      context: { recovered: true },
      loaderData: true,
    })
  })
})
