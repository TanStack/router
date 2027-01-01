import { describe, expect, it } from 'vitest'
import { renderToStringAsync } from 'solid-js/web'
import {
  HeadContent,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '../../src'
import type { Manifest } from '@tanstack/router-core'

async function renderHeadContent(manifest: Omit<Manifest, 'routes'> = {}) {
  const rootRoute = createRootRoute({
    component: () => (
      <html>
        <head />
        <body>
          <HeadContent />
        </body>
      </html>
    ),
  })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute,
    isServer: true,
  })

  router.ssr = {
    manifest: {
      ...manifest,
      routes: {
        [rootRoute.id]: {
          preloads: ['/low-priority.js'],
        },
      },
    },
  }

  await router.load()

  const html = await renderToStringAsync(() => (
    <RouterProvider router={router} />
  ))
  return html.match(/<link\b[^>]*\/low-priority\.js[^>]*>/)?.[0]
}

describe('HeadContent (server)', () => {
  it('renders all tags in the head', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [{ title: 'a & b' }, { name: 'description', content: '"c"' }],
        links: [{ rel: 'icon', href: '/favicon.ico' }],
        styles: [{ children: 'a > b {}' }],
        scripts: [{ src: '/analytics.js', async: true }],
      }),
      component: () => (
        <html>
          <head>
            <meta charset="utf-8" />
          </head>
          <body>
            <HeadContent />
            <main>page</main>
          </body>
        </html>
      ),
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute,
      isServer: true,
    })
    await router.load()
    const html = await renderToStringAsync(() => (
      <RouterProvider router={router} />
    ))
    const head = html.match(/<head>(.*)<\/head>/)![1]!
    expect(head.replace(/ data-tsr-tag="-?\d+"/g, '')).toBe(
      '<meta charset="utf-8">' +
        '<title>a &amp; b</title>' +
        '<meta name="description" content="&quot;c&quot;">' +
        '<link rel="icon" href="/favicon.ico">' +
        '<style>a > b {}</style>' +
        '<script src="/analytics.js" async=""></script>',
    )
  })

  it('renders manifest module preloads with low fetch priority', async () => {
    const link = await renderHeadContent()

    expect(link).toMatch(/\brel="modulepreload"/)
    expect(link).toMatch(/\bfetchpriority="low"/i)
  })

  it('renders iife manifest preloads as low priority script links', async () => {
    const link = await renderHeadContent({ scriptFormat: 'iife' })

    expect(link).toMatch(/\brel="preload"/)
    expect(link).toMatch(/\bas="script"/)
    expect(link).toMatch(/\bfetchpriority="low"/i)
  })
})
