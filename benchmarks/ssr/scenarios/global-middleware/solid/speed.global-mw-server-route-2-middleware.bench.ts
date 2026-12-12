import { test } from 'vitest'
import {
  assertGlobalMiddlewareScenario,
  benchName,
  globalMiddlewareBenchOptions,
  runGlobalMiddlewareServerRouteLoop,
  setupGlobalMiddlewareBench,
} from '../bench'
import type { StartRequestHandler } from '../bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}
const context = await setupGlobalMiddlewareBench(handler)

await assertGlobalMiddlewareScenario(handler, context)

test('ssr', async ({ bench }) => {
  await bench(
    benchName('ssr global-mw server-route 2 middlewares (solid)'),
    async () => runGlobalMiddlewareServerRouteLoop(handler, 2),
  ).run(globalMiddlewareBenchOptions)
})
