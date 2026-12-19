import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    idleCallbacks: Map<
      number,
      { callback: IdleRequestCallback; timeout?: number }
    >
  }
}

function productMarks(page: Page) {
  return page.evaluate(() => window.productMarks.toSorted())
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let id = 0
    window.idleCallbacks = new Map()
    window.requestIdleCallback = (callback, options) => {
      window.idleCallbacks.set(++id, { callback, timeout: options?.timeout })
      return id
    }
    window.cancelIdleCallback = (handle) => {
      window.idleCallbacks.delete(handle)
    }
  })
})

async function openLinks(page: Page, search = '') {
  await page.goto(`/${search}`)
  await expect
    .poll(() => page.evaluate(() => window.idleCallbacks.size))
    .toBe(search ? 1 : 2)
  expect(await productMarks(page)).toEqual([])
}

function runIdle(page: Page, timeout?: number) {
  return page.evaluate((timeout) => {
    for (const [handle, request] of Array.from(window.idleCallbacks)) {
      if (request.timeout === timeout) {
        window.idleCallbacks.delete(handle)
        request.callback({ didTimeout: false, timeRemaining: () => 50 })
      }
    }
  }, timeout)
}

async function hoverAndNavigate(page: Page) {
  const link = page.getByRole('link', { name: 'View product' })
  const url = page.url()
  await link.hover()
  await expect
    .poll(async () =>
      (await productMarks(page)).filter(
        (name) => !name.startsWith('product:featured-'),
      ),
    )
    .toEqual([
      'product:beforeLoad',
      'product:loader-call',
      'product:loader-import',
      'product:trigger:hover',
      'product:ui-import',
    ])
  await expect(page).toHaveURL(url)
  await link.click()
  await expect(page).toHaveURL('/product')
  await expect(page.getByRole('heading')).toHaveText('Preloaded product')
  const marks = await productMarks(page)
  expect(marks.filter((mark) => mark === 'product:loader-call')).toHaveLength(1)
}

test('idle imports the loader and UI without running guards or loading data', async ({
  page,
}) => {
  await openLinks(page)
  await runIdle(page)
  await expect
    .poll(() => productMarks(page))
    .toEqual(['product:loader-import', 'product:ui-import'])
  await hoverAndNavigate(page)
})

test('hover preloads both modules and data without waiting for idle', async ({
  page,
}) => {
  await openLinks(page)
  await hoverAndNavigate(page)
})

test('tabbing through a product list preloads only the item where focus rests', async ({
  page,
}) => {
  const now = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time: now })
  await page.goto('/?catalog')
  const products = page.getByRole('link')
  await expect(products).toHaveCount(10)
  await page.clock.pauseAt(new Date(now.getTime() + 60_000))
  await page.keyboard.press('Tab')
  await expect(products.nth(0)).toBeFocused()
  await page.clock.runFor(25)
  await page.keyboard.press('Tab')
  await expect(products.nth(1)).toBeFocused()
  await page.clock.runFor(49)
  expect(await productMarks(page)).toEqual([])
  await page.clock.runFor(1)
  await expect.poll(() => productMarks(page)).toContain('product:intent:2')
  await page.clock.resume()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/product?item=2')
  await expect(page.getByRole('heading')).toHaveText('Preloaded product')
  const marks = await productMarks(page)
  expect(marks.filter((mark) => mark === 'product:loader-call')).toHaveLength(1)
})

test('an omitted preload uses the router plan, while a local plan replaces both targets', async ({
  page,
}) => {
  await openLinks(page, '?defaults')
  await runIdle(page)
  const featured = page.getByRole('link', { name: 'Featured' })
  await featured.hover()
  await expect
    .poll(() => productMarks(page))
    .toEqual(['product:loader-import', 'product:ui-import'])
  await featured.focus()
  await expect
    .poll(() => productMarks(page))
    .toEqual([
      'product:featured-import',
      'product:featured-loader',
      'product:loader-import',
      'product:ui-import',
    ])
  await hoverAndNavigate(page)
})

test('false disables the router plan without blocking navigation', async ({
  page,
}) => {
  await openLinks(page, '?defaults=disabled')
  await runIdle(page)
  const featured = page.getByRole('link', { name: 'Featured' })
  await featured.hover()
  await featured.focus()
  await expect
    .poll(() => productMarks(page))
    .toEqual(['product:loader-import', 'product:ui-import'])
  await featured.click()
  await expect(page).toHaveURL('/featured')
  await expect(page.getByRole('heading')).toHaveText('Featured product')
  expect(await productMarks(page)).toContain('product:featured-loader')
})

test('a custom link keeps its idle wait until its options and destination change', async ({
  page,
}) => {
  await openLinks(page)
  const timedWaits = () =>
    page.evaluate(() =>
      Array.from(window.idleCallbacks, ([id, { timeout }]) => ({
        id,
        timeout,
      })).filter(({ timeout }) => timeout !== undefined),
    )
  const initial = await timedWaits()
  expect(initial).toEqual([{ id: expect.any(Number), timeout: 1000 }])

  await page.getByRole('button', { name: 'Refresh' }).click()
  const link = page.getByRole('link', { name: 'Recommendation 1' })
  await expect(link).toHaveAttribute('href', '/product')
  expect(await timedWaits()).toEqual(initial)

  await page.getByRole('button', { name: 'Show featured' }).click()
  await expect(link).toHaveAttribute('href', '/featured')
  await expect
    .poll(timedWaits)
    .toEqual([{ id: expect.any(Number), timeout: 2000 }])
  await runIdle(page, 2000)
  await expect
    .poll(() => productMarks(page))
    .toEqual(['product:featured-import', 'product:featured-loader'])
})
