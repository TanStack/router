import { ssrBench } from '../../../bench'
import {
  assertServerFnTransportScenario,
  createServerFnRawStreamLoop,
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

const { beforeEach, run } = createServerFnRawStreamLoop(handler, context)
ssrBench('ssr server-fn raw-stream handler (solid)', run, { beforeEach })
