import { test } from 'vitest'
import { benchLifecycle } from '../../cpu-simulation'
import { LINK_CASES } from './cases'
import { createSsrScenario, samplingOptions } from './scenario'
import type * as App from './src/ssr'
import type * as Prepared from './src/ssr-preload'

const future = process.env.LINK_FUTURE === '1'
const appUrl = new URL(
  future ? './dist/ssr-preload/app.js' : './dist/ssr/app.js',
  import.meta.url,
).href
const app: typeof App | typeof Prepared = await import(
  /* @vite-ignore */ appUrl
)
if (future !== 'renderFutureScenario' in app) {
  throw new Error(`Unexpected Link implementation for ${appUrl}`)
}
const renderScenario =
  'renderFutureScenario' in app ? app.renderFutureScenario : app.renderScenario
if (app.serverEnvironment !== true) {
  throw new Error('Link SSR benchmarks must use the production server build')
}

for (const { id, label } of LINK_CASES) {
  test(label, async ({ bench }) => {
    const scenario = createSsrScenario({ renderScenario }, id)
    function finish() {
      try {
        scenario.check()
      } finally {
        scenario.teardown()
      }
    }

    await bench(
      future ? `SSR future active Links: ${id}` : `SSR Links: ${id}`,
      benchLifecycle({ before: scenario.setup, after: finish }),
      scenario.batch,
    ).run(samplingOptions)
  })
}
