import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import { gotoApp, nav, printTimings, visible } from './helpers'

test.afterAll(() => printTimings('Scroll'))

test('hash links scroll to the visible target, not a hidden one', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Docs A')
  await page.getByRole('link', { name: 'Docs b details' }).click()
  await expect(visible(page, 'docs')).toContainText('Docs b')
  await expect(
    page.getByRole('heading', { name: 'Details b' }),
  ).toBeInViewport()
})

test('window scroll position is restored on Back', async ({ page }) => {
  await gotoApp(page, '/preload')
  await page.evaluate(() => window.scrollTo(0, 600))
  await page.waitForTimeout(150)
  await nav(page, '/xyz')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(
    page.getByRole('heading', { name: /prerender matrix/i }),
  ).toBeAttached()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
})

test('Back to a hash URL restores the window instead of jumping to the hash', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Docs A')
  await page.getByRole('link', { name: 'Docs b details' }).click()
  await expect(
    page.getByRole('heading', { name: 'Details b' }),
  ).toBeInViewport()
  await page.evaluate(() => window.scrollTo(0, 100))
  await page.waitForTimeout(150)
  await nav(page, '/xyz')
  await page.goBack()
  await expect(visible(page, 'docs')).toContainText('Docs b')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(100)
  await page.waitForTimeout(150)
  expect(await page.evaluate(() => window.scrollY)).toBe(100)
})

test('a push to a kept view starts at the top; Back restores its entry', async ({
  page,
}) => {
  await gotoApp(page, '/preload')
  await page.evaluate(() => window.scrollTo(0, 600))
  await page.waitForTimeout(150)
  await nav(page, '/xyz')
  await nav(page, 'Preload matrix')
  await expect(
    page.getByRole('heading', { name: /prerender matrix/i }),
  ).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await page.goBack()
  await expect(
    page.getByRole('heading', { name: /prerender matrix/i }),
  ).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
})
