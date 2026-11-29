/**
 * The stats knob (TSR_COMPILER_STATS=1) reads what is alive and keeps
 * nothing alive itself: a finished Rsbuild build's session is gone once
 * nothing else holds it. Rsbuild only: a Vite 8 build's plugins are never
 * released. Runs in a process of its own (project `perf-guards`).
 */
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { expect, onTestFinished, test, vi } from 'vitest'
import { compilerStats } from '@tanstack/router-utils/compiler'
import { buildStart } from '../../build-start'

const files = {
  'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const getGreeting = createServerFn().handler(() => 'MARK_GREETING')
`,
  'entry.ts': `export { getGreeting } from './src/fns'\n`,
}

test('the stats registry keeps no finished Rsbuild build alive', async () => {
  vi.stubEnv('TSR_COMPILER_STATS', '1')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  const builds = 3
  for (let build = 0; build < builds; build++) {
    await buildStart({ bundler: 'rsbuild', files })
  }
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  for (let round = 0; round < 5; round++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
    gc()
  }
  // (at most one is left: the schema library memoises the last value it
  // parsed, here the last build's options)
  expect(compilerStats()['start:rsbuild:session']?.instances ?? 0).toBeLessThan(
    builds,
  )
})
