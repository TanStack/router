import { test } from 'vitest'
import { coreBenchOptions } from './helpers'
import { setupNavigation, setupPreload } from './navigation'

test('navigation: headless navigate replace + blocking reload (16 navigations)', async ({
  bench,
  onTestFinished,
}) => {
  const { router, hooks, run } = await setupNavigation()
  onTestFinished(() => router.history.destroy())
  await bench(
    'navigation: headless navigate replace + blocking reload (16 navigations)',
    hooks,
    run,
  ).run(coreBenchOptions)
})

test('navigation: headless preloadRoute fresh + cache hit (16 preloads)', async ({
  bench,
  onTestFinished,
}) => {
  const { router, hooks, run } = await setupPreload()
  onTestFinished(() => router.history.destroy())
  await bench(
    'navigation: headless preloadRoute fresh + cache hit (16 preloads)',
    hooks,
    run,
  ).run(coreBenchOptions)
})
