import { expect } from '@playwright/test'
import { DEV_STYLES_ATTR } from '@tanstack/router-core'
import { test } from '@tanstack/router-e2e-utils'
import { ssrStylesMode } from '../env'

// Whitelist errors that can occur in CI:
// - net::ERR_NAME_NOT_RESOLVED: transient network issues
// - 504 (Outdated Optimize Dep): Vite dependency optimization reload
const whitelistErrors = [
  'Failed to load resource: net::ERR_NAME_NOT_RESOLVED',
  'Failed to load resource: the server responded with a status of 504',
]

test.describe(`?url CSS and SCSS stylesheets (mode=${ssrStylesMode})`, () => {
  test.describe('SSR initial load without JavaScript', () => {
    test.use({ javaScriptEnabled: false, whitelistErrors })

    test('SSR <link rel="stylesheet"> URLs return 200 text/css and apply styles', async ({
      page,
    }) => {
      await page.goto('/css-url')

      const hrefs = await page
        .locator(`link[rel="stylesheet"]:not([${DEV_STYLES_ATTR}])`)
        .evaluateAll((links) =>
          links
            .map((link) => link.getAttribute('href'))
            .filter((href): href is string => Boolean(href)),
        )

      expect(hrefs).toHaveLength(2)

      const failedStylesheets: Array<{
        href: string
        status: number
        contentType: string
      }> = []

      for (const href of hrefs) {
        const response = await page.request.get(
          new URL(href, page.url()).href,
          {
            headers: { Accept: 'text/css,*/*;q=0.1' },
          },
        )
        const contentType = response.headers()['content-type'] ?? ''
        if (response.status() !== 200 || !contentType.includes('text/css')) {
          failedStylesheets.push({
            href,
            status: response.status(),
            contentType,
          })
        }
      }

      expect(failedStylesheets).toEqual([])

      await expect(page.getByTestId('css-url-box')).toHaveCSS(
        'background-color',
        'rgb(22, 163, 74)',
      )
      await expect(page.getByTestId('scss-url-box')).toHaveCSS(
        'background-color',
        'rgb(147, 51, 234)',
      )
    })
  })

  test.describe('with JavaScript enabled', () => {
    test.use({ whitelistErrors })

    test('initial SSR load with hydration serves ?url stylesheets without 404s', async ({
      page,
    }) => {
      const stylesheetResponses: Array<{
        url: string
        status: number
        contentType: string
      }> = []

      page.on('response', (response) => {
        if (response.request().resourceType() === 'stylesheet') {
          stylesheetResponses.push({
            url: new URL(response.url()).pathname,
            status: response.status(),
            contentType: response.headers()['content-type'] ?? '',
          })
        }
      })

      await page.goto('/css-url')

      await expect(page.getByTestId('css-url-box')).toHaveCSS(
        'background-color',
        'rgb(22, 163, 74)',
      )
      await expect(page.getByTestId('scss-url-box')).toHaveCSS(
        'background-color',
        'rgb(147, 51, 234)',
      )

      const failedStylesheets = stylesheetResponses.filter(
        (res) => res.status >= 400 || !res.contentType.includes('text/css'),
      )
      expect(failedStylesheets).toEqual([])
    })

    test('client-side navigation serves ?url CSS and SCSS stylesheets', async ({
      page,
    }) => {
      const stylesheetResponses: Array<{
        url: string
        status: number
        contentType: string
      }> = []

      await page.goto('/')
      await expect(page.getByTestId('home-heading')).toBeVisible()

      page.on('response', (response) => {
        if (response.request().resourceType() === 'stylesheet') {
          stylesheetResponses.push({
            url: new URL(response.url()).pathname,
            status: response.status(),
            contentType: response.headers()['content-type'] ?? '',
          })
        }
      })

      await page.getByTestId('link-to-css-url').click()

      await expect(page.getByTestId('css-url-box')).toHaveCSS(
        'background-color',
        'rgb(22, 163, 74)',
      )
      await expect(page.getByTestId('scss-url-box')).toHaveCSS(
        'background-color',
        'rgb(147, 51, 234)',
      )

      expect(stylesheetResponses.length).toBeGreaterThanOrEqual(2)
      for (const res of stylesheetResponses) {
        expect(res.status, `Stylesheet ${res.url}`).toBe(200)
        expect(res.contentType, `Stylesheet ${res.url}`).toContain('text/css')
      }
    })
  })
})
