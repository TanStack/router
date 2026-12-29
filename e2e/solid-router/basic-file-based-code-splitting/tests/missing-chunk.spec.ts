import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

test.use({
  whitelistErrors: [
    'Failed to load resource: the server responded with a status of 404',
  ],
})

test('a missing chunk reloads the page', async ({ page }) => {
  await page.goto('/')

  // As after a new deployment, the chunk is gone until the page loads again.
  let reloads = 0
  page.on('request', (request) => {
    if (request.isNavigationRequest()) {
      reloads++
    }
  })
  await page.route('**/assets/without-loader-*.js', (route) =>
    reloads ? route.continue() : route.fulfill({ status: 404 }),
  )

  await page.getByRole('link', { name: 'without-loader' }).click()
  await expect(page.getByText('Hello /without-loader!')).toBeVisible()
  expect(reloads).toBe(1)
})
