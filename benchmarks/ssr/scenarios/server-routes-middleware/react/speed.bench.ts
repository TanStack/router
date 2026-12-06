import { test } from 'vitest'
import {
  assertServerRouteMiddlewareResponse,
  benchName,
  runServerRouteMiddlewareLoop,
  serverRouteMiddlewareBenchOptions,
} from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertServerRouteMiddlewareResponse(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr server-route middleware (react)'), async () =>
    runServerRouteMiddlewareLoop(handler),
  ).run(serverRouteMiddlewareBenchOptions)
})
