/**
 * A webpack or Rspack compiler whose target's platform is no web page or
 * worker (a versioned Electron main process, a `browserslist` query of Node
 * versions) builds server code: its development build adds no route HMR. A
 * universal target (a web page and Node) builds for the client, the side
 * that erases server code. The plugin reads the platform the compiler
 * resolved, whether it is applied with the configuration or to a compiler
 * that resolved its options already.
 */
import { describe, expect, test } from 'vitest'
import { build, routeApp, routeHead } from '../build-harness'

/** The route HMR runtime's entry, which a route module's HMR code calls (the router's own development code names none). */
const routeHmr = /__tsrRouteHmr/

const route = `${routeHead()}function Page() {
  return <p>MARK_PAGE</p>
}
export const Route = createFileRoute('/')({ component: Page })
`

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test.each(['electron30-main', 'browserslist:node 22'])(
    'a development build for %s adds no route HMR code',
    async (target) => {
      const result = await build({
        bundler,
        mode: 'development',
        files: routeApp(route),
        pluginOptions: { codeSplittingOptions: { addHmr: true } },
        configure: (options) => {
          options.target = target
        },
      })
      expect(result.chunks.length).toBeGreaterThan(0)
      for (const chunk of result.chunks) {
        expect(chunk.code, chunk.fileName).not.toMatch(routeHmr)
      }
    },
  )
})

describe.each(['webpack', 'rspack'] as const)('%s', (bundler) => {
  test('a development build for a web page and Node adds route HMR code', async () => {
    const result = await build({
      bundler,
      mode: 'development',
      files: routeApp(route),
      pluginOptions: { codeSplittingOptions: { addHmr: true } },
      configure: (options) => {
        options.target = ['web', 'node']
      },
    })
    expect(result.chunks.some((chunk) => routeHmr.test(chunk.code))).toBe(true)
  })

  // (a program applying the plugin to a compiler it created: `initialize`
  // comes after the compiler resolved its options)
  test('the plugin applied to a compiler that resolved its options splits the route', async () => {
    const { tanstackRouter } = await import(`../../src/${bundler}`)
    const result = await build({
      bundler,
      env: 'client',
      files: routeApp(route, { env: 'client' }),
      routerPlugins: (config) => [
        {
          apply(compiler: {
            hooks: {
              initialize: { tap: (name: string, fn: () => void) => void }
            }
          }) {
            compiler.hooks.initialize.tap('test:late', () =>
              tanstackRouter(config).apply(compiler),
            )
          },
        },
      ],
    })
    expect(result.where('MARK_PAGE')).toBe('lazy')
  })
})
