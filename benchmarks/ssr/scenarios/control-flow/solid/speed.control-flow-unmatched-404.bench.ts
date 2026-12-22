import { ssrBench } from '../../../bench'
import { assertControlFlowSanity, runUnmatchedLoop } from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertControlFlowSanity(handler)

ssrBench('ssr control-flow unmatched 404 (solid)', () =>
  runUnmatchedLoop(handler),
)
