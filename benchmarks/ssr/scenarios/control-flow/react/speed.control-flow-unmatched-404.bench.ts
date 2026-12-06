import { test } from 'vitest'
import {
  assertControlFlowSanity,
  benchName,
  controlFlowBenchOptions,
  runUnmatchedLoop,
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
  await bench(benchName('ssr control-flow unmatched 404 (react)'), async () =>
    runUnmatchedLoop(handler),
  ).run(controlFlowBenchOptions)
})
