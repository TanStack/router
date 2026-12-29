import { ssrBench } from '../../../bench'
import {
  assertStreamingSanity,
  runStreamingLoop,
  type StartRequestHandler,
} from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertStreamingSanity(handler)

ssrBench('ssr streaming deferred (react)', () => runStreamingLoop(handler))
