import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

test('a page of useOutlet keeps its state while another one is shown', async ({
  page,
}) => {
  await page.goto('/tabs/first')
  const first = page.getByTestId('first-tab')
  const second = page.getByTestId('second-tab')
  await expect(first.getByTestId('hydrated')).toBeAttached()
  await first.getByText('The first tab was clicked 0 times').click()

  await page.getByRole('link', { name: 'Second tab' }).click()
  await expect(second).toBeVisible()
  await expect(first).toBeHidden()

  await page.getByRole('link', { name: 'First tab' }).click()
  await expect(first).toBeVisible()
  await expect(second).toBeHidden()
  await expect(
    first.getByText('The first tab was clicked 1 times'),
  ).toBeVisible()
})
