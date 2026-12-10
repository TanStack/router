import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  activity,
  cachesByDefault,
  gotoApp,
  measure,
  mounts,
  nav,
  printTimings,
  restoresOnPush,
  variant,
  visible,
} from './helpers'
import type { Page } from '@playwright/test'

test.afterAll(() => printTimings('Eviction'))
test.skip(!activity || !restoresOnPush, 'needs push-reveal of cached views')

const goUser = (page: Page, userId: number) =>
  measure(page, `/users/${userId}`, () =>
    page.evaluate(
      (id) =>
        (window as any).__router.navigate({
          to: '/users/$userId',
          params: { userId: String(id) },
        }),
      userId,
    ),
  )

// `default`/`opt-in` keep 5 hidden visited views; `custom-evict` keeps 2.
const capacity = variant === 'custom-evict' ? 2 : 5

test('least recently used views are evicted beyond the visited cap', async ({
  page,
}) => {
  await gotoApp(page)
  for (let id = 1; id <= capacity + 2; id++) {
    await goUser(page, id)
    await expect(visible(page, 'user-view')).toHaveAttribute(
      'data-param',
      String(id),
    )
  }
  // Hidden: 1 … capacity + 1, so user 1 was evicted.
  await expect(page.getByTestId('user-view')).toHaveCount(capacity + 1)

  await goUser(page, 3)
  expect(await mounts(page, 'user:3')).toBe(1)
  await goUser(page, 1)
  expect(await mounts(page, 'user:1')).toBe(2)
  await expect(visible(page, 'user-view')).toHaveAttribute('data-loaded', '1|')
})

test('custom retention never keeps the heavy route', async ({ page }) => {
  const kept = cachesByDefault && variant !== 'custom-evict'
  await gotoApp(page)
  await nav(page, 'Heavy 500')
  await expect(visible(page, 'heavy-grid')).toHaveAttribute('data-nodes', '500')
  await nav(page, '/xyz')
  await expect(page.getByTestId('heavy')).toHaveCount(kept ? 1 : 0)
  await nav(page, 'Heavy 500')
  expect(await mounts(page, 'heavy')).toBe(kept ? 1 : 2)
})
