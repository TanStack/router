import { createMemoryHistory } from '@tanstack/history'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute, redirect } from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.unstubAllGlobals()
})

// A document redirect hands off to `window.location`. When the page is not
// unloaded (cancelled beforeunload prompt, download, mailto:), the router
// must not stay pending.
describe('document redirects that do not unload the page', () => {
  test.each([
    [
      'beforeLoad',
      'same-origin reloadDocument',
      { to: '/target', reloadDocument: true },
    ],
    [
      'loader',
      'same-origin reloadDocument',
      { to: '/target', reloadDocument: true },
    ],
    ['loader', 'external href', { href: 'https://other.example/target' }],
    [
      'loader',
      'mailto: href',
      { href: 'mailto:support@example.com', reloadDocument: true },
    ],
  ] as const)(
    '%s %s settles on the rendered location',
    async (hook, _name, redirectOptions) => {
      const rootRoute = new BaseRootRoute({})
      const indexRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/',
      })
      const outRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/out',
        [hook]: () => {
          throw redirect(redirectOptions as any)
        },
      })
      const targetRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/target',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([indexRoute, outRoute, targetRoute]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        origin: 'https://example.com',
        isServer: false,
      })
      // The browser keeps the page: navigation APIs are called but nothing
      // unloads.
      const windowLocation = { href: '', replace: vi.fn() }
      vi.stubGlobal('window', { location: windowLocation })

      await router.load()
      expect(router.state.status).toBe('idle')

      await router.navigate({ to: '/out' })

      expect(windowLocation.replace).toHaveBeenCalledTimes(1)
      expect(router.state.status).toBe('idle')
      expect(router.state.isLoading).toBe(false)
      expect(router.state.location.pathname).toBe('/')
      expect(router.state.resolvedLocation?.pathname).toBe('/')
      expect(router.state.matches.map((match) => match.routeId)).toEqual([
        '__root__',
        '/',
      ])

      // Later navigations behave normally.
      await router.navigate({ to: '/target' })
      expect(router.state.status).toBe('idle')
      expect(router.state.location.pathname).toBe('/target')
      expect(router.state.resolvedLocation?.pathname).toBe('/target')
    },
  )

  test('a client-side redirect still commits its target', async () => {
    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const outRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/out',
      loader: () => {
        throw redirect({ to: '/target' })
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([indexRoute, outRoute, targetRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: false,
    })

    await router.load()
    await router.navigate({ to: '/out' })

    expect(router.state.status).toBe('idle')
    expect(router.state.location.pathname).toBe('/target')
    expect(router.state.resolvedLocation?.pathname).toBe('/target')
  })
})
