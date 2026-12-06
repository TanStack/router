import { test } from 'vitest'
import {
  assertAssetsScenario,
  assetsBenchOptions,
  benchName,
  runAssetsInlineLoop,
} from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertAssetsScenario(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr assets inline-css cdn (react)'), async () =>
    runAssetsInlineLoop(handler),
  ).run(assetsBenchOptions)
})
