import { ssrBench } from '../../../bench'
import {
  assertServerFnScenario,
  runServerFnRedirectRequestLoop,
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

ssrBench('ssr server-fn redirect (react)', () =>
  runServerFnRedirectRequestLoop(handler, context),
)
