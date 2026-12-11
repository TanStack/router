import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  viewCache,
  getTelemetry,
  gotoApp,
  mounts,
  nav,
  printTimings,
  recordFrames,
  restoresOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Params & search'))

/** Every painted user view renders loader data for its own params/search. */
function expectNoStaleFrames(frames: Array<Array<Record<string, string>>>) {
  for (const frame of frames) {
    expect(frame.length).toBeLessThanOrEqual(1)
    for (const view of frame) {
      expect(view.loaded).toBe(`${view.param}|${view.q}`)
    }
  }
}

// `/users/$userId` opts in with `viewCache: true`, so it is cached in every
// Activity variant (including `opt-in`).
const kept = viewCache && restoresOnPush

test('each $userId keeps its own state and never shows stale data', async ({
  page,
}) => {
  await gotoApp(page)
  const stop = await recordFrames(page, '[data-testid="user-view"]')

  await nav(page, 'User 1', 'user 1 (cold)')
  await visible(page, 'user-counter').click()
  await nav(page, 'User 2', 'user 1 → user 2 (cold)')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '2')
  await expect(visible(page, 'user-counter')).toHaveText('count: 0')

  const logStart = (await getTelemetry(page)).effectLog.length
  await nav(page, 'User 1', 'user 2 → user 1 (cached)')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '1')
  await expect(visible(page, 'user-counter')).toHaveText(
    kept ? 'count: 1' : 'count: 0',
  )
  expect(await mounts(page, 'user:1')).toBe(kept ? 1 : 2)
  // Reveal re-runs effects, but only with the current values.
  const effects = (await getTelemetry(page)).effectLog.slice(logStart)
  expect(new Set(effects)).toEqual(new Set(['user:1::']))

  expectNoStaleFrames(await stop())
})

test('typing into a filter outside `loaderDeps` keeps focus and the view', async ({
  page,
}) => {
  await gotoApp(page, '/users/1')
  const stop = await recordFrames(page, '[data-testid="user-view"]')
  const input = page.getByLabel('Filter user 1')
  await input.click()
  await input.pressSequentially('tanstack', { delay: 30 })

  await expect(input).toBeFocused()
  await expect(input).toHaveValue('tanstack')
  await expect(visible(page, 'user-view')).toHaveAttribute(
    'data-filter',
    'tanstack',
  )
  await expect(visible(page, 'user-results')).toHaveText(
    'results for "", filtered by "tanstack"',
  )
  // Search outside `loaderDeps` keeps the match, so the same view updates.
  expect(await mounts(page, 'user:1')).toBe(1)
  await expect(page.getByTestId('user-view')).toHaveCount(1)
  expectNoStaleFrames(await stop())
})

test('a `loaderDeps` change gets its own view, like the data cache', async ({
  page,
}) => {
  await gotoApp(page, '/users/1?q=a')
  await visible(page, 'user-counter').click()
  const go = (q: string) =>
    page.evaluate(
      (q) =>
        (window as any).__router.navigate({
          to: '/users/$userId',
          params: { userId: '1' },
          search: { q },
        }),
      q,
    )
  await go('b')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-loaded', '1|b')
  await expect(visible(page, 'user-counter')).toHaveText(
    viewCache ? 'count: 0' : 'count: 1',
  )
  await go('a')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-loaded', '1|a')
  await expect(visible(page, 'user-counter')).toHaveText(
    kept || !viewCache ? 'count: 1' : 'count: 0',
  )
})

test('revealing a cached view with new search shows only fresh data', async ({
  page,
}) => {
  await gotoApp(page, '/users/1?filter=old')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-filter', 'old')
  await nav(page, '/xyz')
  const stop = await recordFrames(page, '[data-testid="user-view"]')
  const logStart = (await getTelemetry(page)).effectLog.length
  await page.evaluate(() =>
    (window as any).__router.navigate({
      to: '/users/$userId',
      params: { userId: '1' },
      search: { filter: 'new' },
    }),
  )
  await expect(visible(page, 'user-view')).toHaveAttribute('data-filter', 'new')
  const frames = await stop()
  expectNoStaleFrames(frames)
  expect(frames.flat().some((view) => view.filter === 'old')).toBe(false)
  const effects = (await getTelemetry(page)).effectLog.slice(logStart)
  expect(effects).toContain('user:1::new')
  expect(effects).not.toContain('user:1::old')
})
