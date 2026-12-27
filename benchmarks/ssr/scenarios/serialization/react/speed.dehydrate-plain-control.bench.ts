import { ssrBench } from '../../../bench'
import {
  assertSerializationScenario,
  runPlainSerializationLoop,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertSerializationScenario(handler)

ssrBench('ssr dehydrate plain control (react)', () =>
  runPlainSerializationLoop(handler),
)
