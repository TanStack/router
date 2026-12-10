import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  activity,
  back,
  gotoApp,
  measure,
  mounts,
  nav,
  printTimings,
  restoresOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Restore mode'))

test('Back/Forward reveal kept-alive views; push follows the restore mode', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'User 1')
  await visible(page, 'user-counter').click()
  await nav(page, 'User 2')
  await visible(page, 'user-counter').click()
  await visible(page, 'user-counter').click()

  await back(page, 'Back to user 1')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '1')
  await expect(visible(page, 'user-counter')).toHaveText(
    activity ? 'count: 1' : 'count: 0',
  )

  await measure(page, 'Forward to user 2', () => page.goForward())
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '2')
  await expect(visible(page, 'user-counter')).toHaveText(
    activity ? 'count: 2' : 'count: 0',
  )
  expect(await mounts(page, 'user:2')).toBe(activity ? 1 : 2)

  // A push navigation to a kept view only reveals it with `restore: 'always'`.
  await nav(page, 'User 1', 'push to user 1')
  await expect(visible(page, 'user-counter')).toHaveText(
    activity && restoresOnPush ? 'count: 1' : 'count: 0',
  )
  // Mounts: first visit, then Back (unless revealed), then push (unless revealed).
  expect(await mounts(page, 'user:1')).toBe(
    activity ? (restoresOnPush ? 1 : 2) : 3,
  )
})

test('replace navigations follow the restore mode like a push', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'User 1')
  await visible(page, 'user-counter').click()
  await nav(page, 'User 2')

  await measure(page, 'replace to user 1', () =>
    page.evaluate(() =>
      (window as any).__router.navigate({
        to: '/users/$userId',
        params: { userId: '1' },
        replace: true,
      }),
    ),
  )
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '1')
  await expect(visible(page, 'user-counter')).toHaveText(
    activity && restoresOnPush ? 'count: 1' : 'count: 0',
  )
  expect(await mounts(page, 'user:1')).toBe(
    activity && restoresOnPush ? 1 : 2,
  )
})
