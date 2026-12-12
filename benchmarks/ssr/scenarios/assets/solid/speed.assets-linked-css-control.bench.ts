import { ssrBench } from '../../../bench'
import { assertAssetsScenario, runAssetsLinkedControlLoop } from '../shared'
import type { StartRequestHandler } from '../shared'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertAssetsScenario(handler)

ssrBench('ssr assets linked-css control (solid)', () =>
  runAssetsLinkedControlLoop(handler),
)
