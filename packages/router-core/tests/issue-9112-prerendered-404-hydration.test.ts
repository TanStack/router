import { afterEach, describe, expect, test, vi } from 'vitest'
import { createHashHistory, createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { LocationRewrite } from '../src'
import type { ServerManifest } from '../src/manifest'

const testManifest: ServerManifest = { routes: {} }

function createRouteTree(loader: () => string) {
  const rootRoute = new BaseRootRoute({})
  const notFoundRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '$',
    loader,
  })
  return { routeTree: rootRoute.addChildren([notFoundRoute]), notFoundRoute }
}

describe('issue #9112: prerendered 404 served at another URL', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function renderOnServer() {
    const server = createRouteTree(() => 'server data')
    const router = createTestRouter({
      routeTree: server.routeTree,
      history: createMemoryHistory({ initialEntries: ['/404'] }),
      isServer: true,
    })
    return dehydrateToBootstrap(router, testManifest)
  }

  test('hydrates the prerendered URL, then loads the current URL', async () => {
    const routerBootstrap = await renderOnServer()
    vi.stubGlobal('window', { ...window, $_TSR: routerBootstrap })
    const clientLoader = vi.fn(() => 'client data')
    const client = createRouteTree(clientLoader)
    const router = createTestRouter({
      routeTree: client.routeTree,
      history: createMemoryHistory({ initialEntries: ['/foo'] }),
      isServer: false,
    })

    await hydrate(router)

    expect(router.state.location.pathname).toBe('/404')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: client.notFoundRoute.id,
      status: 'success',
      loaderData: 'server data',
    })
    expect(clientLoader).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.location.pathname).toBe('/foo')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: client.notFoundRoute.id,
      status: 'success',
      loaderData: 'client data',
    })
    expect(clientLoader).toHaveBeenCalledTimes(1)
  })

  test('does not reuse server ancestor context for a different URL', async () => {
    const serverRootRoute = new BaseRootRoute({
      beforeLoad: ({ location }) => ({ pathname: location.pathname }),
    })
    const serverNotFoundRoute = new BaseRoute({
      getParentRoute: () => serverRootRoute,
      path: '$',
      ssr: false,
      beforeLoad: () => ({ child: 'server' }),
      loader: () => 'server data',
    })
    const serverRouter = createTestRouter({
      routeTree: serverRootRoute.addChildren([serverNotFoundRoute]),
      history: createMemoryHistory({ initialEntries: ['/404'] }),
      isServer: true,
    })
    vi.stubGlobal('window', {
      ...window,
      $_TSR: await dehydrateToBootstrap(serverRouter, testManifest),
    })
    const bootstrap = window.$_TSR!
    expect(bootstrap.router!.matches).toEqual([
      expect.objectContaining({
        s: 'success',
        b: { pathname: '/404' },
      }),
      expect.objectContaining({ s: 'pending', ssr: false }),
    ])

    const beforeLoad = vi.fn(({ location }) => ({
      pathname: location.pathname,
    }))
    const clientRootRoute = new BaseRootRoute({ beforeLoad })
    const clientNotFoundRoute = new BaseRoute({
      getParentRoute: () => clientRootRoute,
      path: '$',
      ssr: false,
      beforeLoad: () => ({ child: 'client' }),
      loader: () => 'client data',
    })
    const router = createTestRouter({
      routeTree: clientRootRoute.addChildren([clientNotFoundRoute]),
      history: createMemoryHistory({ initialEntries: ['/foo'] }),
      isServer: false,
    })

    await hydrate(router)
    expect(router.state.matches[0]?.context).toMatchObject({ pathname: '/404' })
    expect(beforeLoad).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.location.pathname).toBe('/foo')
    expect(router.state.matches[0]?.context).toMatchObject({ pathname: '/foo' })
    expect(beforeLoad).toHaveBeenCalled()
  })

  test('does not reuse a settled prefix across rewritten public URLs', async () => {
    const routeMasks = [
      { to: '/internal', routeTree: null as any, from: '/404' },
    ]
    const createRewrittenTree = (beforeLoad: any) => {
      const rootRoute = new BaseRootRoute({ beforeLoad })
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/internal',
        ssr: false,
      })
      return rootRoute.addChildren([route])
    }
    const serverRouter = createTestRouter({
      routeTree: createRewrittenTree(
        ({ location }: { location: { publicHref: string } }) => ({
          publicHref: location.publicHref,
        }),
      ),
      history: createMemoryHistory({ initialEntries: ['/404'] }),
      isServer: true,
      routeMasks,
    })
    vi.stubGlobal('window', {
      ...window,
      $_TSR: await dehydrateToBootstrap(serverRouter, testManifest),
    })
    const beforeLoad = vi.fn(
      ({ location }: { location: { publicHref: string } }) => ({
        publicHref: location.publicHref,
      }),
    )
    const router = createTestRouter({
      routeTree: createRewrittenTree(beforeLoad),
      history: createMemoryHistory({ initialEntries: ['/foo'] }),
      isServer: false,
    })

    await hydrate(router)
    expect(router.state.matches[0]?.context).toMatchObject({
      publicHref: '/404',
    })
    expect(beforeLoad).not.toHaveBeenCalled()

    await router.load()

    expect(router.state.matches[0]?.context).toMatchObject({
      publicHref: '/foo',
    })
    expect(beforeLoad).toHaveBeenCalledTimes(1)
  })

  test('preserves decoded pathname and encoded fragment semantics', async () => {
    const createTree = () => {
      const rootRoute = new BaseRootRoute({})
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/café',
        loader: () => 'server data',
      })
      return { routeTree: rootRoute.addChildren([route]), route }
    }
    const server = createTree()
    const serverRouter = createTestRouter({
      routeTree: server.routeTree,
      history: createMemoryHistory({
        initialEntries: ['/caf%C3%A9?x=1#d%C3%A9tails'],
      }),
      isServer: true,
    })
    vi.stubGlobal('window', {
      ...window,
      $_TSR: await dehydrateToBootstrap(serverRouter, testManifest),
    })
    const client = createTree()
    const router = createTestRouter({
      routeTree: client.routeTree,
      history: createMemoryHistory({
        initialEntries: ['/caf%C3%A9?x=1#d%C3%A9tails'],
      }),
      isServer: false,
    })

    await hydrate(router)

    expect(router.state.location).toMatchObject({
      pathname: '/café',
      hash: 'détails',
      href: '/caf%C3%A9?x=1#d%C3%A9tails',
    })
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: client.route.id,
      loaderData: 'server data',
    })
  })

  test('does not duplicate the route in hash history', async () => {
    const createTree = () => {
      const rootRoute = new BaseRootRoute({})
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/route',
        loader: () => 'server data',
      })
      return rootRoute.addChildren([route])
    }
    const serverRouter = createTestRouter({
      routeTree: createTree(),
      history: createMemoryHistory({ initialEntries: ['/route#section'] }),
      isServer: true,
    })
    vi.stubGlobal('window', {
      location: {
        href: 'http://localhost/shell#/route#section',
        pathname: '/shell',
        search: '',
        hash: '#/route#section',
      },
      history: {
        state: {},
        pushState: () => {},
        replaceState: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      $_TSR: await dehydrateToBootstrap(serverRouter, testManifest),
    })
    const router = createTestRouter({
      routeTree: createTree(),
      history: createHashHistory({ window }),
      isServer: false,
    })

    await hydrate(router)

    expect(router.state.location).toMatchObject({
      pathname: '/route',
      hash: 'section',
      href: '/route#section',
    })
  })

  test.each([
    {
      internalHash: '',
      clientEntry: '/route#section',
      expectedPublicHref: '/route#section',
    },
    {
      internalHash: 'changed',
      clientEntry: '/route',
      expectedPublicHref: '/route',
    },
  ])(
    'preserves public fragment independently when the internal hash is $internalHash',
    async ({ internalHash, expectedPublicHref, clientEntry }) => {
      const createTree = () => {
        const rootRoute = new BaseRootRoute({})
        const route = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/route',
          loader: () => 'server data',
        })
        return rootRoute.addChildren([route])
      }
      const rewrite: LocationRewrite = {
        input: ({ url }) => {
          url.hash = internalHash
          return url
        },
      }
      const serverRouter = createTestRouter({
        routeTree: createTree(),
        history: createMemoryHistory({ initialEntries: ['/route#section'] }),
        isServer: true,
        rewrite,
      })
      vi.stubGlobal('window', {
        ...window,
        $_TSR: await dehydrateToBootstrap(serverRouter, testManifest),
      })
      const router = createTestRouter({
        routeTree: createTree(),
        history: createMemoryHistory({ initialEntries: [clientEntry] }),
        isServer: false,
        rewrite,
      })

      await hydrate(router)

      expect(router.state.location.publicHref).toBe(expectedPublicHref)
    },
  )

  test.each([
    {
      label: 'non-idempotent input rewrite',
      options: {
        rewrite: {
          input: ({ url }: { url: URL }) => {
            url.pathname = '/v2' + url.pathname
            return url
          },
          output: ({ url }: { url: URL }) => {
            url.pathname = url.pathname.replaceAll('/v2', '')
            return url
          },
        } satisfies LocationRewrite,
      },
      expectedHref: '/v2/404',
      expectedPublicHref: '/404',
    },
    {
      label: 'basepath',
      options: { basepath: '/app' },
      expectedHref: '/404',
      expectedPublicHref: '/app/404',
    },
  ])(
    'preserves the public URL with $label',
    async ({ options, ...expected }) => {
      const createTree = (loader: () => string) => {
        const rootRoute = new BaseRootRoute({})
        const route = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '$',
          loader,
        })
        return rootRoute.addChildren([route])
      }
      const basepath = 'basepath' in options ? options.basepath : ''
      const serverRouter = createTestRouter({
        routeTree: createTree(() => 'rewrite server data'),
        history: createMemoryHistory({ initialEntries: [basepath + '/404'] }),
        isServer: true,
        ...options,
      })
      const bootstrap = await dehydrateToBootstrap(serverRouter, testManifest)
      vi.stubGlobal('window', {
        ...window,
        $_TSR: bootstrap,
      })
      const router = createTestRouter({
        routeTree: createTree(() => 'unexpected client data'),
        history: createMemoryHistory({ initialEntries: [basepath + '/foo'] }),
        isServer: false,
        ...options,
      })

      expect(bootstrap.router!.matches.at(-1)).toMatchObject({
        l: 'rewrite server data',
      })
      await hydrate(router)

      expect(router.state.location.href).toBe(expected.expectedHref)
      expect(router.state.location.publicHref).toBe(expected.expectedPublicHref)
      expect(router.state.matches.at(-1)?.loaderData).toBe(
        'rewrite server data',
      )
    },
  )

  test('keeps latestLocation and matchRoute aligned with the hydrated URL until load()', async () => {
    const routerBootstrap = await renderOnServer()
    vi.stubGlobal('window', { ...window, $_TSR: routerBootstrap })
    const client = createRouteTree(() => 'client data')
    const router = createTestRouter({
      routeTree: client.routeTree,
      history: createMemoryHistory({ initialEntries: ['/foo'] }),
      isServer: false,
    })

    await hydrate(router)

    expect(router.latestLocation.pathname).toBe('/404')
    expect(router.matchRoute({ to: '/$', params: { _splat: '404' } })).toEqual({
      '*': '404',
      _splat: '404',
    })
    expect(router.matchRoute({ to: '/$', params: { _splat: 'foo' } })).toBe(
      false,
    )

    await router.load()

    expect(router.latestLocation.pathname).toBe('/foo')
    expect(router.matchRoute({ to: '/$', params: { _splat: 'foo' } })).toEqual({
      '*': 'foo',
      _splat: 'foo',
    })
  })

  test('ignores active masked history state when hydrating a prerendered 404, then loads the masked entry', async () => {
    const routerBootstrap = await renderOnServer()
    vi.stubGlobal('window', { ...window, $_TSR: routerBootstrap })
    const rootRoute = new BaseRootRoute({})
    const notFoundRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '$',
      loader: () => 'client 404',
    })
    const realRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/real',
      loader: () => 'real data',
    })
    const history = createMemoryHistory({ initialEntries: ['/pretty'] })
    history.replace('/pretty', {
      __tempLocation: {
        pathname: '/real',
        search: '',
        hash: '',
        href: '/real',
        state: {},
      },
    } as any)
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([notFoundRoute, realRoute]),
      history,
      isServer: false,
    })

    await hydrate(router)

    expect(router.state.location.pathname).toBe('/404')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: notFoundRoute.id,
      status: 'success',
      loaderData: 'server data',
    })

    await router.load()

    expect(router.state.location.pathname).toBe('/real')
    expect(router.state.location.maskedLocation?.pathname).toBe('/pretty')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: realRoute.id,
      status: 'success',
      loaderData: 'real data',
    })
  })

  test('keeps the existing behavior at the prerendered URL', async () => {
    const routerBootstrap = await renderOnServer()
    vi.stubGlobal('window', { ...window, $_TSR: routerBootstrap })
    const clientLoader = vi.fn(() => 'client data')
    const client = createRouteTree(clientLoader)
    const router = createTestRouter({
      routeTree: client.routeTree,
      history: createMemoryHistory({ initialEntries: ['/404'] }),
      isServer: false,
    })

    await hydrate(router)

    expect(router.state.location.pathname).toBe('/404')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: client.notFoundRoute.id,
      status: 'success',
      loaderData: 'server data',
    })
    expect(clientLoader).not.toHaveBeenCalled()
  })
})
