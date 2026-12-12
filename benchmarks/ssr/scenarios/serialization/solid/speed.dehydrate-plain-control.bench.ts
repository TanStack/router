import { test } from 'vitest'
import {
  assertSerializationScenario,
  benchName,
  runPlainSerializationLoop,
  serializationBenchOptions,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertSerializationScenario(handler)

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr dehydrate plain control (solid)'), async () =>
    runPlainSerializationLoop(handler),
  ).run(serializationBenchOptions)
})
