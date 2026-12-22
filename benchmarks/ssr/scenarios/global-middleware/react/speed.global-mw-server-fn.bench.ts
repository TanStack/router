import { ssrBench } from '../../../bench'
import {
  assertGlobalMiddlewareScenario,
  runGlobalMiddlewareServerFnLoop,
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

ssrBench('ssr global-mw server-fn (react)', () =>
  runGlobalMiddlewareServerFnLoop(handler, context),
)
