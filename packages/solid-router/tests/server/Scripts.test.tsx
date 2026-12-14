import { describe, expect, it } from 'vitest'
import { renderToStringAsync } from 'solid-js/web'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import {
  Outlet,
  RouterProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'
import type { Manifest } from '@tanstack/router-core'

describe('Scripts (server)', () => {
  it('composes initial hydration scripts around route and manifest scripts in order', async () => {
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
      ssr: { nonce: 'solid-ssr-nonce' },
    })

    const manifest: Manifest = {
      routes: {
        [rootRoute.id]: {
          scripts: [{ attrs: { src: '/root-manifest.js' } }],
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

      const html = await renderToStringAsync(() => (
        <RouterProvider router={router} />
      ))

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
      expect(html).toContain('nonce="solid-ssr-nonce"')
    } finally {
      router.serverSsr?.cleanup()
    }
  })

  it('renders route scripts before manifest scripts when serverSsr is not attached', async () => {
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
    })

    router.ssr = {
      manifest: {
        routes: {
          [rootRoute.id]: {
            scripts: [{ attrs: { src: '/root-manifest.js' } }],
          },
          [indexRoute.id]: {
            scripts: [{ attrs: { src: '/index-manifest.js' } }],
          },
        },
      },
    }

    await router.load()

    const html = await renderToStringAsync(() => (
      <RouterProvider router={router} />
    ))

    const rootRouteIdx = html.indexOf('src="/root-route.js"')
    const indexRouteIdx = html.indexOf('src="/index-route.js"')
    const rootManifestIdx = html.indexOf('src="/root-manifest.js"')
    const indexManifestIdx = html.indexOf('src="/index-manifest.js"')

    expect(rootRouteIdx).toBeGreaterThan(-1)
    expect(indexRouteIdx).toBeGreaterThan(rootRouteIdx)
    expect(rootManifestIdx).toBeGreaterThan(indexRouteIdx)
    expect(indexManifestIdx).toBeGreaterThan(rootManifestIdx)
  })
})
