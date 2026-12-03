/**
 * A webpack or Rspack compiler whose target's platform is no web page or
 * worker (a versioned Electron main process, a `browserslist` query of Node
 * versions) builds server code: its development build adds no route HMR.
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
