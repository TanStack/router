import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  cachesByDefault,
  counts,
  gotoApp,
  isSameNode,
  mounts,
  nav,
  pinNode,
  printTimings,
  restoresOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Layout reuse'))

test('nested layout state survives /foo/bar → /xyz → /foo/asdf', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, '/foo/bar', 'first visit')
  await expect(visible(page, 'foo-bar')).toBeVisible()
  await expect.poll(() => counts(page, 'foo-iframe-load')).toBe(1)

  await page.getByLabel('Layout input').fill('draft')
  await visible(page, 'foo-counter').click()
  await visible(page, 'foo-counter').click()
  await visible(page, 'foo-scroll').evaluate((el) => (el.scrollTop = 300))
  await pinNode(page, 'foo', '[data-testid="foo-layout"]')

  await nav(page, '/xyz', 'leave layout')
  await expect(visible(page, 'xyz')).toBeVisible()
  // Kept-alive views stay in the DOM but are never visible or focusable.
  await expect(visible(page, 'foo-layout')).toHaveCount(0)
  await expect(page.getByTestId('foo-layout')).toHaveCount(
    cachesByDefault ? 1 : 0,
  )

  await nav(page, '/foo/asdf', 'return to layout')
  await expect(visible(page, 'foo-asdf')).toBeVisible()
  await expect(visible(page, 'foo-bar')).toHaveCount(0)

  const kept = cachesByDefault && restoresOnPush
  expect(await isSameNode(page, 'foo', '[data-testid="foo-layout"]')).toBe(kept)
  expect(await mounts(page, 'foo-layout')).toBe(kept ? 1 : 2)
  await expect(
    visible(page, 'foo-layout').getByLabel('Layout input'),
  ).toHaveValue(kept ? 'draft' : '')
  await expect(visible(page, 'foo-counter')).toHaveText(
    kept ? 'count: 2' : 'count: 0',
  )
  expect(await visible(page, 'foo-scroll').evaluate((el) => el.scrollTop)).toBe(
    kept ? 300 : 0,
  )
  // A hidden iframe is never unloaded, so it does not load again on reveal.
  await expect.poll(() => counts(page, 'foo-iframe-load')).toBe(kept ? 1 : 2)
})

test('Back restores the kept-alive layout in every caching variant', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, '/foo/bar')
  await visible(page, 'foo-counter').click()
  await nav(page, '/xyz')
  await page.goBack()
  await expect(visible(page, 'foo-bar')).toBeVisible()
  await expect(visible(page, 'foo-counter')).toHaveText(
    cachesByDefault ? 'count: 1' : 'count: 0',
  )
  expect(await mounts(page, 'foo-bar')).toBe(cachesByDefault ? 1 : 2)
})
