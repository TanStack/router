import { expect, test } from '@playwright/test'

const purple = 'rgb(102, 51, 153)'

test.describe('server HTML', () => {
  test.use({ javaScriptEnabled: false })

  test('styles the counter without client scripts', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('head style[data-styled]')).toHaveCount(1)
    await expect(page.getByRole('button')).toHaveCSS('background-color', purple)
  })
})

test('keeps the counter styled after hydration', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })

  await page.goto('/')
  const counter = page.getByRole('button')
  await expect(counter).toBeEnabled()
  await counter.click()
  await expect(counter).toHaveText('Count: 1')
  await expect(counter).toHaveCSS('background-color', purple)
  expect(errors).toEqual([])
})
