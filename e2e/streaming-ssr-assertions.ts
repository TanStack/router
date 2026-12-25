import { expect } from '@playwright/test'
import { test } from './e2e-utils/src/fixture'
import type { Page } from '@playwright/test'

// Router transport markers, mirrored from router-core's hydration scripts.
// Keep every spec's protocol knowledge in this one place.
export const ROUTER_BOOTSTRAP_MARKER = '$_TSR.router='
export const STREAM_BOUNDARY_MARKER = '$tsr-stream-boundary'
export const STREAM_PART_SELECTOR = '[data-tsr-stream-part]'
const LATE_RECORD_CLOSE = 'document.currentScript.remove()</script>'

const immediateDataMarker = 'data-testid="immediate-data"'
const renderedDeferredMarker = 'data-testid="deferred-data"'

const browserUserAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36'

export async function expectDeferredRouteResponseOrder(
  baseURL: string | undefined,
) {
  if (!baseURL) {
    throw new Error('Playwright baseURL is required')
  }

  const response = await fetch(new URL('/deferred', baseURL), {
    headers: {
      accept: 'text/html',
      'accept-encoding': 'identity',
      'user-agent': browserUserAgent,
    },
  })

  expect(response.status).toBe(200)
  expect(response.body).not.toBeNull()

  const html = await response.text()

  const responsePreview =
    html.length > 2000
      ? `${html.slice(0, 1000)}\n...\n${html.slice(-1000)}`
      : html

  const immediateDataIndex = html.indexOf(immediateDataMarker)
  const renderedDeferredIndex = html.indexOf(renderedDeferredMarker)
  expect(immediateDataIndex, responsePreview).toBeGreaterThanOrEqual(0)
  expect(renderedDeferredIndex, responsePreview).toBeGreaterThan(
    immediateDataIndex,
  )

  expectCompleteRouterStreamBeforeDocumentCloses(
    html,
    '"Deferred data loaded!"',
  )
}

export async function expectQueryHeavyRouteStreamOrder(
  baseURL: string | undefined,
) {
  if (!baseURL) {
    throw new Error('Playwright baseURL is required')
  }

  const response = await fetch(new URL('/query-heavy', baseURL), {
    headers: {
      accept: 'text/html',
      'accept-encoding': 'identity',
      'user-agent': browserUserAgent,
    },
  })

  expect(response.status).toBe(200)
  const html = await response.text()

  expect(html).toContain('data-testid="fast-async-query-1"')
  expect(html).toContain('data-testid="slow-async-query-3"')
  expectCompleteRouterStreamBeforeDocumentCloses(html, '"slow-async-3"')
}

/** Asserts a route response carries the bootstrap and the boundary. */
export function expectRouterHydrationMarkers(html: string) {
  expect(html).toContain(ROUTER_BOOTSTRAP_MARKER)
  expect(html).toContain(STREAM_BOUNDARY_MARKER)
}

function expectCompleteRouterStreamBeforeDocumentCloses(
  html: string,
  lastPayload: string,
) {
  const boundaryIndex = html.indexOf(STREAM_BOUNDARY_MARKER)
  const recordCloseIndex = html.lastIndexOf(LATE_RECORD_CLOSE)
  const recordOpenIndex = html.lastIndexOf('<script', recordCloseIndex)
  const bodyCloseIndex = html.indexOf('</body>', recordCloseIndex)
  const htmlCloseIndex = html.indexOf('</html>', bodyCloseIndex)

  expect(boundaryIndex).toBeGreaterThan(-1)
  expect(recordOpenIndex).toBeGreaterThan(boundaryIndex)
  expect(html.slice(recordOpenIndex, recordCloseIndex)).toContain(lastPayload)
  expect(bodyCloseIndex).toBeGreaterThan(recordCloseIndex)
  expect(htmlCloseIndex).toBeGreaterThan(bodyCloseIndex)
}

async function verifyHydration(
  page: Page,
  { timeout = 10_000 }: { timeout?: number } = {},
) {
  const button = page.getByTestId('hydration-check-btn')
  const status = page.getByTestId('hydration-status')

  await expect(button).toBeVisible()
  await expect(async () => {
    await button.click()
    await expect(status).toHaveText('hydrated', { timeout: 100 })
  }).toPass({ timeout })

  await expect(page.locator(STREAM_PART_SELECTOR)).toHaveCount(0)
  await expect(
    page.locator('script').filter({ hasText: STREAM_BOUNDARY_MARKER }),
  ).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => '$_TSR' in window)).toBe(false)
}

export { test }

export const testWithHydration = test.extend({
  page: async ({ page }, use) => {
    await use(page)
    await verifyHydration(page)
  },
})

export { expect }
