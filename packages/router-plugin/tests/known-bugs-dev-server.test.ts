/**
 * Known router plugin bugs of main that show on a running dev server after
 * edits, each pinned fixed (oracle/KNOWN-BUGS.md). The route tree after a
 * `tsr.config.json` edit: vite-dev-replaced-generator.test.ts.
 */
import { describe, expect, test } from 'vitest'
import { rootRoute, routerDevServer } from './dev-server'
import { head } from './route-app'

describe('router config file', () => {
  /** `tsr.config.json` with the harness's plugin options. */
  const config = (routesDirectory: string) =>
    JSON.stringify({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory,
      generatedRouteTree: './routeTree.gen.ts',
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
