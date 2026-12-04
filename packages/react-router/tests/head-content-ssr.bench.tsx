import ReactDOMServer from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import {
  DEV_STYLES_ATTR,
  createInlineCssStyleAsset,
} from '@tanstack/router-core'
import {
  Asset,
  HeadContent,
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { HeadContent as DevHeadContent } from '../src/HeadContent.dev'
import type { Manifest } from '@tanstack/router-core'

let benchmarkSink = 0

async function createSsrHeadFixture(options: {
  metaCount: number
  linkCount: number
  styleCount: number
  headScriptCount: number
  manifestCssCount: number
  manifestPreloadCount: number
  inlineCssSize?: number
  includeDevStyles?: boolean
  includeJsonLd?: boolean
  nonce?: string
  empty?: boolean
}) {
  if (options.empty) {
    const rootRoute = createRootRoute({ component: () => null })
    const indexRoute = createRoute({
      path: '/',
      getParentRoute: () => rootRoute,
      component: () => null,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: rootRoute.addChildren([indexRoute]),
      isServer: true,
    })
    await router.load()
    return router
  }

  const rootRoute = createRootRoute({
    head: () => ({
      meta: [
        { charSet: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { title: 'Root Title' },
        ...(options.includeJsonLd
          ? [
              {
                'script:ld+json': {
                  '@context': 'https://schema.org',
                  '@type': 'Article',
                  headline: 'TanStack Router SSR Head Benchmark',
                  author: { '@type': 'Organization', name: 'TanStack Router' },
                },
              },
            ]
          : []),
        ...Array.from({ length: options.metaCount }, (_, i) => ({
          name: `meta-tag-${i}`,
          content: `meta-content-${i}`,
        })),
      ],
      links: Array.from({ length: options.linkCount }, (_, i) =>
        i % 2 === 0
          ? { rel: 'stylesheet', href: `/route-style-${i}.css` }
          : { rel: 'preload', as: 'font', href: `/font-${i}.woff2` },
      ),
      styles: Array.from({ length: options.styleCount }, (_, i) => ({
        id: `route-style-${i}`,
        children: `.route-${i}{color:#${String(i).padStart(6, '0')}}`,
      })),
      scripts: Array.from({ length: options.headScriptCount }, (_, i) =>
        i % 2 === 0
          ? {
              id: `head-json-${i}`,
              type: 'application/ld+json',
              children: `{"@type":"Thing","index":${i}}`,
            }
          : { src: `/head-script-${i}.js`, async: true },
      ),
    }),
    component: () => null,
  })

  const indexRoute = createRoute({
    path: '/',
    getParentRoute: () => rootRoute,
    head: () => ({
      meta: [
        { title: 'Index Title' },
        { name: 'description', content: 'SSR head benchmark page' },
      ],
    }),
    component: () => null,
  })

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute.addChildren([indexRoute]),
    isServer: true,
    ...(options.nonce === undefined
      ? { ssr: { nonce: 'bench-nonce' } }
      : options.nonce
        ? { ssr: { nonce: options.nonce } }
        : {}),
  })

  const cssEntries: NonNullable<Manifest['routes'][string]['css']> = Array.from(
    { length: options.manifestCssCount },
    (_, i) => `/assets/chunk-${i}.css`,
  )
  if (options.includeDevStyles) {
    cssEntries.push({
      href: '/@tanstack-start/styles.css',
      [DEV_STYLES_ATTR]: true,
    })
  }

  const inlineCss = options.inlineCssSize
    ? '.s{color:red}'.repeat(Math.ceil(options.inlineCssSize / 13))
    : undefined

  const manifest: Manifest = {
    ...(inlineCss ? { inlineStyle: createInlineCssStyleAsset(inlineCss) } : {}),
    routes: {
      [rootRoute.id]: {
        css: cssEntries,
        preloads: Array.from(
          { length: options.manifestPreloadCount },
          (_, i) => `/assets/preload-${i}.js`,
        ),
      },
    },
  }

  router.ssr = { manifest }
  await router.load()

  return router
}

describe('HeadContent SSR rendering', () => {
  test('HeadContent SSR: empty (no head tags, no nonce)', async ({ bench }) => {
    const router = await createSsrHeadFixture({
      metaCount: 0,
      linkCount: 0,
      styleCount: 0,
      headScriptCount: 0,
      manifestCssCount: 0,
      manifestPreloadCount: 0,
      empty: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <HeadContent />
      </RouterContextProvider>,
    )
    expect(sample).toBe('')

    await bench('HeadContent SSR: empty (no head tags, no nonce)', () => {
      let total = 0
      for (let i = 0; i < 20; i++) {
        total +=
          ReactDOMServer.renderToString(
            <RouterContextProvider router={router}>
              <HeadContent />
            </RouterContextProvider>,
          ).length + 1
      }
      benchmarkSink = total
    }).run()
    expect(benchmarkSink).toBe(20)
  })

  test('HeadContent SSR: minimal (title + meta only)', async ({ bench }) => {
    const router = await createSsrHeadFixture({
      metaCount: 2,
      linkCount: 0,
      styleCount: 0,
      headScriptCount: 0,
      manifestCssCount: 0,
      manifestPreloadCount: 0,
      nonce: '',
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <HeadContent />
      </RouterContextProvider>,
    )
    expect(sample).toContain('<title>Index Title</title>')
    expect(sample).toContain('name="description"')

    await bench('HeadContent SSR: minimal (title + meta only)', () => {
      let total = 0
      for (let i = 0; i < 20; i++) {
        total += ReactDOMServer.renderToString(
          <RouterContextProvider router={router}>
            <HeadContent />
          </RouterContextProvider>,
        ).length
      }
      benchmarkSink = total
    }).run()
    expect(benchmarkSink).toBeGreaterThan(0)
  })

  test('HeadContent SSR: typical TanStack Start page', async ({ bench }) => {
    const router = await createSsrHeadFixture({
      metaCount: 4,
      linkCount: 2,
      styleCount: 1,
      headScriptCount: 2,
      manifestCssCount: 2,
      manifestPreloadCount: 3,
      includeJsonLd: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <HeadContent />
      </RouterContextProvider>,
    )
    expect(sample).toContain('<title>Index Title</title>')
    expect(sample).toContain('application/ld+json')
    expect(sample).toContain('/assets/chunk-0.css')
    expect(sample).toContain('/assets/preload-0.js')
    expect(sample).toContain('/head-script-1.js')

    await bench('HeadContent SSR: typical TanStack Start page', () => {
      let total = 0
      for (let i = 0; i < 20; i++) {
        total += ReactDOMServer.renderToString(
          <RouterContextProvider router={router}>
            <HeadContent />
          </RouterContextProvider>,
        ).length
      }
      benchmarkSink = total
    }).run()
    expect(benchmarkSink).toBeGreaterThan(0)
  })

  test('HeadContent SSR: inline CSS page (16KB manifest inlineStyle)', async ({
    bench,
  }) => {
    const prev = process.env.TSS_INLINE_CSS_ENABLED
    process.env.TSS_INLINE_CSS_ENABLED = 'true'

    try {
      const router = await createSsrHeadFixture({
        metaCount: 4,
        linkCount: 1,
        styleCount: 0,
        headScriptCount: 1,
        manifestCssCount: 0,
        manifestPreloadCount: 3,
        inlineCssSize: 16 * 1024,
      })

      const sample = ReactDOMServer.renderToString(
        <RouterContextProvider router={router}>
          <HeadContent />
        </RouterContextProvider>,
      )
      expect(sample).toContain('data-tsr-inline-css=""')
      expect(sample).toContain('.s{color:red}')

      await bench(
        'HeadContent SSR: inline CSS page (16KB manifest inlineStyle)',
        () => {
          let total = 0
          for (let i = 0; i < 20; i++) {
            total += ReactDOMServer.renderToString(
              <RouterContextProvider router={router}>
                <HeadContent />
              </RouterContextProvider>,
            ).length
          }
          benchmarkSink = total
        },
      ).run()
      expect(benchmarkSink).toBeGreaterThan(0)
    } finally {
      if (prev === undefined) {
        delete process.env.TSS_INLINE_CSS_ENABLED
      } else {
        process.env.TSS_INLINE_CSS_ENABLED = prev
      }
    }
  })

  test('HeadContent SSR: many head tags (16 meta + 8 links + 4 styles + 4 scripts + manifest)', async ({
    bench,
  }) => {
    const router = await createSsrHeadFixture({
      metaCount: 16,
      linkCount: 8,
      styleCount: 4,
      headScriptCount: 4,
      manifestCssCount: 4,
      manifestPreloadCount: 6,
      includeJsonLd: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <HeadContent />
      </RouterContextProvider>,
    )
    expect(sample).toContain('meta-tag-15')
    expect(sample).toContain('route-style-3')
    expect(sample).toContain('/assets/preload-5.js')

    await bench(
      'HeadContent SSR: many head tags (16 meta + 8 links + 4 styles + 4 scripts + manifest)',
      () => {
        let total = 0
        for (let i = 0; i < 10; i++) {
          total += ReactDOMServer.renderToString(
            <RouterContextProvider router={router}>
              <HeadContent />
            </RouterContextProvider>,
          ).length
        }
        benchmarkSink = total
      },
    ).run()
    expect(benchmarkSink).toBeGreaterThan(0)
  })

  test('HeadContent.dev SSR: typical TanStack Start page with dev styles', async ({
    bench,
  }) => {
    const router = await createSsrHeadFixture({
      metaCount: 4,
      linkCount: 2,
      styleCount: 1,
      headScriptCount: 2,
      manifestCssCount: 2,
      manifestPreloadCount: 3,
      includeDevStyles: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <DevHeadContent />
      </RouterContextProvider>,
    )
    expect(sample).toContain(DEV_STYLES_ATTR)
    expect(sample).toContain('<title>Index Title</title>')

    await bench(
      'HeadContent.dev SSR: typical TanStack Start page with dev styles',
      () => {
        let total = 0
        for (let i = 0; i < 20; i++) {
          total += ReactDOMServer.renderToString(
            <RouterContextProvider router={router}>
              <DevHeadContent />
            </RouterContextProvider>,
          ).length
        }
        benchmarkSink = total
      },
    ).run()
    expect(benchmarkSink).toBeGreaterThan(0)
  })

  test('Asset SSR: non-script head tags (title + meta + link + style + inlineCss)', async ({
    bench,
  }) => {
    const prev = process.env.TSS_INLINE_CSS_ENABLED
    process.env.TSS_INLINE_CSS_ENABLED = 'true'

    try {
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: createRootRoute(),
        isServer: true,
      })

      const tree = (
        <RouterContextProvider router={router}>
          <Asset tag="title">Bench Title</Asset>
          <Asset
            tag="meta"
            attrs={{ name: 'description', content: 'Bench description' }}
          />
          <Asset
            tag="link"
            attrs={{ rel: 'stylesheet', href: '/bench.css' }}
            nonce="bench-nonce"
          />
          <Asset tag="style" attrs={{ id: 'bench-style' }} nonce="bench-nonce">
            {'.bench{color:red}'}
          </Asset>
          <Asset
            tag="style"
            attrs={{ id: 'bench-inline' }}
            inlineCss
            nonce="bench-nonce"
          >
            {'.inline{color:blue}'}
          </Asset>
        </RouterContextProvider>
      )

      const sample = ReactDOMServer.renderToString(tree)
      expect(sample).toContain('<title>Bench Title</title>')
      expect(sample).toContain('data-tsr-inline-css=""')

      await bench(
        'Asset SSR: non-script head tags (title + meta + link + style + inlineCss)',
        () => {
          let total = 0
          for (let i = 0; i < 20; i++) {
            total += ReactDOMServer.renderToString(tree).length
          }
          benchmarkSink = total
        },
      ).run()
      expect(benchmarkSink).toBeGreaterThan(0)
    } finally {
      if (prev === undefined) {
        delete process.env.TSS_INLINE_CSS_ENABLED
      } else {
        process.env.TSS_INLINE_CSS_ENABLED = prev
      }
    }
  })
})
