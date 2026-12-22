import { ssrBench } from '../bench'
import { runSsrRequestLoop } from '../bench-utils'
import type { StartRequestHandler } from '../bench-utils'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href
const benchmarkSeed = 0xdecafbad

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

ssrBench('ssr request loop (react)', () =>
  runSsrRequestLoop(handler, { seed: benchmarkSeed }),
)
