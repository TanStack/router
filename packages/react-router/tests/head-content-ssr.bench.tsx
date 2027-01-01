import ReactDOMServer from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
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

afterEach(() => {
  vi.unstubAllEnvs()
})

interface HeadFixture {
  metaCount: number
  linkCount?: number
  styleCount?: number
  headScriptCount?: number
  manifestCssCount?: number
  manifestPreloadCount?: number
  inlineCssSize?: number
  includeDevStyles?: boolean
  includeJsonLd?: boolean
  nested?: boolean
  nonce?: string
}

async function createSsrHeadFixture(options: HeadFixture | undefined) {
  const rootRoute = createRootRoute({
    head: options
      ? () => ({
          meta: [
            { charSet: 'utf-8' },
            {
              name: 'viewport',
              content: 'width=device-width, initial-scale=1',
            },
            { title: 'Root Title' },
            ...(options.includeJsonLd
              ? [
                  {
                    'script:ld+json': {
                      '@context': 'https://schema.org',
                      '@type': 'Article',
                      headline: 'TanStack Router SSR Head Benchmark',
                      author: {
                        '@type': 'Organization',
                        name: 'TanStack Router',
                      },
                    },
                  },
                ]
              : []),
            ...Array.from({ length: options.metaCount }, (_, i) => ({
              name: `meta-tag-${i}`,
              content: `meta-content-${i}`,
            })),
          ],
          links: Array.from({ length: options.linkCount ?? 0 }, (_, i) =>
            i % 2 === 0
              ? { rel: 'stylesheet', href: `/route-style-${i}.css` }
              : { rel: 'preload', as: 'font', href: `/font-${i}.woff2` },
          ),
          styles: Array.from({ length: options.styleCount ?? 0 }, (_, i) => ({
            id: `route-style-${i}`,
            children: `.route-${i}{color:#${String(i).padStart(6, '0')}}`,
          })),
          scripts: Array.from(
            { length: options.headScriptCount ?? 0 },
            (_, i) =>
              i % 2 === 0
                ? {
                    id: `head-json-${i}`,
                    type: 'application/ld+json',
                    children: `{"@type":"Thing","index":${i}}`,
                  }
                : { src: `/head-script-${i}.js`, async: true },
          ),
        })
      : undefined,
    component: () => null,
  })
  const indexRoute = createRoute({
    path: '/',
    getParentRoute: () => rootRoute,
    head: options
      ? () => ({
          meta: [
            { title: 'Index Title' },
            { name: 'description', content: 'SSR head benchmark page' },
          ],
          ...(options.nested && {
            links: [
              { rel: 'stylesheet', href: '/route-style-0.css' },
              undefined,
              { rel: 'icon', href: '/leaf.ico' },
            ],
            styles: [undefined, { id: 'leaf-style', children: '.leaf{}' }],
            scripts: [
              { src: '/head-script-1.js', async: true },
              undefined,
              { id: 'leaf-script', children: 'void 0' },
            ],
          }),
        })
      : undefined,
    component: () => null,
  })
  const nonce = options && (options.nonce ?? 'bench-nonce')
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute.addChildren([indexRoute]),
    isServer: true,
    ...(nonce && { ssr: { nonce } }),
  })

  if (options) {
    const css: NonNullable<Manifest['routes'][string]['css']> = Array.from(
      { length: options.manifestCssCount ?? 0 },
      (_, i) => `/assets/chunk-${i}.css`,
    )
    if (options.includeDevStyles) {
      css.push({ href: '/@tanstack-start/styles.css', [DEV_STYLES_ATTR]: true })
    }
    const manifest: Manifest = {
      routes: {
        [rootRoute.id]: {
          css,
          preloads: Array.from(
            { length: options.manifestPreloadCount ?? 0 },
            (_, i) => `/assets/preload-${i}.js`,
          ),
        },
      },
    }
    if (options.inlineCssSize) {
      manifest.inlineStyle = createInlineCssStyleAsset(
        '.s{color:red}'.repeat(Math.ceil(options.inlineCssSize / 13)),
      )
    }
    router.ssr = { manifest }
  }
  await router.load()
  return router
}

function headCase(
  name: string,
  options: HeadFixture | undefined,
  expected: Array<string>,
  iterations = 20,
) {
  test(name, async ({ bench }) => {
    if (options?.inlineCssSize) {
      vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')
    }
    const router = await createSsrHeadFixture(options)
    const Head = options?.includeDevStyles ? DevHeadContent : HeadContent
    const render = () =>
      ReactDOMServer.renderToString(
        <RouterContextProvider router={router}>
          <Head />
        </RouterContextProvider>,
      )
    const sample = render()
    if (!options) {
      expect(sample).toBe('')
    }
    for (const text of expected) {
      expect(sample).toContain(text)
    }

    let bytes = 0
    await bench(name, () => {
      bytes = 0
      for (let i = 0; i < iterations; i++) {
        bytes += render().length
      }
    }).run()
    expect(bytes).toBe(iterations * sample.length)
  })
}

describe('HeadContent SSR rendering', () => {
  headCase('HeadContent SSR: empty (no head tags, no nonce)', undefined, [])
  headCase(
    'HeadContent SSR: minimal (title + meta only)',
    { metaCount: 2, nonce: '' },
    ['<title>Index Title</title>', 'name="description"'],
  )
  const typical = {
    metaCount: 4,
    linkCount: 2,
    styleCount: 1,
    headScriptCount: 2,
    manifestCssCount: 2,
    manifestPreloadCount: 3,
  }
  headCase(
    'HeadContent SSR: typical TanStack Start page',
    { ...typical, includeJsonLd: true },
    [
      '<title>Index Title</title>',
      'application/ld+json',
      '/assets/chunk-0.css',
      '/assets/preload-0.js',
      '/head-script-1.js',
    ],
  )
  headCase(
    'HeadContent SSR: nested routes with duplicate and optional tags',
    { ...typical, nested: true },
    ['/route-style-0.css', '/leaf.ico', 'leaf-style', 'leaf-script'],
  )
  headCase(
    'HeadContent SSR: inline CSS page (16KB manifest inlineStyle)',
    {
      metaCount: 4,
      linkCount: 1,
      headScriptCount: 1,
      manifestPreloadCount: 3,
      inlineCssSize: 16 * 1024,
    },
    ['data-tsr-inline-css=""', '.s{color:red}'],
  )
  headCase(
    'HeadContent SSR: many head tags (16 meta + 8 links + 4 styles + 4 scripts + manifest)',
    {
      metaCount: 16,
      linkCount: 8,
      styleCount: 4,
      headScriptCount: 4,
      manifestCssCount: 4,
      manifestPreloadCount: 6,
      includeJsonLd: true,
    },
    ['meta-tag-15', 'route-style-3', '/assets/preload-5.js'],
    10,
  )
  headCase(
    'HeadContent.dev SSR: typical TanStack Start page with dev styles',
    { ...typical, includeDevStyles: true },
    [DEV_STYLES_ATTR, '<title>Index Title</title>'],
  )

  test('Asset SSR: non-script head tags (title + meta + link + style + inlineCss)', async ({
    bench,
  }) => {
    vi.stubEnv('TSS_INLINE_CSS_ENABLED', 'true')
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
          attrs={{
            rel: 'stylesheet',
            href: '/bench.css',
            nonce: 'bench-nonce',
          }}
        />
        <Asset tag="style" attrs={{ id: 'bench-style', nonce: 'bench-nonce' }}>
          {'.bench{color:red}'}
        </Asset>
        <Asset
          tag="style"
          attrs={{ id: 'bench-inline', nonce: 'bench-nonce' }}
          inlineCss
        >
          {'.inline{color:blue}'}
        </Asset>
      </RouterContextProvider>
    )
    const sample = ReactDOMServer.renderToString(tree)
    expect(sample).toContain('<title>Bench Title</title>')
    expect(sample).toContain('data-tsr-inline-css=""')

    let bytes = 0
    await bench(
      'Asset SSR: non-script head tags (title + meta + link + style + inlineCss)',
      () => {
        bytes = 0
        for (let i = 0; i < 20; i++) {
          bytes += ReactDOMServer.renderToString(tree).length
        }
      },
    ).run()
    expect(bytes).toBe(20 * sample.length)
  })
})
