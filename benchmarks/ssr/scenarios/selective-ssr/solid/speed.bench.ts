import { ssrBench } from '../../../bench'
import {
  assertSelectiveSanity,
  runSelectiveLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertSelectiveSanity(handler)

ssrBench('ssr selective (solid)', () => runSelectiveLoop(handler))
