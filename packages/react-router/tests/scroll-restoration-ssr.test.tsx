import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import ReactDOMServer from 'react-dom/server'
import { storageKey } from '@tanstack/router-core'
import {
  HeadContent,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { HeadContent as DevHeadContent } from '../src/HeadContent.dev'

afterEach(() => {
  cleanup()
  document.head.innerHTML = ''
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('style')
  vi.restoreAllMocks()
})

describe('SSR scroll restoration emission order and hydration', () => {
  test.each([
    ['HeadContent', HeadContent],
    ['HeadContent.dev', DevHeadContent],
  ] as const)(
    'emits scroll restoration script once in <head> before body content and hydrates cleanly (%s)',
    async (_label, HeadComponent) => {
      const createTree = () => {
        const rootRoute = createRootRoute({
          head: () => ({
            meta: [{ title: 'Scroll SSR Test' }],
            links: [{ rel: 'stylesheet', href: '/app.css' }],
          }),
          component: () => (
            <html>
              <head>
                <HeadComponent />
              </head>
              <body>
                <header>Site Header</header>
                <main>
                  <Outlet />
                </main>
                <footer>Site Footer</footer>
              </body>
            </html>
          ),
        })
        const indexRoute = createRoute({
          path: '/',
          getParentRoute: () => rootRoute,
          component: () => (
            <article data-testid="page-body">Body Content</article>
          ),
        })
        return rootRoute.addChildren([indexRoute])
      }

      const serverRouter = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: createTree(),
        isServer: true,
        scrollRestoration: true,
        ssr: { nonce: 'scroll-nonce' },
      })
      await serverRouter.load()

      const html = ReactDOMServer.renderToString(
        <RouterProvider router={serverRouter} />,
      )
      const parsed = new DOMParser().parseFromString(html, 'text/html')

      const headScripts = Array.from(
        parsed.head.querySelectorAll('script'),
      ).filter((s) => s.textContent?.includes(storageKey))
      const bodyScripts = Array.from(
        parsed.body.querySelectorAll('script'),
      ).filter((s) => s.textContent?.includes(storageKey))

      // Emitted once in <head> before <body>, never duplicated in <body>.
      expect(headScripts).toHaveLength(1)
      expect(bodyScripts).toHaveLength(0)
      expect(headScripts[0]?.getAttribute('nonce')).toBe('scroll-nonce')
      expect(headScripts[0]?.textContent).toContain(
        'document.currentScript.remove()',
      )

      // Simulate browser parsing: inline self-removing script executes and removes itself before hydration.
      headScripts[0]!.remove()

      document.head.innerHTML = parsed.head.innerHTML
      document.body.innerHTML = parsed.body.innerHTML

      const clientRouter = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: createTree(),
        scrollRestoration: true,
        ssr: { nonce: 'scroll-nonce' },
      })
      clientRouter.ssr = { manifest: { routes: {} } }
      await clientRouter.load()

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const recoverableErrors: Array<unknown> = []
      let root: ReturnType<typeof hydrateRoot> | undefined

      try {
        await act(async () => {
          root = hydrateRoot(
            document,
            <RouterProvider router={clientRouter} />,
            {
              onRecoverableError: (err) => {
                recoverableErrors.push(err)
              },
            },
          )
          await Promise.resolve()
        })

        expect(recoverableErrors).toEqual([])
        expect(errorSpy).not.toHaveBeenCalled()
        expect(
          document.querySelector('[data-testid="page-body"]')?.textContent,
        ).toBe('Body Content')
      } finally {
        if (root) {
          await act(() => root!.unmount())
        }
        errorSpy.mockRestore()
      }
    },
  )

  test('emits scroll restoration script before child content when HeadContent is not rendered', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <main>
          <Outlet />
        </main>
      ),
    })
    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <section data-testid="child">Child Content</section>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
      scrollRestoration: true,
      ssr: { nonce: 'fallback-nonce' },
    })
    await router.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    const scriptIndex = html.indexOf(storageKey)
    const contentIndex = html.indexOf('Child Content')

    expect(scriptIndex).toBeGreaterThan(-1)
    expect(contentIndex).toBeGreaterThan(-1)
    expect(scriptIndex).toBeLessThan(contentIndex)
  })

  test('does not emit scroll restoration script when scrollRestoration is disabled or filtered out', async () => {
    for (const scrollRestoration of [false, () => false] as const) {
      const rootRoute = createRootRoute({
        component: () => (
          <html>
            <head>
              <HeadContent />
            </head>
            <body>
              <Outlet />
            </body>
          </html>
        ),
      })
      const indexRoute = createRoute({
        path: '/',
        getParentRoute: () => rootRoute,
        component: () => <div>Body</div>,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute.addChildren([indexRoute]),
        isServer: true,
        scrollRestoration,
      })
      await router.load()

      const html = ReactDOMServer.renderToString(
        <RouterProvider router={router} />,
      )
      expect(html).not.toContain(storageKey)
    }
  })

  test('deduplicates bi-directionally when Outlet renders before HeadContent or HeadContent is duplicated', async () => {
    for (const renderLayout of [
      () => (
        <div>
          <main>
            <Outlet />
          </main>
          <HeadContent />
        </div>
      ),
      () => (
        <html>
          <head>
            <HeadContent />
            <HeadContent />
          </head>
          <body>
            <Outlet />
          </body>
        </html>
      ),
    ]) {
      const rootRoute = createRootRoute({
        component: renderLayout,
      })
      const indexRoute = createRoute({
        path: '/',
        getParentRoute: () => rootRoute,
        component: () => <article>Deduplicated Body</article>,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute.addChildren([indexRoute]),
        isServer: true,
        scrollRestoration: true,
      })
      await router.load()

      const html = ReactDOMServer.renderToString(
        <RouterProvider router={router} />,
      )
      const matches = html.match(new RegExp(storageKey, 'g')) ?? []
      expect(matches).toHaveLength(1)
    }
  })
})
