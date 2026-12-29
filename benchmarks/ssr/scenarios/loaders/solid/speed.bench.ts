import { ssrBench } from '../../../bench'
import {
  assertLoadersSanity,
  runLoadersLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertLoadersSanity(handler)

ssrBench('ssr loaders (solid)', () => runLoadersLoop(handler))
