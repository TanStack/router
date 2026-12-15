import { ssrBench } from '../../../bench'
import {
  assertQueryStreamingSanity,
  runQueryStreamingLoop,
} from '../shared-bench'
import type { StartRequestHandler } from '../shared-bench'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

await assertQueryStreamingSanity(handler)

ssrBench('ssr query integration streaming (react)', () =>
  runQueryStreamingLoop(handler),
)
