import { test } from 'vitest'
import {
  assertSelectiveSanity,
  benchName,
  benchOptions,
  runSelectiveLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertSelectiveSanity(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr selective (react)'), async () =>
    runSelectiveLoop(handler),
  ).run(benchOptions)
})
