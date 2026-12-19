import { test } from 'vitest'
import { cpuBenchmark } from '../cpu-simulation'
import { setupNavigation, setupNotFound, setupPreload } from './navigation'

function navigationBench(
  name: string,
  setup: typeof setupNavigation | typeof setupNotFound,
) {
  test(name, async ({ bench, onTestFinished }) => {
    const { router, hooks, run } = await setup()
    onTestFinished(() => router.history.destroy())
    const { label, options, fn } = cpuBenchmark('router-core', name, run)
    await bench(label, hooks, fn).run(options)
  })
}

navigationBench(
  'navigation: headless navigate replace + blocking reload (16 navigations)',
  setupNavigation,
)

navigationBench(
  'navigation: headless preloadRoute fresh + cache hit (16 preloads)',
  setupPreload,
)

navigationBench(
  'navigation: headless layout not-found + recovery (16 navigations)',
  setupNotFound,
)
