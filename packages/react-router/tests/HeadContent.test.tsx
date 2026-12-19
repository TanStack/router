import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, waitFor } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import ReactDOMServer from 'react-dom/server'
import {
  DEV_STYLES_ATTR,
  createInlineCssStyleAsset,
  markDevStylesStale,
} from '@tanstack/router-core'
import {
  HeadContent,
  Link,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { HeadContent as DevHeadContent } from '../src/HeadContent.dev'
import type { Manifest } from '@tanstack/router-core'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  document.head.innerHTML = ''
})

describe('HeadContent SSR', () => {
  test('renders title, meta, links, manifest CSS/preloads, inlineCss, styles, and head scripts in order', async () => {
    vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')

    const rootRoute = createRootRoute({
      head: () => ({
        meta: [
          { title: 'Root Title' },
          { name: 'description', content: 'Root description' },
          { property: 'og:site_name', content: 'TanStack Router' },
          {
            'script:ld+json': {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: 'TanStack Router',
            },
          },
        ],
        links: [
          { rel: 'icon', href: '/favicon.ico' },
          { rel: 'stylesheet', href: '/route-default.css' },
          {
            rel: 'stylesheet',
            href: '/route-custom.css',
            precedence: 'high',
          },
        ],
        styles: [
          { id: 'route-style', children: '.route-style{color:green}' },
          { id: 'route-empty-style' },
        ],
        scripts: [
          { src: '/head-ext.js', async: true },
          { id: 'head-inline', children: 'window.__headInline = 1' },
          {
            id: 'head-json',
            type: 'application/json',
            children: '{"head":true}',
          },
          { id: 'head-empty', children: '' },
          { id: 'head-omitted', type: 'module' },
        ],
      }),
      component: () => (
        <html>
          <head>
            <HeadContent
              assetCrossOrigin={{
                script: 'anonymous',
                stylesheet: 'use-credentials',
              }}
            />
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
      head: () => ({
        meta: [
          { title: 'Index Title' },
          undefined,
          { name: 'description', content: 'Index description' },
        ],
        links: [
          { rel: 'icon', href: '/favicon.ico' },
          undefined,
          { rel: 'alternate', href: '/index.xml' },
        ],
        styles: [
          { id: 'route-style', children: '.route-style{color:green}' },
          undefined,
          { id: 'index-style', children: '.index{color:blue}' },
        ],
        scripts: [
          { id: 'head-inline', children: 'window.__headInline = 1' },
          undefined,
          { id: 'index-inline', children: 'window.__index = 1' },
        ],
      }),
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
      ssr: { nonce: 'head-nonce' },
    })

    const manifest: Manifest = {
      inlineStyle: createInlineCssStyleAsset('.inline-shell{color:navy}'),
      routes: {
        [rootRoute.id]: {
          preloads: ['/assets/root.js'],
          css: ['/assets/manifest.css'],
        },
      },
    }
    router.ssr = { manifest }

    await router.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    expect(html).not.toContain('suppressHydrationWarning')
    expect(html).not.toContain('head-omitted')

    const doc = new DOMParser().parseFromString(html, 'text/html')
    const headChildren = Array.from(doc.head.children)

    expect(doc.head.querySelector('title')?.textContent).toBe('Index Title')

    const cspNonceMeta = doc.head.querySelector('meta[property="csp-nonce"]')
    expect(cspNonceMeta?.getAttribute('content')).toBe('head-nonce')

    const descMeta = doc.head.querySelector('meta[name="description"]')
    expect(descMeta?.getAttribute('content')).toBe('Index description')
    expect(doc.head.querySelectorAll('meta[name="description"]')).toHaveLength(
      1,
    )

    const ldJson = doc.head.querySelector('script[type="application/ld+json"]')
    expect(ldJson?.textContent).toContain('TanStack Router')

    const preload = doc.head.querySelector(
      'link[rel="modulepreload"][href="/assets/root.js"]',
    )
    expect(preload?.getAttribute('crossorigin')).toBe('anonymous')
    expect(preload?.getAttribute('fetchpriority')).toBe('low')
    expect(preload?.getAttribute('nonce')).toBe('head-nonce')

    const icon = doc.head.querySelector('link[rel="icon"]')
    expect(doc.head.querySelectorAll('link[rel="icon"]')).toHaveLength(1)
    expect(
      doc.head.querySelector('link[rel="alternate"]')?.getAttribute('href'),
    ).toBe('/index.xml')
    expect(icon?.hasAttribute('data-precedence')).toBe(false)
    expect(icon?.getAttribute('nonce')).toBe('head-nonce')

    const routeDefaultCss = doc.head.querySelector(
      'link[href="/route-default.css"]',
    )
    expect(routeDefaultCss?.getAttribute('data-precedence')).toBe('default')
    expect(routeDefaultCss?.getAttribute('nonce')).toBe('head-nonce')

    const routeCustomCss = doc.head.querySelector(
      'link[href="/route-custom.css"]',
    )
    expect(routeCustomCss?.getAttribute('data-precedence')).toBe('high')
    expect(routeCustomCss?.getAttribute('nonce')).toBe('head-nonce')

    const manifestCss = doc.head.querySelector(
      'link[href="/assets/manifest.css"]',
    )
    expect(manifestCss?.getAttribute('data-precedence')).toBe('default')
    expect(manifestCss?.getAttribute('crossorigin')).toBe('use-credentials')
    expect(manifestCss?.getAttribute('nonce')).toBe('head-nonce')

    const inlineCss = doc.head.querySelector('style[data-tsr-inline-css]')
    expect(inlineCss?.getAttribute('data-tsr-inline-css')).toBe('')
    expect(inlineCss?.getAttribute('nonce')).toBe('head-nonce')
    expect(inlineCss?.textContent).toBe('.inline-shell{color:navy}')

    const routeStyle = doc.head.querySelector('style#route-style')
    expect(routeStyle?.textContent).toBe('.route-style{color:green}')
    expect(routeStyle?.getAttribute('nonce')).toBe('head-nonce')
    expect(routeStyle?.hasAttribute('data-tsr-inline-css')).toBe(false)

    const emptyRouteStyle = doc.head.querySelector('style#route-empty-style')
    expect(emptyRouteStyle?.textContent).toBe('')
    expect(
      Array.from(doc.head.querySelectorAll('style[id]'), (style) => style.id),
    ).toEqual(['route-style', 'route-empty-style', 'index-style'])

    const headExtScript = doc.head.querySelector('script[src="/head-ext.js"]')
    expect(headExtScript?.hasAttribute('async')).toBe(true)
    expect(headExtScript?.getAttribute('nonce')).toBe('head-nonce')

    const headInlineScript = doc.head.querySelector('script#head-inline')
    expect(headInlineScript?.textContent).toBe('window.__headInline = 1')
    expect(headInlineScript?.getAttribute('nonce')).toBe('head-nonce')

    const headJsonScript = doc.head.querySelector('script#head-json')
    expect(headJsonScript?.getAttribute('type')).toBe('application/json')
    expect(headJsonScript?.textContent).toBe('{"head":true}')

    const headEmptyScript = doc.head.querySelector('script#head-empty')
    expect(headEmptyScript?.textContent).toBe('')
    expect(
      Array.from(
        doc.head.querySelectorAll('script[id]'),
        (script) => script.id,
      ),
    ).toEqual(['head-inline', 'head-json', 'head-empty', 'index-inline'])

    // Verify major group ordering: csp-nonce/title/meta before preloads/links before styles before head scripts
    const titleIdx = headChildren.indexOf(doc.head.querySelector('title')!)
    const preloadIdx = headChildren.indexOf(preload!)
    const inlineCssIdx = headChildren.indexOf(inlineCss!)
    const routeStyleIdx = headChildren.indexOf(routeStyle!)
    const headInlineIdx = headChildren.indexOf(headInlineScript!)

    expect(titleIdx).toBeLessThan(preloadIdx)
    expect(preloadIdx).toBeLessThan(inlineCssIdx)
    expect(inlineCssIdx).toBeLessThan(routeStyleIdx)
    expect(routeStyleIdx).toBeLessThan(headInlineIdx)
  })

  test.each([
    ['true', true],
    ['false', false],
    [undefined, false],
  ] as const)(
    'renders inline CSS with TSS_INLINE_CSS_ENABLED=%s',
    async (envValue, expectInlineAttr) => {
      vi.stubEnv('TSS_INLINE_CSS_ENABLED', envValue)
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: createRootRoute(),
        isServer: true,
        ssr: { nonce: 'inline-nonce' },
      })
      router.ssr = {
        manifest: {
          inlineStyle: createInlineCssStyleAsset('.inline{color:teal}'),
          routes: {},
        },
      }
      await router.load()

      const html = ReactDOMServer.renderToString(
        <RouterContextProvider router={router}>
          <HeadContent />
        </RouterContextProvider>,
      )
      const style = new DOMParser()
        .parseFromString(html, 'text/html')
        .querySelector('style')
      expect(style?.textContent).toBe('.inline{color:teal}')
      expect(style?.getAttribute('nonce')).toBe('inline-nonce')
      expect(style?.hasAttribute('data-tsr-inline-css')).toBe(expectInlineAttr)
    },
  )

  test('warns in development when an SSR head script has both src and children', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rootRoute = createRootRoute({
      head: () => ({
        scripts: [
          {
            src: '/head-conflict.js',
            children: 'console.log("ignored")',
          },
        ],
      }),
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

    try {
      await router.load()

      const html = ReactDOMServer.renderToString(
        <RouterProvider router={router} />,
      )

      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy).toHaveBeenCalledWith(
        '[TanStack Router] <Script> received both `src` and `children`. The `children` content will be ignored. Remove `children` or remove `src`.',
      )
      expect(html).toContain('<script src="/head-conflict.js"></script>')
      expect(html).not.toContain('console.log("ignored")')
    } finally {
      warnSpy.mockRestore()
    }
  })

  test('renders IIFE script preloads, manifest crossOrigin fallbacks, and no nonce when omitted on SSR', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [{ name: 'theme-color', content: '#000000' }],
        links: [
          {
            rel: 'stylesheet',
            href: '/route-crossorigin.css',
            crossOrigin: 'use-credentials',
          },
        ],
      }),
      component: () => (
        <html>
          <head>
            <HeadContent assetCrossOrigin={{ script: 'anonymous' }} />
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
      component: () => <div>Index</div>,
    })

    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })
    router.ssr = {
      manifest: {
        scriptFormat: 'iife',
        routes: {
          [rootRoute.id]: {
            preloads: [
              { href: '/assets/entry.js', crossOrigin: 'use-credentials' },
            ],
            css: [{ href: '/assets/app.css', crossOrigin: 'use-credentials' }],
          },
        },
      },
    }

    await router.load()
    const html = ReactDOMServer.renderToString(
      <RouterProvider router={router} />,
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(doc.head.querySelector('meta[property="csp-nonce"]')).toBeNull()
    expect(
      doc.head.querySelector('meta[name="theme-color"]')?.hasAttribute('nonce'),
    ).toBe(false)

    const preload = doc.head.querySelector('link[href="/assets/entry.js"]')
    expect(preload?.getAttribute('rel')).toBe('preload')
    expect(preload?.getAttribute('as')).toBe('script')
    // assetCrossOrigin.script overrides manifest entry crossOrigin
    expect(preload?.getAttribute('crossorigin')).toBe('anonymous')
    expect(preload?.hasAttribute('nonce')).toBe(false)

    // assetCrossOrigin.stylesheet is unset, so manifest entry crossOrigin is preserved
    const manifestCss = doc.head.querySelector('link[href="/assets/app.css"]')
    expect(manifestCss?.getAttribute('crossorigin')).toBe('use-credentials')
    expect(manifestCss?.getAttribute('data-precedence')).toBe('default')

    const routeCss = doc.head.querySelector(
      'link[href="/route-crossorigin.css"]',
    )
    expect(routeCss?.getAttribute('crossorigin')).toBe('use-credentials')
  })

  test('hydrates SSR HeadContent without mismatches, preserves inlineCss placeholder, and updates on navigation', async () => {
    vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')

    const createRouteTree = () => {
      const rootRoute = createRootRoute({
        head: () => ({
          meta: [{ name: 'viewport', content: 'width=device-width' }],
          links: [
            { rel: 'icon', href: '/hydrate-favicon.ico' },
            { rel: 'stylesheet', href: '/hydrate-default.css' },
            {
              rel: 'stylesheet',
              href: '/hydrate-high.css',
              precedence: 'high',
            },
          ],
          styles: [
            { id: 'hydrate-root-style', children: '.root{display:block}' },
          ],
          scripts: [
            { src: '/hydrate-head-ext.js', async: true },
            {
              id: 'hydrate-head-inline',
              children: 'window.__hydrateHeadRan = true',
            },
            {
              id: 'hydrate-head-ld',
              type: 'application/ld+json',
              children: '{"@type":"WebPage"}',
            },
          ],
        }),
        component: () => (
          <html>
            <head>
              <HeadContent />
            </head>
            <body>
              <div data-testid="app-shell">
                <Link to="/next">Go next</Link>
                <Outlet />
              </div>
            </body>
          </html>
        ),
      })

      const indexRoute = createRoute({
        path: '/',
        getParentRoute: () => rootRoute,
        head: () => ({
          meta: [
            { title: 'Home SSR Title' },
            { name: 'description', content: 'Home desc' },
          ],
        }),
        component: () => <div data-testid="page">Home</div>,
      })

      const nextRoute = createRoute({
        path: '/next',
        getParentRoute: () => rootRoute,
        head: () => ({
          meta: [
            { title: 'Next Client Title' },
            { name: 'description', content: 'Next desc' },
          ],
        }),
        component: () => <div data-testid="page">Next</div>,
      })

      return {
        rootRoute,
        routeTree: rootRoute.addChildren([indexRoute, nextRoute]),
      }
    }

    const serverTree = createRouteTree()
    const serverRouter = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: serverTree.routeTree,
      isServer: true,
      ssr: { nonce: 'hydrate-nonce' },
    })
    serverRouter.ssr = {
      manifest: {
        inlineStyle: createInlineCssStyleAsset('.hydrated-inline{color:red}'),
        routes: { [serverTree.rootRoute.id]: {} },
      },
    }
    await serverRouter.load()

    const ssrHtml = ReactDOMServer.renderToString(
      <RouterProvider router={serverRouter} />,
    )

    const parsed = new DOMParser().parseFromString(ssrHtml, 'text/html')
    let root: ReturnType<typeof hydrateRoot> | undefined

    try {
      // Populate document.head and document.body with exact SSR output so React hydrates the document in-place.
      document.head.innerHTML = parsed.head.innerHTML
      document.body.innerHTML = parsed.body.innerHTML

      const ssrInlineStyle = document.head.querySelector(
        'style[data-tsr-inline-css]',
      )
      expect(ssrInlineStyle?.textContent).toBe('.hydrated-inline{color:red}')

      const clientTree = createRouteTree()
      const clientRouter = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: clientTree.routeTree,
        ssr: { nonce: 'hydrate-nonce' },
      })
      clientRouter.ssr = {
        manifest: {
          inlineStyle: { attrs: { suppressHydrationWarning: true } },
          routes: { [clientTree.rootRoute.id]: {} },
        },
      }
      await clientRouter.load()

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const recoverableErrors: Array<unknown> = []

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
      } finally {
        errorSpy.mockRestore()
      }

      // Inline CSS placeholder preserved SSR text content after hydration
      const inlineStyles = document.head.querySelectorAll(
        'style[data-tsr-inline-css]',
      )
      expect(inlineStyles).toHaveLength(1)
      expect(inlineStyles[0]?.textContent).toBe('.hydrated-inline{color:red}')
      expect(
        document.head
          .querySelector('link[href="/hydrate-default.css"]')
          ?.getAttribute('nonce'),
      ).toBe('hydrate-nonce')
      expect(
        document.head.querySelectorAll('script[src="/hydrate-head-ext.js"]'),
      ).toHaveLength(1)

      // Client navigation updates title and meta while preserving inline CSS
      await act(async () => {
        await clientRouter.navigate({ to: '/next' })
      })

      await waitFor(() => {
        expect(document.title).toBe('Next Client Title')
        expect(
          document.head
            .querySelector('meta[name="description"]')
            ?.getAttribute('content'),
        ).toBe('Next desc')
      })

      expect(
        document.head.querySelector('style[data-tsr-inline-css]')?.textContent,
      ).toBe('.hydrated-inline{color:red}')
      const jsonLd = document.head.querySelectorAll('script#hydrate-head-ld')
      expect(jsonLd).toHaveLength(1)
      expect(jsonLd[0]?.textContent).toBe('{"@type":"WebPage"}')
    } finally {
      if (root) {
        await act(() => root!.unmount())
      }
      document.body.innerHTML = ''
    }
  })

  test('HeadContent.dev hydrates SSR dev styles link without mismatches and cleans it up once dev styles are marked stale', async () => {
    const createTree = () => {
      const rootRoute = createRootRoute({
        head: () => ({
          meta: [
            { title: 'Dev Title' },
            { name: 'description', content: 'Dev desc' },
          ],
          links: [{ rel: 'stylesheet', href: '/normal-dev.css' }],
          styles: [{ id: 'dev-style', children: '.dev{color:blue}' }],
        }),
        component: () => (
          <html>
            <head>
              <DevHeadContent />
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
        component: () => <div>Dev Index</div>,
      })
      const nextRoute = createRoute({
        path: '/next',
        getParentRoute: () => rootRoute,
        head: () => ({ meta: [{ title: 'Dev Next Title' }] }),
        component: () => <div>Dev Next</div>,
      })
      return {
        rootRoute,
        routeTree: rootRoute.addChildren([indexRoute, nextRoute]),
      }
    }

    const ssrTree = createTree()
    const serverRouter = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: ssrTree.routeTree,
      isServer: true,
      ssr: { nonce: 'dev-nonce' },
    })
    serverRouter.ssr = {
      manifest: {
        routes: {
          [ssrTree.rootRoute.id]: {
            css: [{ href: '/dev-styles.css', [DEV_STYLES_ATTR]: true }],
          },
        },
      },
    }
    await serverRouter.load()

    const html = ReactDOMServer.renderToString(
      <RouterProvider router={serverRouter} />,
    )

    expect(html).not.toContain('suppressHydrationWarning')
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const devLink = parsed.head.querySelector(`link[${DEV_STYLES_ATTR}]`)
    expect(devLink).not.toBeNull()
    expect(devLink?.getAttribute('href')).toBe('/dev-styles.css')
    expect(devLink?.getAttribute('data-precedence')).toBe('default')
    expect(devLink?.getAttribute('nonce')).toBe('dev-nonce')
    expect(parsed.head.querySelector('title')?.textContent).toBe('Dev Title')
    expect(parsed.head.querySelector('style#dev-style')?.textContent).toBe(
      '.dev{color:blue}',
    )

    let root: ReturnType<typeof hydrateRoot> | undefined

    try {
      // Hydrate SSR document (plus an extra orphaned dev styles link)
      document.head.innerHTML = parsed.head.innerHTML
      document.body.innerHTML = parsed.body.innerHTML

      const orphanedDevLink = document.createElement('link')
      orphanedDevLink.setAttribute('rel', 'stylesheet')
      orphanedDevLink.setAttribute('href', '/orphaned-dev-styles.css')
      orphanedDevLink.setAttribute(DEV_STYLES_ATTR, '')
      document.head.appendChild(orphanedDevLink)

      const clientTree = createTree()
      const clientRouter = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: clientTree.routeTree,
        ssr: { nonce: 'dev-nonce' },
      })
      clientRouter.ssr = {
        manifest: {
          routes: {
            [clientTree.rootRoute.id]: {
              css: [{ href: '/dev-styles.css', [DEV_STYLES_ATTR]: true }],
            },
          },
        },
      }
      await clientRouter.load()

      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const recoverableErrors: Array<unknown> = []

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
      } finally {
        errorSpy.mockRestore()
      }

      expect(
        document.head.querySelector(
          `link[${DEV_STYLES_ATTR}][href="/dev-styles.css"]`,
        ),
      ).not.toBeNull()

      await act(() => {
        markDevStylesStale()
      })

      await waitFor(() => {
        expect(
          document.head.querySelectorAll(`link[${DEV_STYLES_ATTR}]`),
        ).toHaveLength(0)
        expect(document.head.querySelector('title')?.textContent).toBe(
          'Dev Title',
        )
        expect(
          document.head.querySelector('link[href="/normal-dev.css"]'),
        ).not.toBeNull()
        expect(
          document.head.querySelector('style#dev-style')?.textContent,
        ).toBe('.dev{color:blue}')
      })

      await act(async () => {
        await clientRouter.navigate({ to: '/next' })
      })

      await waitFor(() => {
        expect(document.title).toBe('Dev Next Title')
      })
      expect(document.head.querySelector(`link[${DEV_STYLES_ATTR}]`)).toBeNull()
      expect(
        document.head.querySelector('link[href="/normal-dev.css"]'),
      ).not.toBeNull()
    } finally {
      if (root) {
        await act(() => root!.unmount())
      }
      document.body.innerHTML = ''
    }
  })

  test('renders shared head tags once per request with the current nonce', async () => {
    const head = {
      links: [{ rel: 'stylesheet', href: '/reusable.css' }],
      scripts: [
        { id: 'reusable-script', children: 'window.__x=1' },
        { id: 'omitted-script' },
      ],
    }
    const manifest = {
      routes: {},
      inlineStyle: createInlineCssStyleAsset('.inline{color:blue}'),
    }
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      for (const nonce of ['first', 'second']) {
        const router = createRouter({
          history: createMemoryHistory({ initialEntries: ['/'] }),
          routeTree: createRootRoute({ head: () => head }),
          isServer: true,
          ssr: { nonce },
        })
        router.ssr = { manifest }
        await router.load()
        const html = ReactDOMServer.renderToString(
          <RouterContextProvider router={router}>
            <HeadContent />
          </RouterContextProvider>,
        )
        const doc = new DOMParser().parseFromString(html, 'text/html')
        const scripts = doc.head.querySelectorAll('script')
        expect(scripts).toHaveLength(1)
        expect(scripts[0]?.id).toBe('reusable-script')
        expect(scripts[0]?.textContent).toBe('window.__x=1')
        expect(scripts[0]?.nonce).toBe(nonce)
        expect(doc.head.querySelector('link')?.nonce).toBe(nonce)
        expect(doc.head.querySelector('style')?.nonce).toBe(nonce)
      }
      expect(errorSpy).not.toHaveBeenCalled()
    } finally {
      errorSpy.mockRestore()
    }
  })
})
