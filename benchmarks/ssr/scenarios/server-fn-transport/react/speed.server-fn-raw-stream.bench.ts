import { test } from 'vitest'
import {
  assertServerFnTransportScenario,
  benchName,
  runServerFnRawStreamRequestLoop,
  serverFnTransportBenchOptions,
  setupServerFnTransportBench,
} from '../bench'
import type { StartRequestHandler } from '../bench'

const { default: handler } = (await import(
  /* @vite-ignore */ new URL('./dist/server/server.js', import.meta.url).href
)) as {
  default: StartRequestHandler
}
const context = await setupServerFnTransportBench(handler)

await assertServerFnTransportScenario(handler, context)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr server-fn raw-stream (react)'), async () =>
    runServerFnRawStreamRequestLoop(handler, context),
  ).run(serverFnTransportBenchOptions)
})
