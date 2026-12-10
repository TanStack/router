import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  cachesByDefault,
  counts,
  gotoApp,
  mounts,
  nav,
  prerendersByDefault,
  printTimings,
  recordFrames,
  restoresOnPush,
  visible,
} from './helpers'

test.afterAll(() => printTimings('Expensive dashboard'))

// `/expensive` has no `activity` option, so it follows the variant's defaults.
const kept = cachesByDefault && restoresOnPush

test('revisits keep dashboard UI state only when the view is kept alive', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Dashboard', 'first visit')
  await expect(visible(page, 'report')).toHaveAttribute('data-version', '1')
  await expect(visible(page, 'metrics')).toHaveAttribute('data-count', '3000')

  await visible(page, 'dashboard').getByLabel('Filter products').fill('alpha')
  await visible(page, 'dashboard').getByLabel('Sort by').selectOption('qty')
  await visible(page, 'dashboard')
    .getByRole('button', { name: 'Zoom in' })
    .click()
  const totals = await visible(page, 'region-totals').textContent()

  await nav(page, '/xyz')
  const sample = await nav(page, 'Dashboard', 'revisit')
  expect(sample.readyMs).toBeDefined()

  const dashboard = visible(page, 'dashboard')
  await expect(dashboard.getByLabel('Filter products')).toHaveValue(
    kept ? 'alpha' : '',
  )
  await expect(dashboard.getByLabel('Sort by')).toHaveValue(
    kept ? 'qty' : 'price',
  )
  await expect(visible(page, 'chart-zoom')).toHaveText(kept ? '2x' : '1x')
  if (kept) {
    await expect(visible(page, 'region-totals')).toHaveText(totals!)
  }
  expect(await mounts(page, 'expensive')).toBe(kept ? 1 : 2)
})

test('a revisit never paints a report older than the one it left', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Dashboard')
  await expect(visible(page, 'report')).toHaveAttribute('data-version', '1')
  await visible(page, 'report')
    .getByRole('button', { name: 'Bump server version' })
    .click()
  await nav(page, '/xyz')
  await nav(page, 'Dashboard', 'revisit')
  await expect(visible(page, 'report')).toHaveAttribute('data-version', '2')
  await visible(page, 'report')
    .getByRole('button', { name: 'Bump server version' })
    .click()

  // Navigate away and back again, and record every frame from then on.
  await nav(page, '/xyz')
  const stop = await recordFrames(page, '[data-testid="report"]')
  await nav(page, 'Dashboard', 'revisit')
  await expect(visible(page, 'report')).toHaveAttribute('data-version', '3')
  for (const report of (await stop()).flat()) {
    expect(Number(report.version)).toBeGreaterThanOrEqual(2)
  }
})

test('hover prerendering fetches the Suspense query before the click', async ({
  page,
}) => {
  await gotoApp(page, '/xyz')
  const link = page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Dashboard', exact: true })
  await link.hover()
  if (prerendersByDefault) {
    await expect.poll(() => counts(page, 'fetch:report')).toBe(1)
    // The hidden view rendered the report (`getByTestId` matches hidden DOM).
    await expect(page.getByTestId('report')).toHaveCount(1)
  } else {
    await page.waitForTimeout(400)
    expect(await counts(page, 'fetch:report')).toBe(0)
  }

  const stop = await recordFrames(page, '[data-testid="report-loading"]')
  const sample = await nav(page, 'Dashboard', 'click after hover')
  await expect(visible(page, 'report')).toHaveAttribute('data-version', '1')
  const loadingFrames = (await stop()).filter((frame) => frame.length)
  expect(loadingFrames.length > 0).toBe(!prerendersByDefault)
  // The click reveals the prerender instead of mounting. Counting the mounts of
  // the whole test would also count renders React restarts while prerendering.
  expect(sample.mounts).toBe(prerendersByDefault ? 0 : 1)
})
