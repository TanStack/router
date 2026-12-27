import { ssrBench } from '../../../bench'
import {
  assertServerRouteMiddlewareResponse,
  runServerRouteMiddlewareLoop,
} from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertServerRouteMiddlewareResponse(handler)

ssrBench('ssr server-route middleware (react)', () =>
  runServerRouteMiddlewareLoop(handler),
)
