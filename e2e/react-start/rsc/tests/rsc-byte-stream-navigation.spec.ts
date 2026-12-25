import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import { waitForHydration } from './hydration'

test('a client component reads a byte stream after client navigation', async ({
  page,
}) => {
  await page.goto('/')
  await waitForHydration(page)

  await page.getByRole('link', { name: 'RSC Byte Stream' }).click()
  await expect(page.getByTestId('rsc-byte-stream-title')).toBeVisible()

  await expect(page.getByTestId('rsc-byte-stream-size')).toHaveText(
    '20000 bytes',
  )
})
