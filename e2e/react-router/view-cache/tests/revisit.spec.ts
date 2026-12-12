import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  viewCache,
  back,
  gotoApp,
  measure,
  mounts,
  nav,
  printTimings,
  reusesOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Revisit'))

test('Back/Forward reveal kept-alive views; push follows the outlet revisit', async ({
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
    viewCache ? 'count: 1' : 'count: 0',
  )

  await measure(page, 'Forward to user 2', () => page.goForward())
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '2')
  await expect(visible(page, 'user-counter')).toHaveText(
    viewCache ? 'count: 2' : 'count: 0',
  )
  expect(await mounts(page, 'user:2')).toBe(viewCache ? 1 : 2)

  // A push navigation to a kept view only reveals it with `revisit: 'reuse'`.
  await nav(page, 'User 1', 'push to user 1')
  await expect(visible(page, 'user-counter')).toHaveText(
    viewCache && reusesOnPush ? 'count: 1' : 'count: 0',
  )
  // Mounts: first visit, then Back (unless revealed), then push (unless revealed).
  expect(await mounts(page, 'user:1')).toBe(
    viewCache ? (reusesOnPush ? 1 : 2) : 3,
  )
})

test('replace navigations follow the outlet revisit like a push', async ({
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
    viewCache && reusesOnPush ? 'count: 1' : 'count: 0',
  )
  expect(await mounts(page, 'user:1')).toBe(viewCache && reusesOnPush ? 1 : 2)
})

test('a fresh link mounts a new view and Back restores the older one', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'User 1')
  await visible(page, 'user-counter').click()
  await page.getByRole('textbox', { name: 'Filter user 1' }).fill('ada')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-filter', 'ada')
  await nav(page, 'User 2')

  await nav(page, 'User 1 (fresh)')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-param', '1')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-loaded', '1|')
  await expect(visible(page, 'user-counter')).toHaveText('count: 0')
  await expect(
    page.getByRole('textbox', { name: 'Filter user 1' }),
  ).toHaveValue('')
  expect(await mounts(page, 'user:1')).toBe(2)

  await back(page, 'Back to user 2')
  await back(page, 'Back to the first user 1')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-filter', 'ada')
  await expect(visible(page, 'user-counter')).toHaveText(
    viewCache ? 'count: 1' : 'count: 0',
  )
  expect(await mounts(page, 'user:1')).toBe(viewCache ? 2 : 3)
})

test('a reuse link reveals the most recently hidden view', async ({ page }) => {
  await gotoApp(page)
  await nav(page, 'User 1')
  await visible(page, 'user-counter').click()
  await nav(page, 'User 2')
  await nav(page, 'User 1 (fresh)')
  await visible(page, 'user-counter').click()
  await visible(page, 'user-counter').click()
  await nav(page, 'User 2')

  await nav(page, 'User 1 (reuse)')
  await expect(visible(page, 'user-view')).toHaveAttribute('data-loaded', '1|')
  await expect(visible(page, 'user-counter')).toHaveText(
    viewCache ? 'count: 2' : 'count: 0',
  )
  expect(await mounts(page, 'user:1')).toBe(viewCache ? 2 : 3)
})
