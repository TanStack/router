import { ssrBench } from '../../../bench'
import {
  assertSerializationScenario,
  runRichSerializationLoop,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertSerializationScenario(handler)

ssrBench('ssr dehydrate rich types (react)', () =>
  runRichSerializationLoop(handler),
)
