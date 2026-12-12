import { test } from 'vitest'
import {
  assertRewriteScenario,
  benchName,
  rewriteBenchOptions,
  runRewriteLocalizedLoop,
} from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertRewriteScenario(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr rewrite localized (react)'), async () =>
    runRewriteLocalizedLoop(handler),
  ).run(rewriteBenchOptions)
})
