import { test } from 'vitest'
import {
  assertQueryStreamingSanity,
  benchOptions,
  runQueryStreamingLoop,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertQueryStreamingSanity(handler)

test('ssr', async ({ bench }) => {
  await bench('ssr query integration streaming (react)', async () =>
    runQueryStreamingLoop(handler),
  ).run(benchOptions)
})
