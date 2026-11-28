/**
 * A production Vite SSR build of a split route loads and emits no route HMR
 * runtime (SPEC G7), per framework, with the router packages bundled and left
 * for Node to load.
 */
import { describe, expect, test } from 'vitest'
import { tanstackRouter } from '../../src/vite'
import { build, frameworks, routeApp, routeHead } from '../build-harness'
import type { Framework, RouterPluginOptions } from '../build-harness'

const route = (
  framework: Framework,
) => `${routeHead(framework)}function Page() {
  return <p>MARK_PAGE</p>
}
export const Route = createFileRoute('/')({
  loader: () => 'data',
  component: Page,
})
`

/** Names only the route HMR runtime reads (minifiers keep them). */
const hmrMarkers =
  /__TSR_ROUTERS__|vite:afterUpdate|__tsrRouteHmr|MissingFactoryError|addStatusHandler/

/** A module file of the route HMR runtime. */
const hmrModule = /\/dist\/(?:esm|cjs|source)\/hmr[.-][\w.-]*$/

/** The modules Node loads for the app, and the rendered component. */
const script = `const { registerHooks } = await import('node:module')
const loaded = []
registerHooks({
  load(url, context, nextLoad) {
    loaded.push(url)
    return nextLoad(url, context)
  },
})
const app = await entry.load()
const html = await app.render(app.Route.options.component)
return { html, loaded }`

describe.each([false, true])('external packages: %s', (external) => {
  test.each(frameworks)(
    'a production %s server loads no route HMR code',
    async (framework) => {
      const files = routeApp(route(framework), { framework })
      const result = await build({
        bundler: 'vite',
        framework,
        files: {
          ...files,
          'app.ts': files['entry.ts']!,
          'entry.ts': `export const load = () => import('./app')\n`,
        },
        routerPlugins: (config: RouterPluginOptions) => [
          tanstackRouter(config),
          ...(external
            ? [
                {
                  name: 'test:external-router',
                  config: () => ({
                    ssr: {
                      external: [
                        ...(framework === 'solid'
                          ? []
                          : [`@tanstack/${framework}-router`]),
                        '@tanstack/router-core',
                      ],
                    },
                  }),
                },
              ]
            : []),
        ],
      })
      const { html, loaded } = (await result.run(script)).result as {
        html: string
        loaded: Array<string>
      }
      expect(html).toContain('MARK_PAGE')
      expect(loaded.some((url) => url.includes('/router-core/dist/'))).toBe(
        external,
      )
      expect(loaded.filter((url) => hmrModule.test(url))).toEqual([])
      for (const chunk of result.chunks) {
        expect(chunk.code, chunk.fileName).not.toMatch(hmrMarkers)
      }
    },
  )
})
