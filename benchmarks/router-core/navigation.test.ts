import assert from 'node:assert/strict'
import { test } from 'node:test'
import './setup.ts'
import {
  setupNavigation,
  setupNotFound,
  setupPreload,
  targets,
} from './navigation.ts'

test('not-found laps recover on the valid sibling', async (t) => {
  const { router, hooks, run } = await setupNotFound()
  t.after(() => router.history.destroy())
  for (let lap = 0; lap < 2; lap++) {
    hooks.beforeEach()
    await run()
    hooks.afterEach()
    assert.equal(router.state.matches[2]?.loaderData, 'valid')
  }
})

test('each lap revisits eight warm destinations and returns to the same project', async (t) => {
  const { router, hooks, run } = await setupNavigation()
  t.after(() => router.history.destroy())

  for (let lap = 0; lap < 2; lap++) {
    hooks.beforeEach()
    assert.equal(router.state.location.href, '/orgs/globex/projects/delta')
    const paths = new Set<string>()
    for (const target of targets) {
      const location = router.buildLocation(target)
      paths.add(location.href)
      assert.equal(router.matchRoutes(location)[1]?.status, 'success')
    }
    assert.equal(paths.size, 8)
    await run()
    hooks.afterEach()
  }
})

test('preload resets before each invocation, including repeated samples', async (t) => {
  const { router, hooks, run } = await setupPreload()
  t.after(() => router.history.destroy())

  for (let lap = 0; lap < 2; lap++) {
    hooks.beforeEach()
    for (const target of targets) {
      const location = router.buildLocation(target)
      assert.equal(router.matchRoutes(location)[1]?.status, 'pending')
    }
    await run()
    hooks.afterEach()
    for (const target of targets) {
      const location = router.buildLocation(target)
      assert.equal(router.matchRoutes(location)[1]?.status, 'success')
    }
  }
})

test('preload rejects a lap contaminated with a cache hit on the first pass', async (t) => {
  const { router, hooks, run } = await setupPreload()
  t.after(() => router.history.destroy())
  hooks.beforeEach()
  await router.preloadRoute(targets[7])
  await run()
  assert.throws(() => hooks.afterEach(), assert.AssertionError)
})
