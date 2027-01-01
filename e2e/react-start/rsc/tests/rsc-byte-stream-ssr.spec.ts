import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

test('a client component reads a byte stream after a page load', async ({
  page,
}) => {
  await page.goto('/rsc-byte-stream')

  await expect(page.getByTestId('rsc-byte-stream-size')).toHaveText(
    '20000 bytes',
  )
})
