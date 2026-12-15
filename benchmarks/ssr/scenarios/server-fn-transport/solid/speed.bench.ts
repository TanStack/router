import { ssrBench } from '../../../bench'
import {
  assertServerFnTransportScenario,
  createServerFnMultipartLoop,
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

const { beforeEach, run } = createServerFnMultipartLoop(handler, context)
ssrBench('ssr server-fn multipart handler (solid)', run, { beforeEach })
