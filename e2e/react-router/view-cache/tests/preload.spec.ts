import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  viewCache,
  cachesByDefault,
  prerendersByDefault,
  counts,
  gotoApp,
  measure,
  mounts,
  printTimings,
  visible,
} from './helpers'
import type { Page } from '@playwright/test'

test.afterAll(() => printTimings('Preload / prerender matrix'))

const loads = (page: Page, id: string) => counts(page, `loader:target:${id}`)
const targetMounts = (page: Page, id: string) => mounts(page, `target:${id}`)
const link = (page: Page, id: string) =>
  page.getByRole('link', { name: `Target ${id}`, exact: true })

/** Mounted hidden before navigation iff prerendered; revealed on click. */
async function expectPrerendered(page: Page, id: string, prerendered: boolean) {
  await expect.poll(() => targetMounts(page, id)).toBe(prerendered ? 1 : 0)
  await expect(visible(page, `target-${id}`)).toHaveCount(0)
}

async function clickAndVerify(page: Page, id: string) {
  // The custom-evict variant keeps 1 preloaded match, so a later preload may
  // have reloaded an evicted one before the click.
  const loaded = await loads(page, id)
  await measure(page, `click target ${id}`, () => link(page, id).click())
  await expect(visible(page, `target-${id}`)).toBeVisible()
  // The click reveals the preloaded view: no remount and no second load.
  expect(await targetMounts(page, id)).toBe(1)
  expect(await loads(page, id)).toBe(loaded)
}

test.beforeEach(async ({ page }) => {
  await gotoApp(page, '/preload')
})

test('prerender: "render" loads and prerenders on render', async ({ page }) => {
  await expect.poll(() => loads(page, 'prerender-render')).toBe(1)
  await expectPrerendered(page, 'prerender-render', cachesByDefault)
  await clickAndVerify(page, 'prerender-render')
})

test('prerender: "intent" loads and prerenders on hover', async ({ page }) => {
  expect(await loads(page, 'prerender-intent')).toBe(0)
  await link(page, 'prerender-intent').hover()
  await expect.poll(() => loads(page, 'prerender-intent')).toBe(1)
  await expectPrerendered(page, 'prerender-intent', cachesByDefault)
  await clickAndVerify(page, 'prerender-intent')
})

test('preload="pointerdown" waits for the press', async ({ page }) => {
  await link(page, 'pointerdown').hover()
  await page.waitForTimeout(100)
  expect(await loads(page, 'pointerdown')).toBe(0)
  await page.mouse.down()
  await expect.poll(() => loads(page, 'pointerdown')).toBe(1)
  // The link's data trigger and the inherited prerender trigger coincide.
  await expectPrerendered(page, 'pointerdown', cachesByDefault)
  await measure(page, 'press target pointerdown', () => page.mouse.up())
  await expect(visible(page, 'target-pointerdown')).toBeVisible()
  expect(await loads(page, 'pointerdown')).toBe(1)
})

for (const id of ['default', 'intent', 'split-intent-pointerdown']) {
  // `default` inherits `defaultPreload`, which is the same split form in every
  // Activity variant and plain `'intent'` in `cold`. `'intent'` only replaces
  // the data trigger and inherits the prerender trigger.
  test(`${id}: data on hover, prerender on press`, async ({ page }) => {
    await link(page, id).hover()
    await expect.poll(() => loads(page, id)).toBe(1)
    await page.waitForTimeout(100)
    await expectPrerendered(page, id, false)
    await page.mouse.down()
    // An explicit prerender trigger works wherever the route may be cached.
    await expectPrerendered(page, id, cachesByDefault)
    await measure(page, `press target ${id}`, () => page.mouse.up())
    await expect(visible(page, `target-${id}`)).toBeVisible()
    expect(await targetMounts(page, id)).toBe(1)
    expect(await loads(page, id)).toBe(1)
  })
}

test('preload={false} never preloads', async ({ page }) => {
  await link(page, 'disabled').hover()
  await page.mouse.down()
  await page.waitForTimeout(100)
  expect(await loads(page, 'disabled')).toBe(0)
  expect(await targetMounts(page, 'disabled')).toBe(0)
  await measure(page, 'click target disabled', () => page.mouse.up())
  await expect(visible(page, 'target-disabled')).toBeVisible()
  expect(await loads(page, 'disabled')).toBe(1)
})

test('viewport triggers', async ({ page }) => {
  for (const id of [
    'viewport',
    'split-viewport-intent',
    'split-viewport-none',
  ]) {
    expect(await loads(page, id)).toBe(0)
  }
  await link(page, 'viewport').scrollIntoViewIfNeeded()
  for (const id of [
    'viewport',
    'split-viewport-intent',
    'split-viewport-none',
  ]) {
    await expect.poll(() => loads(page, id)).toBe(1)
  }
  // `'viewport'` only replaces the data trigger; prerendering stays on press.
  await expectPrerendered(page, 'viewport', false)
  await expectPrerendered(page, 'split-viewport-intent', false)
  await expectPrerendered(page, 'split-viewport-none', false)

  await link(page, 'split-viewport-intent').hover()
  await expectPrerendered(page, 'split-viewport-intent', cachesByDefault)
  await link(page, 'split-viewport-none').hover()
  await page.waitForTimeout(100)
  await expectPrerendered(page, 'split-viewport-none', false)
  await clickAndVerify(page, 'split-viewport-intent')
})

test('route-level `viewCache.prerender` overrides the default', async ({
  page,
}) => {
  await page
    .getByRole('button', { name: 'Preload route prerender: true' })
    .click()
  await expect.poll(() => counts(page, 'loader:heavy-prerender')).toBe(1)
  await expect
    .poll(() => mounts(page, 'heavy-prerender'))
    .toBe(viewCache ? 1 : 0)

  await page
    .getByRole('button', { name: 'Preload route prerender: false' })
    .click()
  await expect.poll(() => counts(page, 'loader:no-prerender')).toBe(1)
  await page.waitForTimeout(100)
  expect(await mounts(page, 'no-prerender')).toBe(0)

  // The route's `prerender: false` also wins over a link prerender trigger.
  // Drop the cached data first so the loader count proves the preload ran.
  await page.evaluate(() =>
    window.__router.clearCache({
      filter: (match) => match.routeId === '/no-prerender',
    }),
  )
  await page
    .getByRole('link', { name: 'Route prerender: false, link prerender' })
    .hover()
  await expect.poll(() => counts(page, 'loader:no-prerender')).toBe(2)
  await page.waitForTimeout(100)
  expect(await mounts(page, 'no-prerender')).toBe(0)

  await page.getByRole('link', { name: 'Route viewCache: false' }).hover()
  await page.waitForTimeout(100)
  expect(await mounts(page, 'checkout')).toBe(0)

  await measure(page, 'reveal prerendered heavy route', () =>
    page.getByRole('link', { name: 'Route prerender: true' }).click(),
  )
  await expect(visible(page, 'heavy-prerender-grid')).toBeVisible()
  expect(await mounts(page, 'heavy-prerender')).toBe(1)
})

test('router.preloadRoute() prerenders per viewCachePrerender()', async ({
  page,
}) => {
  await page
    .getByRole('button', { name: 'router.preloadRoute()', exact: true })
    .click()
  await expect.poll(() => loads(page, 'call-default')).toBe(1)
  await expectPrerendered(page, 'call-default', prerendersByDefault)
})

test('router.preloadRoute({ prerender: true })', async ({ page }) => {
  await page
    .getByRole('button', {
      name: 'router.preloadRoute({ prerender: true })',
    })
    .click()
  await expect.poll(() => loads(page, 'programmatic')).toBe(1)
  await expectPrerendered(page, 'programmatic', cachesByDefault)
  await measure(page, 'navigate to programmatic target', () =>
    page.evaluate(() =>
      (window as any).__router.navigate({
        to: '/targets/$id',
        params: { id: 'programmatic' },
      }),
    ),
  )
  await expect(visible(page, 'target-programmatic')).toBeVisible()
  expect(await targetMounts(page, 'programmatic')).toBe(1)
})
