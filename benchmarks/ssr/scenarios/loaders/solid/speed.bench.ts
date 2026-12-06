import { test } from 'vitest'
import {
  assertLoadersSanity,
  benchName,
  benchOptions,
  runLoadersLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertLoadersSanity(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr loaders (solid)'), async () =>
    runLoadersLoop(handler),
  ).run(benchOptions)
})
