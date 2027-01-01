import { runInNewContext } from 'node:vm'
import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { GLOBAL_TSR } from '../src/ssr/constants'

import { attachRouterServerSsrUtils } from '../src/ssr/ssr-server'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { AnyRouter } from '../src'
import type {
  ManifestCssLink,
  ManifestRouteAssets,
  ServerManifest,
} from '../src/manifest'
import type { InitialHydrationScriptTags } from '../src/ssr/hydrationScripts'
import type { DehydratedRouter } from '../src/ssr/types'

function buildRouter() {
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => null,
  })
  const postsRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    component: () => null,
  })

  const routeTree = rootRoute.addChildren([indexRoute, postsRoute])

  return createTestRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
  })
}

function buildManifest(): ServerManifest {
  const sharedAsset: ManifestCssLink = '/assets/shared.css'

  return {
    routes: {
      __root__: {
        css: [sharedAsset],
        preloads: ['/assets/root.js'],
      },
      '/': {
        css: [sharedAsset],
        preloads: ['/assets/index.js'],
      },
      '/posts': {
        css: [sharedAsset],
        preloads: ['/assets/posts.js'],
      },
    },
  }
}

function buildInlineManifest(): ServerManifest {
  const manifest = buildManifest()
  return {
    ...manifest,
    inlineCss: {
      styles: {
        '/assets/shared.css': '.shared{color:red}',
      },
    },
  }
}

async function dehydrateManifest() {
  const router = buildRouter()
  const manifest = buildManifest()

  attachRouterServerSsrUtils({
    router,
    manifest,
  })

  await router.load()
  await router.serverSsr!.dehydrate()

  const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
  expect(scripts?.boundary).toBeUndefined()

  return parseSerializedRouter(scripts!).manifest!
}

function parseSerializedRouter(
  scripts: InitialHydrationScriptTags,
): DehydratedRouter {
  const context: Record<string, any> = {
    document: {
      currentScript: {
        remove() {},
      },
    },
  }
  context.self = context

  expect(scripts.boundary).toBeUndefined()

  const streamParts = scripts.before
  expect(streamParts.length).toBeGreaterThan(0)
  for (const script of streamParts) {
    expect(script.tag).toBe('script')
    expect(script.attrs?.['data-tsr-stream-part']).toBe('')
    expect(script.children).toBeTruthy()
    runInNewContext(script.children!, context)
  }

  const router = context[GLOBAL_TSR]?.router
  expect(router).toBeDefined()
  return router
}

describe('attachRouterServerSsrUtils manifest dehydration', () => {
  test('preserves shared match data and falsy loader results in the bootstrap', async () => {
    const shared = { id: 1 }
    const rootRoute = new BaseRootRoute({
      beforeLoad: () => shared,
      loader: () => shared,
    })
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      ssr: 'data-only',
      loader: () => false,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: true,
    })

    const bootstrap = await dehydrateToBootstrap(router, buildManifest())
    const [root, index] = bootstrap.router!.matches
    expect(root!.b).toEqual(shared)
    expect(root!.l).toBe(root!.b)
    expect(index).toMatchObject({ l: false, ssr: 'data-only' })
    expect(index).not.toHaveProperty('b')
    expect(index).not.toHaveProperty('e')
  })

  test.each([
    { label: 'false', value: false, expectedProperty: true },
    { label: 'zero', value: 0, expectedProperty: true },
    { label: 'an empty string', value: '', expectedProperty: true },
    { label: 'null', value: null, expectedProperty: true },
    { label: 'undefined', value: undefined, expectedProperty: false },
  ])(
    'preserves $label custom dehydration values',
    async ({ value, expectedProperty }) => {
      const router: AnyRouter = buildRouter()
      router.options.dehydrate = () => value
      attachRouterServerSsrUtils({ router, manifest: undefined })

      try {
        await router.load()
        await router.serverSsr!.dehydrate()
        const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
        const dehydratedRouter = parseSerializedRouter(scripts!)

        expect(
          Object.prototype.hasOwnProperty.call(
            dehydratedRouter,
            'dehydratedData',
          ),
        ).toBe(expectedProperty)
        if (expectedProperty) {
          expect(dehydratedRouter.dehydratedData).toBe(value)
        }
      } finally {
        router.serverSsr?.cleanup()
      }
    },
  )

  test('omits unmatched route assets by default', async () => {
    const manifest = await dehydrateManifest()

    // Route ids are keyed like match ids ('/' -> '#'); see the key test below.
    expect(Object.keys(manifest.routes)).toEqual(['__root__', '#'])
    expect(manifest.routes['#posts']).toBeUndefined()
    expect(manifest.routes['#']?.preloads).toEqual(['/assets/index.js'])
  })

  test('keys dehydrated manifest routes by encoded route id', async () => {
    const rootRoute = new BaseRootRoute({})
    const layoutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      id: '_layout',
    })
    const groupRoute = new BaseRoute({
      getParentRoute: () => layoutRoute,
      id: '(marketing)',
    })
    const postRoute = new BaseRoute({
      getParentRoute: () => groupRoute,
      path: 'blog/$slug',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        layoutRoute.addChildren([groupRoute.addChildren([postRoute])]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/blog/hello'] }),
      isServer: true,
    })
    const manifest: ServerManifest = {
      inlineCss: {
        styles: { '/assets/layout-inline.css': '.layout{}' },
      },
      routes: {
        [rootRoute.id]: { preloads: ['/assets/root.js'] },
        [layoutRoute.id]: {
          css: ['/assets/layout-inline.css', '/assets/layout.css'],
        },
        [postRoute.id]: {
          css: ['/assets/post.css'],
          preloads: ['/assets/post.js'],
        },
        '/unmatched': { css: ['/assets/unmatched.css'] },
      },
    }
    const requestAssets: ManifestRouteAssets = {
      preloads: [{ href: '/assets/request.js' }],
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
      getRequestAssets: () => requestAssets,
    })
    try {
      await router.load()
      expect(router.state.matches.map((match) => match.routeId)).toEqual([
        '__root__',
        '/_layout',
        '/_layout/(marketing)',
        '/_layout/(marketing)/blog/$slug',
      ])

      const rootAssets = {
        preloads: [{ href: '/assets/request.js' }, '/assets/root.js'],
      }
      const layoutAssets = { css: ['/assets/layout.css'] }
      const postAssets = {
        css: ['/assets/post.css'],
        preloads: ['/assets/post.js'],
      }

      // Rendering on the server looks routes up by their raw ids.
      const renderedRoutes = router.ssr!.manifest!.routes
      expect(renderedRoutes.__root__).toEqual(rootAssets)
      expect(renderedRoutes['/_layout']).toEqual(layoutAssets)
      expect(renderedRoutes['/_layout/(marketing)/blog/$slug']).toEqual(
        postAssets,
      )
      expect(router.ssr!.manifest?.inlineStyle?.children).toBe('.layout{}')

      await router.serverSsr!.dehydrate({ requestAssets })
      const dehydratedManifest = parseSerializedRouter(
        router.serverSsr!.takeInitialHydrationScriptTags()!,
      ).manifest!

      // Only the matched routes are inlined, keyed like match ids.
      expect(dehydratedManifest.routes).toEqual({
        __root__: rootAssets,
        '#_layout': layoutAssets,
        '#_layout#(marketing)#blog#$slug': postAssets,
      })
      for (const key of Object.keys(dehydratedManifest.routes)) {
        expect(key).not.toContain('/')
      }
      // Dehydration does not re-key the server-side manifests.
      expect(Object.keys(router.ssr!.manifest!.routes)).toContain(
        '/_layout/(marketing)/blog/$slug',
      )
      expect(Object.keys(manifest.routes)).toEqual([
        '__root__',
        '/_layout',
        '/_layout/(marketing)/blog/$slug',
        '/unmatched',
      ])
    } finally {
      router.serverSsr?.cleanup()
    }
  })

  test('keys request assets under the root route when the manifest has no root entry', async () => {
    const router = buildRouter()
    attachRouterServerSsrUtils({
      router,
      manifest: { routes: { '/': { preloads: ['/assets/index.js'] } } },
    })

    try {
      await router.load()
      await router.serverSsr!.dehydrate({
        requestAssets: { preloads: ['/assets/request.js'] },
      })
      const dehydratedManifest = parseSerializedRouter(
        router.serverSsr!.takeInitialHydrationScriptTags()!,
      ).manifest!

      expect(dehydratedManifest.routes).toEqual({
        __root__: { preloads: ['/assets/request.js'] },
        '#': { preloads: ['/assets/index.js'] },
      })
    } finally {
      router.serverSsr?.cleanup()
    }
  })

  test('keys a copy of the production-cached routes for each request', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.resetModules()
    try {
      // Production caches prepared routes per manifest and matched route ids.
      const { attachRouterServerSsrUtils: attachProductionSsrUtils } =
        await import('../src/ssr/ssr-server')
      const manifest = buildInlineManifest()
      const renderRequest = async (requestAssets?: ManifestRouteAssets) => {
        const router = buildRouter()
        attachProductionSsrUtils({ router, manifest })
        try {
          await router.load()
          await router.serverSsr!.dehydrate(
            requestAssets ? { requestAssets } : undefined,
          )
          return {
            renderedRoutes: router.ssr!.manifest!.routes,
            dehydratedRoutes: parseSerializedRouter(
              router.serverSsr!.takeInitialHydrationScriptTags()!,
            ).manifest!.routes,
          }
        } finally {
          router.serverSsr?.cleanup()
        }
      }

      const first = await renderRequest({ preloads: ['/assets/request.js'] })
      const second = await renderRequest()

      expect(first.dehydratedRoutes).toEqual({
        __root__: { preloads: ['/assets/request.js', '/assets/root.js'] },
        '#': { preloads: ['/assets/index.js'] },
      })
      expect(second.dehydratedRoutes).toEqual({
        __root__: { preloads: ['/assets/root.js'] },
        '#': { preloads: ['/assets/index.js'] },
      })
      // The cached routes keep raw keys for rendering, with inlined CSS
      // stripped.
      for (const { renderedRoutes } of [first, second]) {
        expect(renderedRoutes['/']).toEqual({ preloads: ['/assets/index.js'] })
        expect(renderedRoutes['#']).toBeUndefined()
      }
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })

  test('preserves script format when dehydrating the manifest', async () => {
    const router = buildRouter()
    const manifest: ServerManifest = {
      ...buildManifest(),
      scriptFormat: 'iife',
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
    })

    await router.load()
    await router.serverSsr!.dehydrate()

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    const dehydratedManifest = parseSerializedRouter(scripts!).manifest!

    expect(dehydratedManifest.scriptFormat).toBe('iife')
  })

  test('maps request-scoped preload links into SSR manifest data', async () => {
    const router = buildRouter()
    const manifest = buildManifest()
    const requestAssets: ManifestRouteAssets = {
      preloads: [{ href: '/assets/rsc-client.js', crossOrigin: 'anonymous' }],
      scripts: [
        {
          attrs: {
            src: '/assets/request-script.js',
            type: 'module',
          },
          children: 'console.log("request")',
        },
      ],
      css: [{ href: '/assets/rsc-client.css', crossOrigin: 'use-credentials' }],
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
      getRequestAssets: () => requestAssets,
    })

    await router.load()

    expect(router.ssr!.manifest?.routes.__root__).toMatchObject({
      preloads: [
        { href: '/assets/rsc-client.js', crossOrigin: 'anonymous' },
        '/assets/root.js',
      ],
      scripts: [
        {
          attrs: {
            src: '/assets/request-script.js',
            type: 'module',
          },
          children: 'console.log("request")',
        },
      ],
      css: [
        { href: '/assets/rsc-client.css', crossOrigin: 'use-credentials' },
        '/assets/shared.css',
      ],
    })
  })

  test('maps preloads-only request assets into SSR manifest data', async () => {
    const router = buildRouter()
    const manifest = buildManifest()
    const requestAssets: ManifestRouteAssets = {
      preloads: [{ href: '/assets/rsc-client.js', crossOrigin: 'anonymous' }],
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
      getRequestAssets: () => requestAssets,
    })

    await router.load()

    expect(router.ssr!.manifest?.routes.__root__?.preloads).toEqual([
      { href: '/assets/rsc-client.js', crossOrigin: 'anonymous' },
      '/assets/root.js',
    ])
  })

  test('dehydrates request-scoped preload links into manifest data', async () => {
    const router = buildRouter()
    const manifest = buildManifest()

    attachRouterServerSsrUtils({
      router,
      manifest,
    })

    await router.load()
    await router.serverSsr!.dehydrate({
      requestAssets: {
        preloads: [{ href: '/assets/rsc-client.js', crossOrigin: 'anonymous' }],
        scripts: [
          {
            attrs: {
              src: '/assets/request-script.js',
              type: 'module',
            },
            children: 'console.log("request")',
          },
        ],
        css: [
          {
            href: '/assets/rsc-client.css',
            crossOrigin: 'use-credentials',
          },
        ],
      },
    })

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    const dehydratedManifest = parseSerializedRouter(scripts!).manifest!

    expect(dehydratedManifest.routes.__root__).toMatchObject({
      preloads: [
        { href: '/assets/rsc-client.js', crossOrigin: 'anonymous' },
        '/assets/root.js',
      ],
      scripts: [
        {
          attrs: {
            src: '/assets/request-script.js',
            type: 'module',
          },
          children: 'console.log("request")',
        },
      ],
      css: [
        { href: '/assets/rsc-client.css', crossOrigin: 'use-credentials' },
        '/assets/shared.css',
      ],
    })
    expect(Array.isArray(dehydratedManifest.routes.__root__?.css)).toBe(true)
    expect((dehydratedManifest.routes.__root__?.css as any).links).toBe(
      undefined,
    )
  })

  test('dehydrates preloads-only request assets into manifest data', async () => {
    const router = buildRouter()
    const manifest = buildManifest()

    attachRouterServerSsrUtils({
      router,
      manifest,
    })

    await router.load()
    await router.serverSsr!.dehydrate({
      requestAssets: {
        preloads: [{ href: '/assets/rsc-client.js', crossOrigin: 'anonymous' }],
      },
    })

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    const dehydratedManifest = parseSerializedRouter(scripts!).manifest!

    expect(dehydratedManifest.routes.__root__?.preloads).toEqual([
      { href: '/assets/rsc-client.js', crossOrigin: 'anonymous' },
      '/assets/root.js',
    ])
  })

  test('inlines stylesheet assets for SSR and strips stylesheet links from dehydration', async () => {
    const router = buildRouter()
    const manifest = buildInlineManifest()

    attachRouterServerSsrUtils({
      router,
      manifest,
    })

    await router.load()

    const ssrInlineCss = router.ssr!.manifest?.inlineStyle
    expect(ssrInlineCss).toMatchObject({
      children: '.shared{color:red}',
    })

    await router.serverSsr!.dehydrate()

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    const dehydratedRouter = parseSerializedRouter(scripts!)
    const dehydratedManifest = dehydratedRouter.manifest!
    const rootInlineCss = dehydratedManifest.inlineStyle
    const allLinks = Object.values(dehydratedManifest.routes).flatMap(
      (route) => route.css ?? [],
    )

    expect(rootInlineCss).toEqual({
      attrs: {
        suppressHydrationWarning: true,
      },
    })
    expect('inlineCss' in dehydratedManifest).toBe(false)
    expect(
      allLinks.some((asset) =>
        typeof asset === 'string'
          ? asset === '/assets/shared.css'
          : asset.href === '/assets/shared.css',
      ),
    ).toBe(false)
    expect(dehydratedManifest.routes['#']?.preloads).toEqual([
      '/assets/index.js',
    ])
  })

  test('memoizes prepared inline CSS while composing request assets freshly', async () => {
    const router = buildRouter()
    const manifest = buildInlineManifest()
    const requestAssets: ManifestRouteAssets = {
      preloads: ['/assets/request.js'],
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
      getRequestAssets: () => requestAssets,
    })

    await router.load()

    const first = router.ssr!.manifest!
    requestAssets.css = ['/assets/rsc.css']
    const second = router.ssr!.manifest!
    // The composed manifest is fresh because request assets are mutable, while
    // the immutable inline CSS preparation is reused for this route set.
    expect(second.routes).not.toBe(first.routes)
    expect(second.inlineStyle).toBe(first.inlineStyle)
    expect(first.inlineStyle).toMatchObject({
      children: '.shared{color:red}',
    })
    expect(first.routes.__root__?.preloads).toEqual([
      '/assets/request.js',
      '/assets/root.js',
    ])
    expect(first.routes.__root__?.css).toBeUndefined()
    expect(second.routes.__root__?.css).toEqual(['/assets/rsc.css'])
    expect(second.routes['/']?.css).toBeUndefined()
    expect(Object.keys(second.routes)).toEqual(Object.keys(manifest.routes))
    expect(second.routes['/posts']?.css).toEqual(['/assets/shared.css'])

    requestAssets.preloads = []
    requestAssets.css = []
    const withoutAssets = router.ssr!.manifest!
    expect(withoutAssets.routes.__root__).toEqual({
      preloads: ['/assets/root.js'],
    })
    expect(router.ssr!.manifest!.routes).toBe(withoutAssets.routes)
    expect(manifest.routes.__root__?.css).toEqual(['/assets/shared.css'])
  })

  test('refreshes the composed manifest when a stable request-assets object changes', async () => {
    const router = buildRouter()
    const manifest = buildManifest()
    const requestAssets: ManifestRouteAssets = {
      preloads: ['/assets/discovered-early.js'],
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
      getRequestAssets: () => requestAssets,
    })

    try {
      await router.load()

      const beforeDiscovery = router.ssr!.manifest
      expect(beforeDiscovery?.routes.__root__?.preloads).toEqual([
        '/assets/discovered-early.js',
        '/assets/root.js',
      ])

      // React Start RSC retains this object and replaces these members as it
      // discovers client references during the request.
      requestAssets.preloads = ['/assets/discovered-late.js']

      const afterDiscovery = router.ssr!.manifest
      expect(afterDiscovery).not.toBe(beforeDiscovery)
      expect(afterDiscovery?.routes.__root__?.preloads).toEqual([
        '/assets/discovered-late.js',
        '/assets/root.js',
      ])
    } finally {
      router.serverSsr?.cleanup()
    }
  })

  test('strips only inlinable stylesheet links from dehydrated manifest data', async () => {
    const router = buildRouter()
    const manifest: ServerManifest = {
      inlineCss: {
        styles: {
          '/assets/root-inline.css': '.root{color:red}',
          '/assets/index-inline.css': '.index{color:blue}',
        },
      },
      routes: {
        __root__: {
          css: [
            '/assets/root-inline.css',
            {
              href: '/assets/root-linked.css',
              crossOrigin: 'anonymous',
            },
          ],
        },
        '/': {
          css: [
            {
              href: '/assets/index-inline.css',
              crossOrigin: 'use-credentials',
            },
            '/assets/index-linked.css',
          ],
          preloads: ['/assets/index.js'],
        },
      },
    }

    attachRouterServerSsrUtils({
      router,
      manifest,
    })

    await router.load()

    expect(router.ssr!.manifest?.inlineStyle).toMatchObject({
      children: '.root{color:red}.index{color:blue}',
    })

    await router.serverSsr!.dehydrate()

    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    const dehydratedManifest = parseSerializedRouter(scripts!).manifest!

    expect(dehydratedManifest.routes.__root__?.css).toEqual([
      {
        href: '/assets/root-linked.css',
        crossOrigin: 'anonymous',
      },
    ])
    expect(dehydratedManifest.routes['#']?.css).toEqual([
      '/assets/index-linked.css',
    ])
    expect(dehydratedManifest.routes['#']?.preloads).toEqual([
      '/assets/index.js',
    ])
  })

  test('omits descendant assets past a terminal parent boundary', async () => {
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => {
        throw new Error('parent failed')
      },
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      isServer: true,
    })
    const manifest: ServerManifest = {
      inlineCss: {
        styles: {
          '/assets/root.css': '.root{}',
          '/assets/parent.css': '.parent{}',
          '/assets/child.css': '.child{}',
        },
      },
      routes: {
        [rootRoute.id]: { css: ['/assets/root.css'] },
        [parentRoute.id]: { css: ['/assets/parent.css'] },
        [childRoute.id]: {
          css: ['/assets/child.css'],
          preloads: ['/assets/child.js'],
        },
      },
    }

    attachRouterServerSsrUtils({ router, manifest })
    await router.load()

    expect(router.state.matches).toHaveLength(3)
    expect(router.ssr!.manifest?.inlineStyle?.children).toBe('.root{}.parent{}')

    await router.serverSsr!.dehydrate()
    const scripts = router.serverSsr!.takeInitialHydrationScriptTags()
    expect(scripts).toBeDefined()
    const dehydratedManifest = parseSerializedRouter(scripts!).manifest!

    expect(Object.keys(dehydratedManifest.routes)).toEqual([
      '__root__',
      '#parent',
    ])
    expect(dehydratedManifest.routes['#parent#child']).toBeUndefined()
  })
})
