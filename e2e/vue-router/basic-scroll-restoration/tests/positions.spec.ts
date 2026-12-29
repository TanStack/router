import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

/** Loads the page on screen again and scrolls before its data is there. */
async function reload(page: Page, scrollMeanwhile: () => Promise<void>) {
  const reloaded = page.evaluate(() =>
    window.__TSR_ROUTER__!.invalidate({ sync: true }),
  )
  await scrollMeanwhile()
  await reloaded
  await settle(page)
}

/** Waits until the router has seen a scroll, and has moved what it moves. */
async function settle(page: Page) {
  await page.waitForTimeout(100)
}

function scrollWindow(page: Page, top: number) {
  return page.evaluate((y) => window.scrollTo(0, y), top)
}

function windowTop(page: Page) {
  return page.evaluate(() => window.scrollY)
}

test('a reload leaves the window where the user has scrolled to', async ({
  page,
}) => {
  await page.goto('/about')
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  await scrollWindow(page, 1000)
  await settle(page)

  await reload(page, () => scrollWindow(page, 2000))

  expect(await windowTop(page)).toBe(2000)
})

test('a reload leaves a box where the user has scrolled to', async ({
  page,
}) => {
  await page.goto('/by-element')
  const list = page.locator('#RegularList')
  await list.evaluate((element) => element.scrollTo(0, 300))
  await settle(page)

  await reload(page, () => list.evaluate((element) => element.scrollTo(0, 500)))

  expect(await list.evaluate((element) => element.scrollTop)).toBe(500)
})

test('a reload that shows pending UI returns to the position of the page', async ({
  page,
}) => {
  await page.goto('/pending')
  await expect(page.locator('#greeting')).toContainText('Hello from Pending!')
  await scrollWindow(page, 1000)
  await settle(page)

  const reloaded = page.evaluate(() =>
    window.__TSR_ROUTER__!.invalidate({ forcePending: true }),
  )
  await expect(page.getByText('Loading')).toBeVisible()
  await settle(page)
  expect(await windowTop(page)).toBe(0)
  await reloaded
  await settle(page)

  expect(await windowTop(page)).toBe(1000)
})

test('going back while pending UI is on screen returns to the position of the page', async ({
  page,
}) => {
  await page.goto('/about')
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  await scrollWindow(page, 1000)
  await settle(page)

  await page.getByRole('link', { name: 'Pending' }).click()
  await expect(page.getByText('Loading')).toBeVisible()
  await settle(page)
  expect(await windowTop(page)).toBe(0)
  await page.goBack()
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  await settle(page)

  expect(await windowTop(page)).toBe(1000)
})

test('a short page that navigates while it mounts does not lose the position of the page before', async ({
  page,
}) => {
  await page.goto('/about')
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  await scrollWindow(page, 1000)
  await settle(page)

  await page.getByRole('link', { name: 'Moved' }).click()
  await expect(page.locator('#RegularList')).toBeVisible()
  await settle(page)
  await page.goBack()
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  await settle(page)

  expect(await windowTop(page)).toBe(1000)
})

test('a second click on a hash link scrolls to its target again', async ({
  page,
}) => {
  await page.goto('/about')
  const link = page.getByRole('link', { name: 'About (Item 30)' })
  const item = page.locator('#about-item-30')

  await link.click()
  await expect(item).toBeInViewport()

  await scrollWindow(page, 0)
  await expect(item).not.toBeInViewport()

  await link.click()
  await expect(item).toBeInViewport()
})

test('a sidebar stays where the user scrolls it while the next page loads', async ({
  page,
}) => {
  await page.goto('/about')
  await expect(page.locator('#greeting')).toContainText('Hello from About!')
  const sidebar = page.locator('#sidebar')
  await sidebar.evaluate((element) => element.scrollTo(0, 300))
  await settle(page)

  await page.getByRole('link', { name: 'By-Element', exact: true }).click()
  await sidebar.evaluate((element) => element.scrollTo(0, 500))
  await expect(page.locator('#RegularList')).toBeVisible()
  await settle(page)

  expect(await sidebar.evaluate((element) => element.scrollTop)).toBe(500)
})
