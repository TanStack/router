import { test as base, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export interface TestFixtureOptions {
  /**
   * List of error message patterns to ignore in console output and uncaught
   * exceptions.
   * Supports both strings (substring match) and RegExp patterns.
   *
   * Playwright reads an array with a RegExp in second place as
   * `[value, options]`. Pass such a list together with its options:
   *
   * @example
   * test.use({
   *   whitelistErrors: [
   *     [/net::ERR_NAME_NOT_RESOLVED/, /Failed to load resource/],
   *     { scope: 'test' },
   *   ],
   * })
   */
  whitelistErrors: Array<RegExp | string>
}
export const test = base.extend<TestFixtureOptions>({
  whitelistErrors: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use([])
    },
    { option: true },
  ],
  page: async ({ page, whitelistErrors }, use) => {
    if (!Array.isArray(whitelistErrors)) {
      throw new Error(
        "Playwright kept only the first entry of whitelistErrors. Pass [[...entries], { scope: 'test' }] instead.",
      )
    }
    const errorMessages: Array<string> = []
    const isWhitelisted = (text: string) =>
      whitelistErrors.some((error) =>
        typeof error === 'string' ? text.includes(error) : error.test(text),
      )
    page.on('console', (m) => {
      if (m.type() === 'error' && !isWhitelisted(m.text())) {
        errorMessages.push(m.text())
      }
    })
    // The browser reports uncaught exceptions and unhandled rejections only here.
    page.on('pageerror', (error) => {
      if (!isWhitelisted(String(error))) {
        errorMessages.push(error.stack || String(error))
      }
    })
    await use(page)
    expect(errorMessages).toEqual([])
  },
})

export function collectBrowserErrors(page: Page): Array<string> {
  const browserErrors: Array<string> = []

  page.on('pageerror', (error) => {
    browserErrors.push(error.message)
  })

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      browserErrors.push(message.text())
    }
  })

  page.on('requestfailed', (request) => {
    browserErrors.push(
      `${request.url()} ${request.failure()?.errorText ?? 'failed'}`,
    )
  })

  return browserErrors
}
