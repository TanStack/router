import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

test('visible preloads split code but waits for data after intersection', async ({
  page,
}) => {
  test.skip(process.env.MODE === 'dev', 'Requires production split chunks')
  await page.goto('/components')
  const release = page.getByTestId('release-reviews')
  await expect(release).toBeAttached()
  const marker = page.locator('[data-reviews]')
  const reviews = page.getByTestId('reviews-button')
  await expect(marker).toHaveAttribute('data-reviews', 'waiting')
  await Promise.all([
    page.waitForResponse(
      async (response) =>
        response.request().resourceType() === 'script' &&
        (await response.text()).includes('prefetched reviews widget'),
    ),
    marker.dispatchEvent('pointerover'),
  ])
  await expect(marker).toHaveAttribute('data-reviews', 'preloaded')
  await expect(reviews).not.toBeInViewport()
  await expect(reviews).toHaveAttribute('data-hydrated', 'false')
  await reviews.scrollIntoViewIfNeeded()
  await expect(marker).toHaveAttribute('data-reviews', 'hydrate')
  await expect(reviews).toHaveAttribute('data-hydrated', 'false')
  await release.click()
  await expect(reviews).toHaveAttribute('data-hydrated', 'true')
  await reviews.click()
  await expect(page.getByTestId('reviews-count')).toHaveText('1')
})
