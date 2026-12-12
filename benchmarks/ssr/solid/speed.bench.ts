import { test } from 'vitest'
import { benchName, benchRunOptions } from '../../cpu-simulation'
import { runSsrRequestLoop } from '../bench-utils'
import type { StartRequestHandler } from '../bench-utils'

const appModuleUrl = new URL('./dist/server/server.js', import.meta.url).href
const benchmarkSeed = 0xcafebabe

const { default: handler } = (await import(
  /* @vite-ignore */ appModuleUrl
)) as {
  default: StartRequestHandler
}

test('ssr', async ({ bench }) => {
  await bench(benchName('ssr request loop (solid)'), async () =>
    runSsrRequestLoop(handler, { seed: benchmarkSeed }),
  ).run(
    benchRunOptions({
      warmupIterations: 100,
      time: 10_000,
      throws: true,
    }),
  )
})
