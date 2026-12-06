import { test } from 'vitest'
import {
  assertControlFlowSanity,
  benchName,
  controlFlowBenchOptions,
  runNotFoundLoop,
} from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertControlFlowSanity(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr not-found (solid)'), async () =>
    runNotFoundLoop(handler),
  ).run(controlFlowBenchOptions)
})
