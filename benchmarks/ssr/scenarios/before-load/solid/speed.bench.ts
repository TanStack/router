import { test } from 'vitest'
import {
  assertBeforeLoadScenario,
  beforeLoadBenchOptions,
  benchName,
  runBeforeLoadLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertBeforeLoadScenario(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr before-load chain (solid)'), async () =>
    runBeforeLoadLoop(handler),
  ).run(beforeLoadBenchOptions)
})
