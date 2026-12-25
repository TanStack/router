import { createMemoryHistory, createServerHistory } from '@tanstack/history'
import { expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute, redirect } from '../src'
import { createRequestHandler } from '../src/ssr/server'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

test.each([
  { basepath: '', origin: undefined },
  { basepath: '/app', origin: undefined },
  { basepath: '/app', origin: 'https://canonical.example' },
])(
  'request handling rewrites once with basepath $basepath and origin $origin',
  async ({ basepath, origin }) => {
    const root = new BaseRootRoute()
    const input = vi.fn(({ url }: { url: URL }) => {
      url.pathname = url.pathname.replace('/public/', '/posts/')
      return url
    })
    const router = createTestRouter({
      isServer: true,
      basepath,
      origin,
      rewrite: {
        input,
        output: ({ url }) => {
          url.pathname = url.pathname.replace('/posts/', '/public/')
          return url
        },
      },
      routeTree: root.addChildren([
        new BaseRoute({
          getParentRoute: () => root,
          path: '/posts/$postId',
          loader: ({ params }) => params.postId,
        }),
      ]),
    })
    input.mockClear()

    const response = await createRequestHandler({
      createRouter: () => router,
      request: new Request(
        `https://example.com:8443${basepath}/public/caf%C3%A9?view=full#details`,
        { headers: { Origin: 'https://other.example' } },
      ),
    })(({ router: loadedRouter }) => {
      return Response.json({
        postId: loadedRouter.state.matches.at(-1)?.loaderData,
        pathname: loadedRouter.state.location.pathname,
        search: loadedRouter.state.location.search,
        hash: loadedRouter.state.location.hash,
      })
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      postId: 'café',
      pathname: '/posts/café',
      search: { view: 'full' },
      hash: 'details',
    })
    expect(input).toHaveBeenCalledTimes(1)
    expect(input.mock.calls[0]?.[0].url.origin).toBe(
      origin ?? 'https://example.com:8443',
    )
  },
)

test('a protocol-relative request falls back to localhost without rereading the URL', async () => {
  const request = new Request('https://example.com/')
  const getUrl = vi
    .spyOn(request, 'url', 'get')
    .mockReturnValueOnce('//other.example/')

  const response = await createRequestHandler({
    createRouter: () =>
      createTestRouter({ isServer: true, routeTree: new BaseRootRoute() }),
    request,
  })(({ router }) => Response.json(router.origin))

  expect(await response.json()).toBe('http://localhost')
  expect(getUrl).toHaveBeenCalledTimes(1)
})

test.each([
  { isServer: false, action: 'push' },
  { isServer: false, action: 'replace' },
  { isServer: true, action: 'push' },
  { isServer: true, action: 'replace' },
] as const)(
  'loads refresh memory history after $action with isServer=$isServer by default',
  async ({ isServer, action }) => {
    const root = new BaseRootRoute()
    const targetLoader = vi.fn(() => 'target')
    const history = createMemoryHistory({ initialEntries: ['/'] })
    const router = createTestRouter({
      isServer,
      history,
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => root, path: '/' }),
        new BaseRoute({
          getParentRoute: () => root,
          path: '/target',
          loader: targetLoader,
        }),
      ]),
    })
    if (!isServer) {
      await router.load()
    }

    history[action]('/target')
    await router.load()

    expect(router.state.location.pathname).toBe('/target')
    expect(targetLoader).toHaveBeenCalledTimes(1)
    expect(router.state.matches.at(-1)?.loaderData).toBe('target')
  },
)

test('server routers keep shared constructor options separate from request updates', () => {
  const options = Object.freeze({
    routeTree: new BaseRootRoute(),
    isServer: true,
    origin: 'https://default.example',
  })
  const first = createTestRouter(options)
  const second = createTestRouter(options)
  const initial = first.options

  first.options.origin = 'https://first.example'
  first.update({ history: createServerHistory('/first') })
  second.update({ history: createServerHistory('/second') })

  expect(first.origin).toBe('https://first.example')
  expect(second.origin).toBe('https://default.example')
  expect(initial.history).toBeUndefined()
  expect(first.latestLocation.pathname).toBe('/first')
  expect(second.latestLocation.pathname).toBe('/second')
})

test('server loads reuse a location prepared with updated router options', async () => {
  const root = new BaseRootRoute()
  const input = vi.fn(({ url }: { url: URL }) => {
    url.pathname = url.pathname.replace('/public', '/target')
    return url
  })
  const router = createTestRouter({
    isServer: true,
    basepath: '/old',
    history: createMemoryHistory({ initialEntries: ['/old/'] }),
    routeTree: root.addChildren([
      new BaseRoute({ getParentRoute: () => root, path: '/' }),
      new BaseRoute({
        getParentRoute: () => root,
        path: '/target',
        loader: () => 'target',
      }),
    ]),
  })
  router.update({
    history: createServerHistory('/app/public'),
    basepath: '/app',
    rewrite: {
      input,
      output: ({ url }) => {
        url.pathname = url.pathname.replace('/target', '/public')
        return url
      },
    },
  })
  input.mockClear()

  await router.load({ _skipLocationUpdate: true })

  expect(router.state.location.pathname).toBe('/target')
  expect(router.state.location.publicHref).toBe('/app/public')
  expect(router.state.matches.at(-1)?.loaderData).toBe('target')
  expect(input).not.toHaveBeenCalled()
})

test('server loads follow options that are updated without a new history', async () => {
  const root = new BaseRootRoute()
  const router = createTestRouter({
    isServer: true,
    history: createServerHistory('/app/target'),
    routeTree: root.addChildren([
      new BaseRoute({
        getParentRoute: () => root,
        path: '/target',
        loader: () => 'target',
      }),
    ]),
  })
  router.update({ basepath: '/app' })

  await router.load()

  expect(router.state.location.pathname).toBe('/target')
  expect(router.state.matches.at(-1)?.loaderData).toBe('target')
})

test('server loads evaluate the input rewrite again', async () => {
  const session: { user?: string } = {}
  const root = new BaseRootRoute()
  const router = createTestRouter({
    isServer: true,
    history: createServerHistory('/'),
    routeTree: root.addChildren(
      ['/welcome', '/dashboard'].map(
        (path) => new BaseRoute({ getParentRoute: () => root, path }),
      ),
    ),
    rewrite: {
      input: ({ url }): undefined => {
        url.pathname = session.user ? '/dashboard' : '/welcome'
      },
      output: ({ url }): undefined => {
        url.pathname = '/'
      },
    },
  })
  // The session is only known after the router was created.
  session.user = 'flo'

  await router.load()

  expect(router.state.matches.at(-1)!.fullPath).toBe('/dashboard')
})

test.each([false, true])(
  'router navigation respects isServer=%s with memory history',
  async (isServer) => {
    const root = new BaseRootRoute()
    const targetLoader = vi.fn(() => 'target')
    const router = createTestRouter({
      isServer,
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => root, path: '/' }),
        new BaseRoute({
          getParentRoute: () => root,
          path: '/target',
          loader: targetLoader,
        }),
      ]),
    })
    await router.load()
    const load = vi.spyOn(router, 'load')

    await router.navigate({ to: '/target' })
    expect(router.history.length).toBe(isServer ? 1 : 2)
    expect(router.state.location.pathname).toBe(isServer ? '/' : '/target')
    await router.navigate({ to: '/', replace: true })
    expect(router.history.length).toBe(isServer ? 1 : 2)
    expect(router.history.location.pathname).toBe('/')
    expect(targetLoader).toHaveBeenCalledTimes(isServer ? 0 : 1)
    expect(load).toHaveBeenCalledTimes(isServer ? 0 : 2)
  },
)

test('hooks find the location of the request in the router state', async () => {
  const locations: Array<string> = []
  const root = new BaseRootRoute()
  const router = createTestRouter({
    isServer: true,
    routeTree: root.addChildren([
      new BaseRoute({
        getParentRoute: () => root,
        path: '/posts',
        beforeLoad: () => {
          locations.push(router.state.location.href)
        },
      }),
    ]),
  })

  const response = await createRequestHandler({
    createRouter: () => router,
    request: new Request('https://example.com/posts?page=2'),
  })(() => new Response())

  expect(response.status).toBe(200)
  expect(locations).toEqual(['/posts?page=2'])
})

test('server navigation entry points resolve without building or loading', async () => {
  const router = createTestRouter({
    isServer: true,
    history: createServerHistory('/'),
    routeTree: new BaseRootRoute(),
  })
  const location = router.buildLocation({ to: '/' })
  const build = vi.spyOn(router, 'buildLocation')
  const load = vi.spyOn(router, 'load')
  await router.navigate({ to: '/' })
  await router.navigate({ href: 'https://example.com', reloadDocument: true })
  await router.navigate({ to: '/', reloadDocument: true, replace: true })
  await router.commitLocation(location)

  expect(build).not.toHaveBeenCalled()
  expect(load).not.toHaveBeenCalled()
  expect(router._pendingLocation).toBeUndefined()
  expect(router._settled).toBeUndefined()
})

test('server navigation listeners can subscribe to the upcoming load', async () => {
  const events: Array<string> = []
  const router = createTestRouter({
    isServer: true,
    routeTree: new BaseRootRoute({
      beforeLoad: () => {
        events.push('beforeLoad')
      },
    }),
  })
  const unsubscribe = router.subscribe('onBeforeNavigate', (event) => {
    events.push(event.type)
    unsubscribe()
    router.subscribe('onBeforeLoad', (load) => events.push(load.type))
  })

  await loadServerResponse(router, '/')
  expect(events).toEqual(['onBeforeNavigate', 'onBeforeLoad', 'beforeLoad'])
})

test('server loads without listeners still check cancellation before loading', async () => {
  const controller = new AbortController()
  const cancellation = new Error('disconnected')
  const beforeLoad = vi.fn()
  const router = createTestRouter({
    isServer: true,
    routeTree: new BaseRootRoute({
      validateSearch: () => {
        controller.abort(cancellation)
        return {}
      },
      beforeLoad,
    }),
  })

  await expect(loadServerResponse(router, '/', controller.signal)).rejects.toBe(
    cancellation,
  )
  expect(beforeLoad).not.toHaveBeenCalled()
})

test.each(['beforeLoad', 'loader'] as const)(
  'navigation during %s leaves the request load intact',
  async (hook) => {
    const targetLoader = vi.fn()
    const root = new BaseRootRoute()
    const router = createTestRouter({
      isServer: true,
      routeTree: root.addChildren([
        new BaseRoute({
          getParentRoute: () => root,
          path: '/',
          [hook]: async ({
            navigate,
          }: {
            navigate: (opts: { to: string }) => Promise<void>
          }) => {
            await navigate({ to: '/target' })
            return { value: 'request data' }
          },
        }),
        new BaseRoute({
          getParentRoute: () => root,
          path: '/target',
          loader: targetLoader,
        }),
      ]),
    })
    const load = vi.spyOn(router, 'load')
    const response = await loadServerResponse(router, '/')

    expect(response.status).toBe(200)
    expect(load).toHaveBeenCalledTimes(1)
    expect(targetLoader).not.toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/')
    expect(router.history.location.pathname).toBe('/')
    expect(router.state.matches.at(-1)?.status).toBe('success')
    router.history.push('/target')
    expect(router.history.location.pathname).toBe('/')
  },
)

test('server redirects still produce HTTP redirect responses', async () => {
  const router = createTestRouter({
    isServer: true,
    routeTree: new BaseRootRoute({
      beforeLoad: () => {
        throw redirect({ href: '/login', statusCode: 307 })
      },
    }),
  })
  const response = await loadServerResponse(router, '/')
  expect(response.status).toBe(307)
  expect(response.headers.get('Location')).toBe('/login')
  expect(router.history.location.pathname).toBe('/')
})
