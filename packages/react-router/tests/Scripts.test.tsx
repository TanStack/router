import * as React from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { createPortal } from 'react-dom'
import ReactDOMServer from 'react-dom/server'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import { dehydrateSsrMatchId } from '../../router-core/src/ssr/ssr-match-id'

import {
  HeadContent,
  Link,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { Scripts } from '../src/Scripts'
import type { Manifest } from '@tanstack/router-core'

// React 19 keeps stylesheet resources keyed by href alive for the lifetime of
// the test module, so these tests use explicit asset URLs to avoid collisions
// between cases even though Testing Library cleanup runs after each test.
const createTestManifest = (
  routeId: string,
  options?: {
    stylesheetHref?: string
    preloadHref?: string
    scriptFormat?: Manifest['scriptFormat']
  },
) =>
  ({
    ...(options?.scriptFormat ? { scriptFormat: options.scriptFormat } : {}),
    routes: {
      [routeId]: {
        preloads: [options?.preloadHref ?? '/main.js'],
        css: [options?.stylesheetHref ?? '/main.css'],
      },
    },
  }) satisfies Manifest

const browserHistories: Array<ReturnType<typeof createBrowserHistory>> = []

const createTestBrowserHistory = () => {
  const history = createBrowserHistory()
  browserHistories.push(history)
  return history
}

afterEach(() => {
  cleanup()
  browserHistories.splice(0).forEach((history) => history.destroy())
  window.history.replaceState(null, 'root', '/')
  delete window.$_TSR
})

describe('ssr scripts', () => {
  test('it works', async () => {
    const rootRoute = createRootRoute({
      head: () => {
        return {
          scripts: [
            {
              src: 'script.js',
            },
            {
              src: 'script2.js',
            },
          ],
        }
      },
      component: () => {
        return (
          <div>
            <div data-testid="root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      head: () => {
        return {
          scripts: [
            {
              src: 'script3.js',
            },
          ],
        }
      },
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    await router.load()

    expect(router.state.matches.map((d) => d.headScripts).flat(1)).toEqual([
      { src: 'script.js' },
      { src: 'script2.js' },
      { src: 'script3.js' },
    ])
  })

  test('excludes `undefined` script values', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        { src: 'script.js' },
        undefined, // 'script2.js' opted out by certain conditions, such as `NODE_ENV=production`.
      ],
      component: () => {
        return (
          <div>
            <div data-testid="root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      scripts: () => [{ src: 'script3.js' }],
      component: () => {
        return <div data-testid="index">index</div>
      },
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    await router.load()

    expect(router.state.matches.map((d) => d.scripts).flat(1)).toEqual([
      { src: 'script.js' },
      undefined,
      { src: 'script3.js' },
    ])

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    expect(html).toContain('<script src="script.js"></script>')
    expect(html).toContain('<script src="script3.js"></script>')
    expect(html).not.toContain('script2.js')
  })
})

describe('scripts with async/defer attributes', () => {
  test('server renders scripts with async/defer attributes in output', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          src: 'script.js',
          async: true,
        },
        {
          src: 'script2.js',
          defer: true,
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="server-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => {
        return <div data-testid="server-index">index</div>
      },
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    await router.load()

    // Use ReactDOMServer.renderToString to test actual server output
    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )

    expect(html).toMatch(/<script[^>]*src="script\.js"[^>]*async=""/)
    expect(html).toMatch(/<script[^>]*src="script2\.js"[^>]*defer=""/)
  })

  test('server keeps manifest src scripts in document order', async () => {
    const clientEntryAsset = {
      attrs: {
        src: '/entry.js',
        type: 'module',
        async: true,
      },
    } satisfies NonNullable<Manifest['routes'][string]['scripts']>[number]

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <html>
            <head />
            <body>
              <main data-testid="content">content</main>
              <Outlet />
              <Scripts />
            </body>
          </html>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })
    router.ssr = {
      manifest: {
        routes: {
          [rootRoute.id]: {
            scripts: [clientEntryAsset],
          },
        },
      },
    }

    await router.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    const contentIndex = html.indexOf('<main data-testid="content">')
    const scriptIndex = html.indexOf('src="/entry.js"')

    expect(contentIndex).toBeGreaterThan(-1)
    expect(scriptIndex).toBeGreaterThan(contentIndex)
    expect(html).not.toContain('client-entry')
  })

  test('client renders scripts with attributes (including async/defer)', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          src: 'script.js',
          async: true,
          crossOrigin: 'anonymous',
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="async-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => {
        return <div data-testid="async-index">index</div>
      },
    })

    // Clear head and any leftover body scripts between tests.
    document.head.innerHTML = ''
    document.querySelectorAll('body script').forEach((s) => s.remove())

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: false, // Client-side rendering
    })

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    expect(await screen.findByTestId('async-root')).toBeInTheDocument()

    const script = document.querySelector('script[src="script.js"]')
    expect(script).toBeTruthy()

    // Attributes are preserved on the client.
    expect(script?.getAttribute('src')).toBe('script.js')
    expect(script?.hasAttribute('async')).toBe(true)
    expect(script?.getAttribute('crossorigin')).toBe('anonymous')
  })

  test('server composes initial hydration scripts around route and manifest scripts in order', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [{ src: '/root-route.js' }],
      component: () => (
        <html>
          <head />
          <body>
            <Outlet />
            <Scripts />
          </body>
        </html>
      ),
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      scripts: () => [{ src: '/index-route.js' }],
      component: () => <main>home</main>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
      ssr: { nonce: 'ssr-nonce' },
    })

    const manifest: Manifest = {
      routes: {
        [rootRoute.id]: {
          scripts: [{ attrs: { src: '/root-manifest.js', async: true } }],
        },
        [indexRoute.id]: {
          scripts: [{ attrs: { src: '/index-manifest.js' } }],
        },
      },
    }

    attachRouterServerSsrUtils({ router, manifest })

    try {
      await router.load()
      await router.serverSsr!.dehydrate()

      const html = ReactDOMServer.renderToString(
        <RouterProvider router={router} />,
      )

      const hydrationIdx = html.indexOf('$_TSR')
      const rootRouteIdx = html.indexOf('src="/root-route.js"')
      const indexRouteIdx = html.indexOf('src="/index-route.js"')
      const rootManifestIdx = html.indexOf('src="/root-manifest.js"')
      const indexManifestIdx = html.indexOf('src="/index-manifest.js"')
      const boundaryIdx = html.indexOf('$tsr-stream-boundary')

      expect(hydrationIdx).toBeGreaterThan(-1)
      expect(rootRouteIdx).toBeGreaterThan(hydrationIdx)
      expect(indexRouteIdx).toBeGreaterThan(rootRouteIdx)
      expect(rootManifestIdx).toBeGreaterThan(indexRouteIdx)
      expect(indexManifestIdx).toBeGreaterThan(rootManifestIdx)
      expect(boundaryIdx).toBeGreaterThan(indexManifestIdx)
    } finally {
      router.serverSsr?.cleanup()
    }
  })

  test('client renders route scripts before manifest scripts across matches', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        { id: 'root-route-script', type: 'application/json', children: 'r1' },
      ],
      component: () => (
        <div>
          <Outlet />
          <Scripts />
        </div>
      ),
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      scripts: () => [
        { id: 'index-route-script', type: 'application/json', children: 'r2' },
      ],
      component: () => <div data-testid="client-order-index">index</div>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: false,
    })
    router.ssr = {
      manifest: {
        routes: {
          [rootRoute.id]: {
            scripts: [
              {
                attrs: { id: 'root-manifest-script', type: 'application/json' },
                children: 'm1',
              },
            ],
          },
          [indexRoute.id]: {
            scripts: [
              {
                attrs: {
                  id: 'index-manifest-script',
                  type: 'application/json',
                },
                children: 'm2',
              },
            ],
          },
        },
      },
    }

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )
    expect(await screen.findByTestId('client-order-index')).toBeInTheDocument()

    const ids = Array.from(container.querySelectorAll('script[id]')).map(
      (el) => el.id,
    )
    expect(ids).toEqual([
      'root-route-script',
      'index-route-script',
      'root-manifest-script',
      'index-manifest-script',
    ])
  })
})

describe('ssr HeadContent', () => {
  test('renders descendant assets during a data-only hydration handoff', async () => {
    const rootRoute = createRootRoute({})
    const dataOnlyRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/report',
      ssr: 'data-only',
      loader: () => 'report',
    })
    const childRoute = createRoute({
      getParentRoute: () => dataOnlyRoute,
      path: '/details',
      loader: () => 'details',
      head: () => ({
        meta: [{ name: 'data-only-child', content: 'visible' }],
        links: [{ rel: 'preload', href: '/data-only-head-link.js' }],
        styles: [
          {
            id: 'data-only-route-style',
            children: '.data-only-child { color: green }',
          },
        ],
        scripts: [
          {
            id: 'data-only-head-script',
            type: 'application/json',
            children: '{"source":"head"}',
          },
        ],
      }),
      scripts: () => [
        {
          id: 'data-only-body-script',
          type: 'application/json',
          children: '{"source":"body"}',
        },
      ],
    })
    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/report/details'],
      }),
      routeTree: rootRoute.addChildren([
        dataOnlyRoute.addChildren([childRoute]),
      ]),
    })
    const matches = router.matchRoutes(router.latestLocation)
    window.$_TSR = {
      router: {
        dehydratedData: {},
        manifest: {
          routes: {
            [childRoute.id]: {
              css: ['/data-only-manifest.css'],
              preloads: ['/data-only-manifest.js'],
              scripts: [
                {
                  attrs: {
                    id: 'data-only-manifest-script',
                    type: 'application/json',
                  },
                  children: '{"source":"manifest"}',
                },
              ],
            },
          },
        },
        matches: matches.map((match, index) => ({
          i: dehydrateSsrMatchId(match.id),
          s: 'success',
          ssr: index === 1 ? 'data-only' : true,
          l: index ? (index === 1 ? 'report' : 'details') : undefined,
          u: Date.now(),
        })),
      },
      h: vi.fn(),
      e: vi.fn(),
      c: vi.fn(),
      p: vi.fn(),
      buffer: [],
    }

    await hydrate(router)

    expect(router.state.matches.map((match) => match.status)).toEqual([
      'success',
      'pending',
      'success',
    ])
    render(
      <RouterContextProvider router={router}>
        <HeadContent />
        <Scripts />
      </RouterContextProvider>,
    )

    expect(
      document.querySelector('meta[name="data-only-child"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('link[href="/data-only-head-link.js"]'),
    ).not.toBeNull()
    expect(document.querySelector('#data-only-route-style')).not.toBeNull()
    expect(document.querySelector('#data-only-head-script')).not.toBeNull()
    expect(document.querySelector('#data-only-body-script')).not.toBeNull()
    expect(
      document.querySelector('link[href="/data-only-manifest.css"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('link[href="/data-only-manifest.js"]'),
    ).not.toBeNull()
    expect(document.querySelector('#data-only-manifest-script')).not.toBeNull()
  })

  test('derives title, dedupes meta, and allows non-loader HeadContent', async () => {
    const rootRoute = createRootRoute({
      loader: () =>
        new Promise((r) => setTimeout(r, 1)).then(() => ({
          description: 'Root',
        })),
      head: ({ loaderData }) => {
        return {
          meta: [
            {
              title: 'Root',
            },
            {
              name: 'description',
              content: loaderData?.description,
            },
            {
              name: 'image',
              content: 'image.jpg',
            },
            {
              property: 'og:image',
              content: 'root-image.jpg',
            },
            {
              property: 'og:description',
              content: 'Root description',
            },
          ],
        }
      },
      component: () => {
        return <HeadContent />
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      loader: () =>
        new Promise((r) => setTimeout(r, 2)).then(() => ({
          description: 'Index',
        })),
      head: ({ loaderData }) => {
        return {
          meta: [
            {
              title: 'Index',
            },
            {
              name: 'description',
              content: loaderData?.description,
            },
            {
              name: 'last-modified',
              content: '2021-10-10',
            },
            {
              property: 'og:image',
              content: 'index-image.jpg',
            },
          ],
        }
      },
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    await router.load()

    expect(router.state.matches.map((d) => d.meta).flat(1)).toEqual([
      { title: 'Root' },
      { name: 'description', content: 'Root' },
      { name: 'image', content: 'image.jpg' },
      { property: 'og:image', content: 'root-image.jpg' },
      { property: 'og:description', content: 'Root description' },
      { title: 'Index' },
      { name: 'description', content: 'Index' },
      { name: 'last-modified', content: '2021-10-10' },
      { property: 'og:image', content: 'index-image.jpg' },
    ])

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    expect(html).toEqual(
      `<title>Index</title><meta name="image" content="image.jpg"/><meta property="og:description" content="Root description"/><meta name="description" content="Index"/><meta name="last-modified" content="2021-10-10"/><meta property="og:image" content="index-image.jpg"/>`,
    )
  })

  test('renders manifest module preloads with low fetch priority', async () => {
    const preloadHref = '/low-priority-module.js'
    const rootRoute = createRootRoute({
      component: () => <HeadContent />,
    })
    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    router.ssr = {
      manifest: createTestManifest(rootRoute.id, { preloadHref }),
    }

    await router.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    expect(html).toContain(
      `<link rel="modulepreload" href="${preloadHref}" fetchPriority="low"/>`,
    )
  })

  test('keeps manifest stylesheet links mounted when history state changes', async () => {
    const history = createTestBrowserHistory()
    const stylesheetHref = '/history-state.css'

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(<HeadContent />, document.head)}
            <button
              onClick={() => {
                window.history.replaceState(
                  { slideId: 'slide-2' },
                  '',
                  window.location.href,
                )
              }}
            >
              Replace state
            </button>
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    router.ssr = {
      manifest: createTestManifest(rootRoute.id, {
        stylesheetHref,
      }),
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    const getStylesheetLink = () =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).find(
        (link) => link.getAttribute('href') === stylesheetHref,
      )

    await waitFor(() => {
      expect(getStylesheetLink()).toBeInstanceOf(HTMLLinkElement)
    })

    const initialLink = getStylesheetLink()
    expect(initialLink).toBeInstanceOf(HTMLLinkElement)

    fireEvent.click(screen.getByRole('button', { name: 'Replace state' }))

    await waitFor(() => {
      expect(router.state.location.state).toMatchObject({
        slideId: 'slide-2',
      })
    })

    expect(getStylesheetLink()).toBe(initialLink)
    expect(
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter(
        (link) => link.getAttribute('href') === stylesheetHref,
      ),
    ).toHaveLength(1)
  })

  test('applies assetCrossOrigin to manifest stylesheets and preloads', async () => {
    const history = createTestBrowserHistory()
    const stylesheetHref = '/asset-cross-origin.css'
    const preloadHref = '/asset-cross-origin.js'

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(
              <HeadContent
                assetCrossOrigin={{
                  script: 'anonymous',
                  stylesheet: 'use-credentials',
                }}
              />,
              document.head,
            )}
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    router.ssr = {
      manifest: createTestManifest(rootRoute.id, {
        stylesheetHref,
        preloadHref,
      }),
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    await waitFor(() => {
      expect(
        document.head.querySelector(
          `link[rel="stylesheet"][href="${stylesheetHref}"]`,
        ),
      ).toBeTruthy()
      expect(
        document.head.querySelector(
          `link[rel="modulepreload"][href="${preloadHref}"]`,
        ),
      ).toBeTruthy()
    })

    expect(
      document.head
        .querySelector(`link[rel="stylesheet"][href="${stylesheetHref}"]`)
        ?.getAttribute('crossorigin'),
    ).toBe('use-credentials')
    expect(
      document.head
        .querySelector(`link[rel="modulepreload"][href="${preloadHref}"]`)
        ?.getAttribute('crossorigin'),
    ).toBe('anonymous')
  })

  test('renders runtime manifest inlineStyle', async () => {
    const history = createTestBrowserHistory()

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(<HeadContent />, document.head)}
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    router.ssr = {
      manifest: {
        inlineStyle: {
          attrs: { id: 'runtime-inline-style' },
          children: '.runtime{color:red}',
        },
        routes: {
          [rootRoute.id]: {},
        },
      },
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    await waitFor(() => {
      expect(
        document.head.querySelector('style#runtime-inline-style'),
      ).toBeTruthy()
    })

    expect(
      document.head.querySelector('style#runtime-inline-style')?.textContent,
    ).toBe('.runtime{color:red}')
  })

  test('renders iife manifest preloads as low priority script links', async () => {
    const history = createTestBrowserHistory()
    const preloadHref = '/iife-preload.js'

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(<HeadContent />, document.head)}
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    router.ssr = {
      manifest: createTestManifest(rootRoute.id, {
        preloadHref,
        scriptFormat: 'iife',
      }),
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    await waitFor(() => {
      expect(
        document.head.querySelector(
          `link[rel="preload"][as="script"][href="${preloadHref}"]`,
        ),
      ).toBeTruthy()
    })

    expect(
      document.head.querySelector(
        `link[rel="modulepreload"][href="${preloadHref}"]`,
      ),
    ).toBeFalsy()
    expect(
      document.head
        .querySelector(
          `link[rel="preload"][as="script"][href="${preloadHref}"]`,
        )
        ?.getAttribute('fetchpriority'),
    ).toBe('low')
  })

  test('assetCrossOrigin overrides manifest crossOrigin values', async () => {
    const history = createTestBrowserHistory()
    const stylesheetHref = '/override-cross-origin.css'
    const preloadHref = '/override-cross-origin.js'

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(
              <HeadContent assetCrossOrigin="anonymous" />,
              document.head,
            )}
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    router.ssr = {
      manifest: {
        routes: {
          [rootRoute.id]: {
            preloads: [
              { href: preloadHref, crossOrigin: 'use-credentials' as const },
            ],
            css: [
              {
                href: stylesheetHref,
                crossOrigin: 'use-credentials',
              },
            ],
          },
        },
      } as any,
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    await waitFor(() => {
      expect(
        document.head.querySelector(
          `link[rel="stylesheet"][href="${stylesheetHref}"]`,
        ),
      ).toBeTruthy()
      expect(
        document.head.querySelector(
          `link[rel="modulepreload"][href="${preloadHref}"]`,
        ),
      ).toBeTruthy()
    })

    expect(
      document.head
        .querySelector(`link[rel="stylesheet"][href="${stylesheetHref}"]`)
        ?.getAttribute('crossorigin'),
    ).toBe('anonymous')
    expect(
      document.head
        .querySelector(`link[rel="modulepreload"][href="${preloadHref}"]`)
        ?.getAttribute('crossorigin'),
    ).toBe('anonymous')
  })

  test('keeps manifest stylesheet links mounted across repeated Link navigations', async () => {
    const history = createTestBrowserHistory()
    const stylesheetHref = '/repeated-nav.css'

    const rootRoute = createRootRoute({
      component: () => {
        return (
          <>
            {createPortal(<HeadContent />, document.head)}
            <Outlet />
          </>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <Link to="/about">Go to about page</Link>,
    })

    const aboutRoute = createRoute({
      path: '/about',
      getParentRoute: () => rootRoute,
      component: () => <Link to="/">Back to home</Link>,
    })

    const router = createRouter({
      history,
      routeTree: rootRoute.addChildren([indexRoute, aboutRoute]),
    })

    router.ssr = {
      manifest: createTestManifest(rootRoute.id, {
        stylesheetHref,
      }),
    }

    await router.load()

    await act(() => render(<RouterProvider router={router} />))

    const getStylesheetLink = () =>
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).find(
        (link) => link.getAttribute('href') === stylesheetHref,
      )

    await waitFor(() => {
      expect(getStylesheetLink()).toBeInstanceOf(HTMLLinkElement)
    })

    const initialLink = getStylesheetLink()
    expect(initialLink).toBeInstanceOf(HTMLLinkElement)

    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('link', { name: 'Go to about page' }))

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/about')
      })

      await screen.findByRole('link', { name: 'Back to home' })

      fireEvent.click(screen.getByRole('link', { name: 'Back to home' }))

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/')
      })

      await screen.findByRole('link', { name: 'Go to about page' })
    }

    expect(getStylesheetLink()).toBe(initialLink)
    expect(
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).filter(
        (link) => link.getAttribute('href') === stylesheetHref,
      ),
    ).toHaveLength(1)
  })

  test('does not render retained descendant assets past a terminal parent boundary', async () => {
    let failParent = false
    const childHeadScript = '{"source":"child-head"}'
    const childBodyScript = '{"source":"child-body"}'
    const childManifestScript = '{"source":"child-manifest"}'
    const childPreload = '/terminal-child-preload.js'
    const childHeadLink = '/terminal-child-head-link.js'
    const rootRoute = createRootRoute({
      component: () => (
        <>
          {createPortal(<HeadContent />, document.head)}
          <Outlet />
          <Scripts />
        </>
      ),
    })
    const parentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      shouldReload: true,
      loader: () => {
        if (failParent) {
          throw new Error('parent failed')
        }
      },
      component: Outlet,
      errorComponent: () => <div>Parent error</div>,
    })
    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      head: () => ({
        meta: [{ name: 'terminal-child', content: 'visible' }],
        links: [{ rel: 'preload', href: childHeadLink }],
        styles: [{ children: '.terminal-child { color: red }' }],
        scripts: [{ type: 'application/ld+json', children: childHeadScript }],
      }),
      scripts: () => [
        { type: 'application/ld+json', children: childBodyScript },
      ],
      component: () => <div>Child content</div>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    })
    router.ssr = {
      manifest: {
        routes: {
          [childRoute.id]: {
            preloads: [childPreload],
            scripts: [
              {
                attrs: { type: 'application/ld+json' },
                children: childManifestScript,
              },
            ],
          },
        },
      },
    }

    await router.load()
    await act(() => render(<RouterProvider router={router} />))

    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="terminal-child"]'),
      ).not.toBeNull()
      expect(
        document.head.querySelector(`link[href="${childPreload}"]`),
      ).not.toBeNull()
      expect(
        document.head.querySelector(`link[href="${childHeadLink}"]`),
      ).not.toBeNull()
      expect(document.head.textContent).toContain(
        '.terminal-child { color: red }',
      )
      expect(document.documentElement.textContent).toContain(childHeadScript)
      expect(document.documentElement.textContent).toContain(childBodyScript)
      expect(document.documentElement.textContent).toContain(
        childManifestScript,
      )
    })

    failParent = true
    await act(() => router.invalidate())
    await screen.findByText('Parent error')

    expect(router.state.matches).toHaveLength(3)
    expect(router.state.matches[1]).toMatchObject({
      routeId: parentRoute.id,
      status: 'error',
    })
    expect(router.state.matches[2]).toMatchObject({
      routeId: childRoute.id,
      meta: [{ name: 'terminal-child', content: 'visible' }],
      scripts: [{ type: 'application/ld+json', children: childBodyScript }],
    })
    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="terminal-child"]'),
      ).toBeNull()
      expect(
        document.head.querySelector(`link[href="${childPreload}"]`),
      ).toBeNull()
      expect(
        document.head.querySelector(`link[href="${childHeadLink}"]`),
      ).toBeNull()
      expect(document.head.textContent).not.toContain(
        '.terminal-child { color: red }',
      )
      expect(document.documentElement.textContent).not.toContain(
        childHeadScript,
      )
      expect(document.documentElement.textContent).not.toContain(
        childBodyScript,
      )
      expect(document.documentElement.textContent).not.toContain(
        childManifestScript,
      )
    })
  })
})

describe('data script rendering', () => {
  test('data script renders content on server (SSR)', async () => {
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Test Article',
    })

    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: 'application/ld+json',
          children: jsonLd,
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="ssr-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })

    await router.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )

    expect(html).toContain('application/ld+json')
    expect(html).toContain(jsonLd)
  })

  test('data script preserves content on client', async () => {
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Test',
    })

    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: 'application/ld+json',
          children: jsonLd,
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="data-client-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="data-client-root"]')
    expect(rootEl).not.toBeNull()

    const scriptEl = container.querySelector(
      'script[type="application/ld+json"]',
    )
    expect(scriptEl).not.toBeNull()
    expect(scriptEl!.innerHTML).toBe(jsonLd)
  })

  test('executable script is injected into document.head via useEffect on client', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          children: 'console.log("hello")',
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="exec-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="exec-root"]')
    expect(rootEl).not.toBeNull()

    // Executable inline scripts are injected into document.head via useEffect,
    // not rendered in the React tree on the client.
    const headScript = document.head.querySelector(
      'script:not([type]):not([src])',
    )
    expect(headScript).not.toBeNull()
    expect(headScript!.textContent).toBe('console.log("hello")')
  })

  test('module script is injected into document.head via useEffect on client', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: 'module',
          children: 'import { foo } from "./foo.js"',
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="module-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="module-root"]')
    expect(rootEl).not.toBeNull()

    // Module scripts are injected into document.head via useEffect,
    // not rendered in the React tree on the client.
    const moduleScript = document.head.querySelector('script[type="module"]')
    expect(moduleScript).not.toBeNull()
    expect(moduleScript!.textContent).toBe('import { foo } from "./foo.js"')
  })

  test('application/json data script preserves content', async () => {
    const jsonData = JSON.stringify({ config: { theme: 'dark' } })

    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: 'application/json',
          children: jsonData,
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="json-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="json-root"]')
    expect(rootEl).not.toBeNull()

    const scriptEl = container.querySelector('script[type="application/json"]')
    expect(scriptEl).not.toBeNull()
    expect(scriptEl!.innerHTML).toBe(jsonData)
  })

  test('data script does not duplicate into document.head', async () => {
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Test Org',
    })

    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: 'application/ld+json',
          children: jsonLd,
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="dup-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="dup-root"]')
    expect(rootEl).not.toBeNull()

    // Data scripts should NOT be duplicated into document.head by useEffect
    const headScripts = document.head.querySelectorAll(
      'script[type="application/ld+json"]',
    )
    expect(headScripts.length).toBe(0)

    // Should only exist once in the container
    const containerScripts = container.querySelectorAll(
      'script[type="application/ld+json"]',
    )
    expect(containerScripts.length).toBe(1)
    expect(containerScripts[0]!.innerHTML).toBe(jsonLd)
  })

  test('empty string type is treated as executable, injected via useEffect on client', async () => {
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          type: '',
          children: 'console.log("empty type")',
        },
      ],
      component: () => {
        return (
          <div>
            <div data-testid="empty-type-root">root</div>
            <Outlet />
            <Scripts />
          </div>
        )
      },
    })

    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
    })

    const router = createRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    await router.load()

    const { container } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    const rootEl = container.querySelector('[data-testid="empty-type-root"]')
    expect(rootEl).not.toBeNull()

    // Empty type = text/javascript per HTML spec. Executable scripts are
    // injected into document.head via useEffect on the client.
    const scriptEl = document.head.querySelector('script[type=""]')
    expect(scriptEl).not.toBeNull()
    expect(scriptEl!.textContent).toBe('console.log("empty type")')
  })
})

describe('client Scripts navigation work and updates', () => {
  test('avoids re-running Scripts selector on parent re-renders, skips re-renders on unchanged navigations, and updates on script or nonce changes', async () => {
    const onRender = vi.fn()
    let manifestReads = 0
    const rootRoute = createRootRoute({
      scripts: () => [
        {
          id: 'root-route-data',
          type: 'application/json',
          children: '{"root":true}',
        },
        {
          src: '/unchanged-root-script.js',
        },
      ],
      component: function Root() {
        const [count, setCount] = React.useState(0)
        return (
          <div>
            <button type="button" onClick={() => setCount((c) => c + 1)}>
              Bump {count}
            </button>
            <Outlet />
            <React.Profiler id="scripts" onRender={onRender}>
              <Scripts />
            </React.Profiler>
          </div>
        )
      },
    })

    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      component: () => (
        <div>
          <Link to="/second">Second</Link>
          <Link to="/third">Third</Link>
        </div>
      ),
    })

    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <Link to="/first">First</Link>,
    })

    const thirdRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/third',
      scripts: () => [
        {
          id: 'third-route-data',
          type: 'application/json',
          children: '{"third":true}',
        },
      ],
      component: () => <div>Third route</div>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      routeTree: rootRoute.addChildren([firstRoute, secondRoute, thirdRoute]),
      ssr: { nonce: 'initial-nonce' },
    })
    const manifestRoutes: Manifest['routes'] = {
      [rootRoute.id]: {
        scripts: [
          {
            attrs: {
              id: 'root-manifest-data',
              type: 'application/json',
            },
            children: '{"manifest":true}',
          },
        ],
      },
    }
    const manifest = {} as Manifest
    Object.defineProperty(manifest, 'routes', {
      enumerable: true,
      get: () => {
        manifestReads++
        return manifestRoutes
      },
    })
    router.ssr = { manifest }

    await router.load()
    const { container, rerender } = await act(() =>
      render(<RouterProvider router={router} />),
    )

    expect(
      container.querySelector('#root-route-data')?.getAttribute('nonce'),
    ).toBe('initial-nonce')
    expect(
      container.querySelector('#root-manifest-data')?.getAttribute('nonce'),
    ).toBe('initial-nonce')
    const initialRootScriptEl = document.head.querySelector(
      'script[src="/unchanged-root-script.js"]',
    )
    expect(initialRootScriptEl).not.toBeNull()

    const manifestReadsBeforeParentRerender = manifestReads
    fireEvent.click(screen.getByRole('button', { name: 'Bump 0' }))
    await screen.findByRole('button', { name: 'Bump 1' })
    expect(manifestReads).toBe(manifestReadsBeforeParentRerender)

    const rendersBeforeNav = onRender.mock.calls.length
    fireEvent.click(screen.getByRole('link', { name: 'Second' }))
    await screen.findByRole('link', { name: 'First' })
    expect(onRender.mock.calls.length).toBe(rendersBeforeNav)
    expect(
      document.head.querySelector('script[src="/unchanged-root-script.js"]'),
    ).toBe(initialRootScriptEl)

    router.update({
      ...router.options,
      ssr: { nonce: 'nav-nonce' },
    })
    fireEvent.click(screen.getByRole('link', { name: 'First' }))
    await screen.findByRole('link', { name: 'Third' })
    await waitFor(() => {
      expect(
        container.querySelector('#root-route-data')?.getAttribute('nonce'),
      ).toBe('nav-nonce')
      expect(
        container.querySelector('#root-manifest-data')?.getAttribute('nonce'),
      ).toBe('nav-nonce')
    })

    fireEvent.click(screen.getByRole('link', { name: 'Third' }))
    await screen.findByText('Third route')
    await waitFor(() => {
      expect(container.querySelector('#third-route-data')?.textContent).toBe(
        '{"third":true}',
      )
      expect(
        container.querySelector('#third-route-data')?.getAttribute('nonce'),
      ).toBe('nav-nonce')
    })

    await act(() =>
      rerender(
        <RouterProvider router={router} ssr={{ nonce: 'updated-nonce' }} />,
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Bump 1' }))
    await screen.findByRole('button', { name: 'Bump 2' })
    expect(
      container.querySelector('#root-route-data')?.getAttribute('nonce'),
    ).toBe('updated-nonce')
    expect(
      container.querySelector('#third-route-data')?.getAttribute('nonce'),
    ).toBe('updated-nonce')
    expect(
      container.querySelector('#root-manifest-data')?.getAttribute('nonce'),
    ).toBe('updated-nonce')
  })

  test('preserves duplicate executable script ownership and ignores undefined script attributes across navigations', async () => {
    const onRender = vi.fn()
    const rootRoute = createRootRoute({
      component: () => (
        <div>
          <Outlet />
          <React.Profiler id="scripts" onRender={onRender}>
            <Scripts />
          </React.Profiler>
        </div>
      ),
    })

    const dupARoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/dup-a',
      scripts: () => [{ src: '/dup-script-a.js' }, { src: '/dup-script-a.js' }],
      component: () => <Link to="/dup-b">Dup B</Link>,
    })

    const dupBRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/dup-b',
      scripts: () => [{ src: '/dup-script-b.js' }, { src: '/dup-script-a.js' }],
      component: () => <Link to="/opt-1">Opt 1</Link>,
    })

    const opt1Route = createRoute({
      getParentRoute: () => rootRoute,
      path: '/opt-1',
      scripts: () => [{ src: '/opt-script.js' }],
      component: () => <Link to="/opt-2">Opt 2</Link>,
    })

    const opt2Route = createRoute({
      getParentRoute: () => rootRoute,
      path: '/opt-2',
      scripts: () => [{ src: '/opt-script.js', async: undefined }],
      component: () => <div>Opt 2 route</div>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/dup-a'] }),
      routeTree: rootRoute.addChildren([
        dupARoute,
        dupBRoute,
        opt1Route,
        opt2Route,
      ]),
    })

    await router.load()
    await act(() => render(<RouterProvider router={router} />))

    expect(
      document.head.querySelector('script[src="/dup-script-a.js"]'),
    ).not.toBeNull()

    fireEvent.click(screen.getByRole('link', { name: 'Dup B' }))
    await screen.findByRole('link', { name: 'Opt 1' })
    await waitFor(() => {
      expect(
        document.head.querySelector('script[src="/dup-script-b.js"]'),
      ).not.toBeNull()
      expect(
        document.head.querySelector('script[src="/dup-script-a.js"]'),
      ).not.toBeNull()
    })

    fireEvent.click(screen.getByRole('link', { name: 'Opt 1' }))
    await screen.findByRole('link', { name: 'Opt 2' })
    const initialOptScriptEl = await waitFor(() => {
      const el = document.head.querySelector('script[src="/opt-script.js"]')
      expect(el).not.toBeNull()
      return el
    })

    const rendersBeforeOptNav = onRender.mock.calls.length
    fireEvent.click(screen.getByRole('link', { name: 'Opt 2' }))
    await screen.findByText('Opt 2 route')
    expect(onRender.mock.calls.length).toBe(rendersBeforeOptNav)
    expect(document.head.querySelector('script[src="/opt-script.js"]')).toBe(
      initialOptScriptEl,
    )
  })
})
