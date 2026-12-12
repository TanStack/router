import { test } from 'vitest'
import {
  assertServerFnScenario,
  benchName,
  runServerFnSendContextRequestLoop,
  serverFnBenchOptions,
  setupServerFnBench,
} from '../bench'
import type { StartRequestHandler } from '../bench'

const { default: handler } = (await import(
  /* @vite-ignore */ new URL('./dist/server/server.js', import.meta.url).href
)) as {
  default: StartRequestHandler
}
const context = await setupServerFnBench(handler)

await assertServerFnScenario(handler, context)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr server-fn send-context (react)'), async () =>
    runServerFnSendContextRequestLoop(handler, context),
  ).run(serverFnBenchOptions)
})
