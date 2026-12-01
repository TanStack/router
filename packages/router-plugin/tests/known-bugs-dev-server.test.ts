/**
 * Known router plugin bugs of main that show on a running dev server after
 * edits, each pinned fixed beside a control (oracle/KNOWN-BUGS.md).
 */
import { describe, expect, test } from 'vitest'
import { rootRoute, routerDevServer } from './dev-server'
import { head } from './route-app'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

describe('router config file', () => {
  /** `tsr.config.json` with the harness's plugin options. */
  const config = (routesDirectory: string) =>
    JSON.stringify({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory,
      generatedRouteTree: './routeTree.gen.ts',
    })

  const route = (
    path: string,
  ) => `${head}export const Route = createFileRoute('${path}')({})
`

  /**
   * The route the app's generated route tree (`routeTree.gen.ts`) matches
   * at `pathname`: the real router over the tree, in the dev server's SSR
   * environment, after `router.load()`.
   */
  async function matchedRoute(server: DevServer, pathname: string) {
    const { routeTree } = await server.import('/routeTree.gen.ts')
    const { createMemoryHistory, createRouter } = await server.import(
      '@tanstack/react-router',
    )
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [pathname] }),
    })
    await router.load()
    return router.state.matches.at(-1)?.fullPath
  }

  /**
   * Starts with `tsr.config.json` reading the routes from `routes/`, then
   * points it to `pages/`, with `edits`. Returns the route the route tree
   * matches at `/about` afterwards (none before: `/about` is in `pages/`).
   */
  async function moveRoutesDirectory(edits: Record<string, string>) {
    const server = await routerDevServer({
      pluginOptions: null,
      files: {
        'tsr.config.json': config('./routes'),
        'routes/index.tsx': route('/'),
        'pages/__root.tsx': rootRoute,
        'pages/about.tsx': route('/about'),
      },
    })
    expect(await matchedRoute(server, '/about')).not.toBe('/about')
    await server.edit({ 'tsr.config.json': config('./pages') })
    await server.edit(edits)
    return matchedRoute(server, '/about')
  }

  // The next route file edit generates the route tree with the new
  // configuration. (Whether the `tsr.config.json` edit itself regenerates
  // it is free: SPEC J1.10.)
  test('a route file edit after a tsr.config.json edit generates the route tree with the new configuration', async () => {
    expect(
      await moveRoutesDirectory({
        'pages/about.tsx': route('/about') + '\n',
      }),
    ).toBe('/about')
  })

  // Bug: the plugin replaced its generator at the config edit without
  // running it, and the next run (of any file event, a route file's or
  // not) published the new generator's registry before its first
  // generation: no routes. Impact: until a route file event, every route
  // module compiled as a plain module (main: no route HMR handling; the
  // shared core: no code splitting, which it also sent to the page).
  test('a non-route file edit after a tsr.config.json edit leaves route modules compiled as routes', async () => {
    const server = await routerDevServer({
      pluginOptions: null,
      files: {
        'tsr.config.json': config('./routes'),
        'routes/__root.tsx': rootRoute,
        'routes/about.tsx': `${head}export const Route = createFileRoute('/about')({ component: () => 'MARK_ABOUT' })\n`,
        'shared.ts': `export const shared = 1\n`,
      },
    })
    const about = () => server.transform('/routes/about.tsx')
    expect(await about()).toContain('?tsr-split=component')
    await server.edit({
      'tsr.config.json': config('./routes').replace(
        '{',
        '{"quoteStyle":"double",',
      ),
    })
    await server.edit({ 'shared.ts': `export const shared = 2\n` })
    expect(await about()).toContain('?tsr-split=component')
  })
})
