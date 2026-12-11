import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  viewCache,
  gotoApp,
  mounts,
  nav,
  printTimings,
  reusesOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Per-route overrides'))

test('`viewCache: false` routes always start fresh and leave no hidden DOM', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Checkout (viewCache: false)')
  await page.getByLabel('Card number').fill('4242')
  await visible(page, 'checkout-counter').click()
  await nav(page, '/xyz')
  await expect(page.getByTestId('checkout')).toHaveCount(0)
  await expect(page.getByLabel('Card number')).toHaveCount(0)

  await nav(page, 'Checkout (viewCache: false)', 'return to checkout')
  await expect(page.getByLabel('Card number')).toHaveValue('')
  await expect(visible(page, 'checkout-counter')).toHaveText('count: 0')
  expect(await mounts(page, 'checkout')).toBe(2)

  await page.goBack()
  await page.goForward()
  await expect(page.getByLabel('Card number')).toHaveValue('')
  expect(await mounts(page, 'checkout')).toBe(3)
})

test('a dynamic `viewCache` predicate decides per match', async ({ page }) => {
  await gotoApp(page)
  await nav(page, 'Editor 1')
  await page.getByLabel('Editor 1').fill('kept text')
  await nav(page, 'Editor 2 (ephemeral)')
  await page.getByLabel('Editor 2').fill('ephemeral text')
  await nav(page, '/xyz')
  // The ephemeral document is dropped as soon as it is hidden.
  await expect(page.getByLabel('Editor 2')).toHaveCount(0)

  // The predicate opts in explicitly, so this also applies to `opt-in`.
  const kept = viewCache && reusesOnPush
  await nav(page, 'Editor 1', 'return to editor 1')
  await expect(
    page.getByLabel('Editor 1').filter({ visible: true }),
  ).toHaveValue(kept ? 'kept text' : '')
  expect(await mounts(page, 'editor:1')).toBe(kept ? 1 : 2)

  await nav(page, 'Editor 2 (ephemeral)', 'return to editor 2')
  await expect(page.getByLabel('Editor 2')).toHaveValue('')
  expect(await mounts(page, 'editor:2')).toBe(2)
})
