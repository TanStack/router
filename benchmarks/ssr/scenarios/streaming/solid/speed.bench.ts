import { test } from 'vitest'
import {
  assertStreamingSanity,
  benchName,
  benchOptions,
  runStreamingLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertStreamingSanity(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr streaming deferred (solid)'), async () =>
    runStreamingLoop(handler),
  ).run(benchOptions)
})
