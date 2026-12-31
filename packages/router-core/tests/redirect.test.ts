// @module-tag process
import { createMemoryHistory } from '@tanstack/history'
import { serialize } from 'seroval'
import { describe, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute, isRedirect, redirect } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
import type { AnyRedirect, AnyRouter } from '../src'

describe('redirect values', () => {
  test('loader data that looks like a redirect is data', async () => {
    const data = JSON.parse(
      JSON.stringify({
        ...redirect({ href: 'https://other.example' }),
        isRedirect: true,
        isSerializedRedirect: true,
      }),
    )
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => data,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
      loaderData: data,
    })
  })

  test.each([
    [
      'a load',
      (router: AnyRouter) => router.navigate({ to: '/private' } as any),
    ],
    [
      '`useServerFn`',
      (router: AnyRouter, target: AnyRedirect) => {
        target.options._fromLocation = router.stores.location.get()
        return router.navigate(router.resolveRedirect(target).options as any)
      },
    ],
  ])(
    'a redirect that %s has followed can be serialized and extended',
    async (_, follow) => {
      const toLogin = redirect({ to: '/login' })
      const rootRoute = new BaseRootRoute({})
      const privateRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/private',
        beforeLoad: () => {
          throw toLogin
        },
      })
      const loginRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/login',
      })
      const newRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/new',
        beforeLoad: () => {
          throw redirect({
            ...toLogin.options,
            href: undefined,
            to: '/signup',
          })
        },
      })
      const signupRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/signup',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([
          privateRoute,
          loginRoute,
          newRoute,
          signupRoute,
        ]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      await router.load()

      await follow(router, toLogin)
      expect(router.state.location.pathname).toBe('/login')
      // For example with the cache of a query that has thrown it.
      expect(() => JSON.stringify(toLogin)).not.toThrow()

      await router.navigate({ to: '/new' })
      expect(router.state.location.pathname).toBe('/signup')
    },
  )

  test('requests can share the options of a redirect', async () => {
    const toLogin = { to: '/login', headers: { 'x-reason': 'guest' } } as const
    const createRouter = (basepath: string) => {
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        beforeLoad: () => {
          throw redirect(toLogin)
        },
      })
      const loginRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/login',
      })
      return createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute, loginRoute]),
        history: createMemoryHistory(),
        basepath,
        isServer: true,
      })
    }

    for (const basepath of ['/de', '/en']) {
      const response = await loadServerResponse(
        createRouter(basepath),
        `${basepath}/page`,
      )

      expect(response.status).toBe(307)
      expect(response.headers.get('Location')).toBe(`${basepath}/login`)
      expect(response.headers.get('x-reason')).toBe('guest')
    }
  })

  test.each([
    [
      'https://ja.example/記事?q=検索',
      'https://ja.example/%E8%A8%98%E4%BA%8B?q=%E6%A4%9C%E7%B4%A2',
    ],
    [' /記事 ', '/%E8%A8%98%E4%BA%8B'],
    // Browsers do not strip this whitespace: `//other.example` would leave.
    ['\u00a0//other.example', '%C2%A0//other.example'],
    ['\u3000//other.example', '%E3%80%80//other.example'],
  ])('a server redirects to %j', async (href, location) => {
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => redirect({ href }),
    })

    const response = await loadServerResponse(
      createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory(),
        isServer: true,
      }),
      '/page',
    )

    expect(response.status).toBe(307)
    expect(response.headers.get('Location')).toBe(location)
  })

  test.each([
    { href: '/a\0b' },
    { href: '/\ud800' },
    { href: '/login', statusCode: 700 },
  ])(
    'a redirect that has no HTTP response fails its route: %j',
    async (options) => {
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        loader: () => redirect(options),
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory(),
        isServer: true,
      })

      const response = await loadServerResponse(router, '/page')

      expect(response.status).toBe(500)
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: pageRoute.id,
        status: 'error',
        error: expect.any(Error),
      })
    },
  )

  test('is not sent to the browser as data', () => {
    const headers = { 'set-cookie': 'session=secret' }

    expect(() =>
      serialize({ user: redirect({ to: '/login', headers }) }),
    ).toThrow('cannot be parsed/serialized')
  })

  test('a server sends the status and every header', async () => {
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      beforeLoad: () =>
        redirect({
          to: '/page',
          search: { session: 'expired' },
          code: 303,
          headers: [
            ['set-cookie', 'session=; Max-Age=0'],
            ['set-cookie', 'notice=expired'],
          ],
        }),
    })

    const response = await loadServerResponse(
      createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory(),
        isServer: true,
      }),
      '/page',
    )

    expect(response.status).toBe(303)
    expect(response.headers.get('Location')).toBe('/page?session=expired')
    expect(response.headers.getSetCookie()).toEqual([
      'session=; Max-Age=0',
      'notice=expired',
    ])
  })

  test.each([
    {
      name: 'an iterator',
      getHeaders: (upstream: Headers) => upstream.entries(),
    },
    {
      name: 'headers that change later',
      getHeaders: (upstream: Headers) => upstream,
    },
  ])('keeps the headers of $name', async ({ getHeaders }) => {
    const upstream = new Headers([
      ['set-cookie', 'session=; Max-Age=0'],
      ['set-cookie', 'notice=expired'],
    ])
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      beforeLoad: () => {
        const toLogin = redirect({
          href: '/login',
          headers: getHeaders(upstream) as HeadersInit,
        })
        upstream.set('set-cookie', 'session=other')
        throw toLogin
      },
    })

    const response = await loadServerResponse(
      createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory(),
        isServer: true,
      }),
      '/page',
    )

    expect(response.headers.get('Location')).toBe('/login')
    expect(response.headers.getSetCookie()).toEqual([
      'session=; Max-Age=0',
      'notice=expired',
    ])
  })

  test('a browser redirects to a URL outside of Latin-1', async () => {
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      loader: () => redirect({ href: '/記事?q=検索' }),
    })
    const articleRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/記事',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute, articleRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: articleRoute.id,
      status: 'success',
      search: { q: '検索' },
    })
  })

  test('recognizes a redirect from another copy of the package', async () => {
    vi.resetModules()
    const copy = await import('../src')

    expect(copy.redirect).not.toBe(redirect)
    expect(isRedirect(copy.redirect({ to: '/login' }))).toBe(true)
  })
})
