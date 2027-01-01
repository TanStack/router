import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

test('Navigating to deferred route', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('home-hydrated')).toBeAttached()

  await page.getByRole('link', { name: 'Deferred' }).click()

  await expect(page.getByTestId('regular-person')).toContainText('John Doe')
  await expect(page.getByTestId('deferred-person')).toContainText(
    'Tanner Linsley',
  )
  await expect(page.getByTestId('deferred-stuff')).toContainText(
    'Hello deferred!',
  )
})

test('Directly visiting the deferred route', async ({ page }) => {
  await page.goto('/deferred')

  await expect(page.getByTestId('regular-person')).toContainText('John Doe')
  await expect(page.getByTestId('deferred-person')).toContainText(
    'Tanner Linsley',
  )
  await expect(page.getByTestId('deferred-stuff')).toContainText(
    'Hello deferred!',
  )
})

test('Counter increments on click', async ({ page }) => {
  await page.goto('/deferred')

  await expect(page.getByTestId('deferred-hydrated')).toBeAttached()

  // Wait for content to load
  await expect(page.getByTestId('regular-person')).toContainText('John Doe')

  // Check initial count
  await expect(page.getByTestId('count')).toContainText('Count: 0')

  // Click increment button
  await page.getByTestId('increment').click()

  // Check updated count
  await expect(page.getByTestId('count')).toContainText('Count: 1')

  // Click again
  await page.getByTestId('increment').click()
  await expect(page.getByTestId('count')).toContainText('Count: 2')
})
