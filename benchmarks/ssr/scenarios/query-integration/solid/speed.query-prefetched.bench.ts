import { test } from 'vitest'
import {
  assertQueryPrefetchedSanity,
  benchOptions,
  runQueryPrefetchedLoop,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertQueryPrefetchedSanity(handler)

test('ssr', async ({ bench }) => {
  await bench('ssr query integration prefetched (solid)', async () =>
    runQueryPrefetchedLoop(handler),
  ).run(benchOptions)
})
