import { describe, expect, it } from 'vitest'
import { renderToStringAsync } from 'solid-js/web'
import { storageKey } from '@tanstack/router-core'
import {
  HeadContent,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'

describe('SSR scroll restoration emission order (Solid)', () => {
  it('emits scroll restoration script once at HeadContent before header and route content', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <html>
          <head />
          <body>
            <HeadContent />
            <header>Solid Header</header>
            <main>
              <Outlet />
            </main>
          </body>
        </html>
      ),
    })
    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => <article>Solid Page Content</article>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
      scrollRestoration: true,
      ssr: { nonce: 'solid-nonce' },
    })
    await router.load()

    const html = await renderToStringAsync(() => (
      <RouterProvider router={router} />
    ))

    const matches = html.match(new RegExp(storageKey, 'g')) ?? []
    expect(matches).toHaveLength(1)

    const scriptIndex = html.indexOf(storageKey)
    const headerIndex = html.indexOf('Solid Header')
    const contentIndex = html.indexOf('Solid Page Content')

    expect(scriptIndex).toBeGreaterThan(-1)
    expect(scriptIndex).toBeLessThan(headerIndex)
    expect(scriptIndex).toBeLessThan(contentIndex)
    expect(html).toContain('nonce="solid-nonce"')
  })

  it('emits scroll restoration script before child content when HeadContent is absent', async () => {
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
      component: () => <article>Solid Child Content</article>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
      scrollRestoration: true,
    })
    await router.load()

    const html = await renderToStringAsync(() => (
      <RouterProvider router={router} />
    ))

    const scriptIndex = html.indexOf(storageKey)
    const contentIndex = html.indexOf('Solid Child Content')

    expect(scriptIndex).toBeGreaterThan(-1)
    expect(contentIndex).toBeGreaterThan(-1)
    expect(scriptIndex).toBeLessThan(contentIndex)
  })

  it('does not shift Solid hydration keys when scrollRestoration is enabled', async () => {
    const renderHtml = async (scrollRestoration: boolean) => {
      const rootRoute = createRootRoute({
        component: () => (
          <html>
            <head />
            <body>
              <HeadContent />
              <header>Solid Header</header>
              <main>
                <Outlet />
              </main>
            </body>
          </html>
        ),
      })
      const indexRoute = createRoute({
        path: '/',
        getParentRoute: () => rootRoute,
        component: () => <article>Solid Page Content</article>,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute.addChildren([indexRoute]),
        isServer: true,
        scrollRestoration,
      })
      await router.load()
      return renderToStringAsync(() => <RouterProvider router={router} />)
    }

    const withoutScroll = await renderHtml(false)
    const withScroll = await renderHtml(true)
    const strippedWithScroll = withScroll.replace(
      /<script\b[^>]*class="\$tsr"[^>]*>[\s\S]*?<\/script>/,
      '',
    )

    expect(strippedWithScroll).toBe(withoutScroll)
  })

  it('does not shift Solid hydration keys when HeadContent is absent', async () => {
    const renderHtml = async (scrollRestoration: boolean) => {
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
        component: () => <article>Solid Child Content</article>,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute.addChildren([indexRoute]),
        isServer: true,
        scrollRestoration,
      })
      await router.load()
      return renderToStringAsync(() => <RouterProvider router={router} />)
    }

    const withoutScroll = await renderHtml(false)
    const withScroll = await renderHtml(true)
    const strippedWithScroll = withScroll.replace(
      /<script\b[^>]*class="\$tsr"[^>]*>[\s\S]*?<\/script>/,
      '',
    )

    expect(strippedWithScroll).toBe(withoutScroll)
  })

  it('deduplicates bi-directionally when Outlet renders before HeadContent or HeadContent is duplicated', async () => {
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
          <head />
          <body>
            <HeadContent />
            <HeadContent />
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
        component: () => <article>Solid Deduplicated Body</article>,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute.addChildren([indexRoute]),
        isServer: true,
        scrollRestoration: true,
      })
      await router.load()

      const html = await renderToStringAsync(() => (
        <RouterProvider router={router} />
      ))
      const matches = html.match(new RegExp(storageKey, 'g')) ?? []
      expect(matches).toHaveLength(1)
    }
  })
})
