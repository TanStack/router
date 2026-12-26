import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

declare global {
  interface Window {
    __blankFrames: Array<string>
  }
}

test.use({
  whitelistErrors: [
    'Failed to load resource: the server responded with a status of 404',
  ],
})

test.describe('prerendered 404 hydration', () => {
  for (const path of ['/404', '/foo']) {
    test(`hydrates cleanly at ${path}`, async ({ page }) => {
      const errors: Array<string> = []
      page.on('console', (message) => {
        if (
          message.type() === 'error' &&
          !message.text().includes('the server responded with a status of 404')
        ) {
          errors.push(message.text())
        }
      })
      page.on('pageerror', (error) => {
        errors.push(error.message)
      })
      await page.addInitScript(() => {
        const blanks: Array<string> = []
        Object.assign(window, { __blankFrames: blanks })
        new MutationObserver(() => {
          if (document.body && !document.body.innerText.trim()) {
            blanks.push(document.body.innerHTML)
          }
        }).observe(document, {
          childList: true,
          subtree: true,
          attributes: true,
          characterData: true,
        })
      })

      const response = await page.goto(path)
      expect(response?.status()).toBe(404)
      await expect(page.getByTestId('hydrated')).toBeAttached()
      await expect(
        page.getByRole('heading', { name: 'Page not found' }),
      ).toBeVisible()
      await expect(page.getByTestId('splat')).toHaveText(path.slice(1))
      await expect(page.getByTestId('is-404')).toHaveText(
        String(path === '/404'),
      )
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(page.evaluate(() => window.__blankFrames)).resolves.toEqual(
        [],
      )
      expect(errors).toEqual([])
    })
  }
})
