import { ssrBench } from '../../../bench'
import { assertRewriteScenario, runRewritePassthroughLoop } from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertRewriteScenario(handler)

ssrBench('ssr rewrite passthrough (solid)', () =>
  runRewritePassthroughLoop(handler),
)
