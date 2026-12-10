import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  activity,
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

// `/users/$userId` opts in with `activity: true`, so it is cached in every
// Activity variant (including `opt-in`).
const kept = activity && restoresOnPush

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
  expect(new Set(effects)).toEqual(new Set(['user:1:']))

  expectNoStaleFrames(await stop())
})

test('typing into a search-driven input keeps focus and data in sync', async ({
  page,
}) => {
  await gotoApp(page, '/users/1')
  const stop = await recordFrames(page, '[data-testid="user-view"]')
  const input = page.getByLabel('Search user 1')
  await input.click()
  await input.pressSequentially('tanstack', { delay: 30 })

  await expect(input).toBeFocused()
  await expect(input).toHaveValue('tanstack')
  await expect(visible(page, 'user-view')).toHaveAttribute(
    'data-loaded',
    '1|tanstack',
  )
  await expect(visible(page, 'user-results')).toHaveText(
    'results for "tanstack"',
  )
  // Search changes re-render the same view; they never remount it.
  expect(await mounts(page, 'user:1')).toBe(1)
  expectNoStaleFrames(await stop())
})

test('revealing a cached view with new search shows only fresh data', async ({
  page,
}) => {
  await gotoApp(page, '/users/1?q=old')
  await expect(visible(page, 'user-view')).toHaveAttribute(
    'data-loaded',
    '1|old',
  )
  await nav(page, '/xyz')
  const stop = await recordFrames(page, '[data-testid="user-view"]')
  const logStart = (await getTelemetry(page)).effectLog.length
  await page.evaluate(() =>
    (window as any).__router.navigate({
      to: '/users/$userId',
      params: { userId: '1' },
      search: { q: 'new' },
    }),
  )
  await expect(visible(page, 'user-view')).toHaveAttribute(
    'data-loaded',
    '1|new',
  )
  const frames = await stop()
  expectNoStaleFrames(frames)
  expect(frames.flat().some((view) => view.q === 'old')).toBe(false)
  const effects = (await getTelemetry(page)).effectLog.slice(logStart)
  expect(effects).not.toContain('user:1:old')
})
