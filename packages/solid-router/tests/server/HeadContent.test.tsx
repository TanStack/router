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

async function renderHtml(manifest: Omit<Manifest, 'routes'> = {}) {
  const rootRoute = createRootRoute({
    head: () => ({
      meta: [{ name: 'description', content: 'Test page' }],
      links: [{ rel: 'icon', href: '/icon.png' }],
      styles: [{ nonce: 'from-route', children: 'body { margin: 0 }' }],
    }),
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
          css: ['/app.css'],
        },
      },
    },
  }

  await router.load()

  return renderToStringAsync(() => <RouterProvider router={router} />)
}

async function renderHeadContent(manifest?: Omit<Manifest, 'routes'>) {
  const html = await renderHtml(manifest)
  return html.match(/<link\b[^>]*\/low-priority\.js[^>]*>/)?.[0]
}

describe('HeadContent (server)', () => {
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

  it('renders nonce and crossOrigin only when they are set', async () => {
    const html = await renderHtml({
      inlineStyle: { children: 'p { margin: 0 }' },
    })

    expect(html).toContain('href="/app.css"')
    expect(html).toContain('nonce="from-route"')
    expect(html).not.toContain('undefined')
  })
})
