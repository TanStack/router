import ReactDOMServer from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import {
  Asset,
  RouterContextProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import type { Manifest } from '@tanstack/router-core'

let benchmarkSink = 0

async function createSsrScriptsFixture(options: {
  routeScriptCount: number
  manifestScriptCount: number
  includeHydrationScripts: boolean
}) {
  const rootRoute = createRootRoute({
    scripts: () =>
      Array.from({ length: options.routeScriptCount }, (_, i) =>
        i % 2 === 0
          ? {
              id: `route-inline-${i}`,
              type: 'application/json',
              children: `{"index":${i}}`,
            }
          : {
              src: `/route-script-${i}.js`,
            },
      ),
    component: () => null,
  })

  const indexRoute = createRoute({
    path: '/',
    getParentRoute: () => rootRoute,
    loader: () => ({ ok: true, count: options.routeScriptCount }),
    component: () => null,
  })

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute.addChildren([indexRoute]),
    isServer: true,
    ssr: { nonce: 'bench-nonce' },
  })

  const manifest: Manifest = {
    routes: {
      [rootRoute.id]: {
        scripts: Array.from(
          { length: options.manifestScriptCount },
          (_, i) => ({
            attrs: {
              src: `/assets/entry-${i}.js`,
              type: 'module',
              async: true,
            },
          }),
        ),
      },
    },
  }

  attachRouterServerSsrUtils({ router, manifest })
  await router.load()
  await router.serverSsr!.dehydrate()

  const ssr = router.ssr
  const initialTags = options.includeHydrationScripts
    ? router.serverSsr!.takeInitialHydrationScriptTags()
    : undefined

  router.serverSsr!.cleanup()

  const benchRouter = Object.create(router, {
    ssr: {
      value: ssr,
    },
    serverSsr: {
      value: options.includeHydrationScripts
        ? { takeInitialHydrationScriptTags: () => initialTags }
        : undefined,
    },
  }) as typeof router

  return benchRouter
}

describe('Scripts SSR rendering', () => {
  test('Scripts SSR: initial hydration scripts only', async ({ bench }) => {
    const router = await createSsrScriptsFixture({
      routeScriptCount: 0,
      manifestScriptCount: 0,
      includeHydrationScripts: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <Scripts />
      </RouterContextProvider>,
    )
    expect(sample).toContain('$_TSR')
    expect(sample).toContain('$tsr-stream-boundary')

    await bench('Scripts SSR: initial hydration scripts only', () => {
      let total = 0
      for (let i = 0; i < 20; i++) {
        total += ReactDOMServer.renderToString(
          <RouterContextProvider router={router}>
            <Scripts />
          </RouterContextProvider>,
        ).length
      }
      benchmarkSink = total
    }).run()
  })

  test('Scripts SSR: typical TanStack Start page (hydration + route + manifest)', async ({
    bench,
  }) => {
    const router = await createSsrScriptsFixture({
      routeScriptCount: 2,
      manifestScriptCount: 2,
      includeHydrationScripts: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <Scripts />
      </RouterContextProvider>,
    )
    expect(sample).toContain('route-inline-0')
    expect(sample).toContain('src="/assets/entry-0.js"')
    expect(sample).toContain('$tsr-stream-boundary')

    await bench(
      'Scripts SSR: typical TanStack Start page (hydration + route + manifest)',
      () => {
        let total = 0
        for (let i = 0; i < 20; i++) {
          total += ReactDOMServer.renderToString(
            <RouterContextProvider router={router}>
              <Scripts />
            </RouterContextProvider>,
          ).length
        }
        benchmarkSink = total
      },
    ).run()
  })

  test('Scripts SSR: many scripts (hydration + 16 route + 8 manifest)', async ({
    bench,
  }) => {
    const router = await createSsrScriptsFixture({
      routeScriptCount: 16,
      manifestScriptCount: 8,
      includeHydrationScripts: true,
    })

    const sample = ReactDOMServer.renderToString(
      <RouterContextProvider router={router}>
        <Scripts />
      </RouterContextProvider>,
    )
    expect(sample).toContain('route-inline-14')
    expect(sample).toContain('src="/assets/entry-7.js"')

    await bench(
      'Scripts SSR: many scripts (hydration + 16 route + 8 manifest)',
      () => {
        let total = 0
        for (let i = 0; i < 10; i++) {
          total += ReactDOMServer.renderToString(
            <RouterContextProvider router={router}>
              <Scripts />
            </RouterContextProvider>,
          ).length
        }
        benchmarkSink = total
      },
    ).run()
  })

  test('Asset SSR: script tags (inline + external)', async ({ bench }) => {
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/'] }),
      routeTree: createRootRoute(),
      isServer: true,
    })

    const tree = (
      <RouterContextProvider router={router}>
        <Asset
          tag="script"
          attrs={{ src: '/head-script.js', nonce: 'bench-nonce' }}
        />
        <Asset tag="script" attrs={{ id: 'head-inline', nonce: 'bench-nonce' }}>
          {'window.__head = true'}
        </Asset>
      </RouterContextProvider>
    )
    const sample = ReactDOMServer.renderToString(tree)
    expect(sample).toContain('/head-script.js')
    expect(sample).toContain('window.__head = true')

    await bench('Asset SSR: script tags (inline + external)', () => {
      let total = 0
      for (let i = 0; i < 20; i++) {
        total += ReactDOMServer.renderToString(tree).length
      }
      benchmarkSink = total
    }).run()
  })
})

void benchmarkSink
