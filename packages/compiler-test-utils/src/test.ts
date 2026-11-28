/**
 * The compiler tests' `test`: Vitest's own, with the fixtures every package
 * shares (each package extends it once, in its `tests/test.ts`, with its own
 * openers). A test names what it uses, and what a fixture opened closes when
 * the test ends, also when it fails or times out:
 *
 * - `browser` (worker): Chromium, launched on a worker's first use;
 * - `workerRoot` (worker), `fileRoot` (file), `appRoot` (test): directories
 *   nested in the run's directory (`./run-directory`), each removed when its
 *   worker, file or test ended;
 * - `context`, `page` (test): a browser context of the test's own and a page
 *   in it, closed first when the test ends; `pageErrors`: the page's uncaught
 *   errors and `console.error` messages, from before its first navigation.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { test as base } from 'vitest'
import { runDirectory } from './run-directory'
import type { ConsoleMessage } from '@playwright/test'

/** The page of the `page` fixture (for helpers that take it). */
export type { Page } from '@playwright/test'

/**
 * Whether a console error is the 404 of the browser's own `/favicon.ico`
 * request, which no test app serves (full Chromium requests it, e.g.
 * Alpine's; Playwright's headless shell does not): not the page's error.
 */
function faviconMiss(message: ConsoleMessage) {
  try {
    return new URL(message.location().url).pathname === '/favicon.ico'
  } catch {
    return false
  }
}

export const test = base
  // (Vitest reads what a fixture uses from its first parameter's pattern)
  // eslint-disable-next-line no-empty-pattern
  .extend('browser', { scope: 'worker' }, async ({}, { onCleanup }) => {
    // (the CI job of a platform Playwright ships no Chromium for names the
    // distribution's)
    const executablePath = process.env.TANSTACK_COMPILER_TESTS_CHROMIUM
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch({
      headless: true,
      ...(executablePath && { executablePath }),
    })
    onCleanup(() => browser.close())
    return browser
  })
  // eslint-disable-next-line no-empty-pattern
  .extend('workerRoot', { scope: 'worker' }, async ({}, { onCleanup }) => {
    const root = await mkdtemp(path.join(runDirectory(), 'worker-'))
    onCleanup(() => rm(root, { recursive: true, force: true }))
    return root
  })
  .extend(
    'fileRoot',
    { scope: 'file' },
    async ({ workerRoot }, { onCleanup }) => {
      const root = await mkdtemp(path.join(workerRoot, 'file-'))
      onCleanup(() => rm(root, { recursive: true, force: true }))
      return root
    },
  )
  .extend('appRoot', ({ fileRoot, onTestFinished }) => {
    const root = mkdtemp(path.join(fileRoot, 'test-'))
    // (registered first: runs after the closes of what the test opened)
    onTestFinished(() =>
      root.then(
        (dir) => rm(dir, { recursive: true, force: true }),
        () => {},
      ),
    )
    return root
  })
  .extend('context', async ({ browser, signal }, { onCleanup }) => {
    signal.throwIfAborted()
    const context = await browser.newContext()
    if (signal.aborted) {
      await context.close()
      signal.throwIfAborted()
    }
    onCleanup(() => context.close())
    return context
  })
  .extend('page', async ({ context, signal }) => {
    signal.throwIfAborted()
    const page = await context.newPage()
    signal.throwIfAborted()
    return page
  })
  .extend('pageErrors', ({ page }) => {
    const errors: Array<string> = []
    page.on('pageerror', (error) => {
      errors.push(error.stack ?? error.message)
    })
    page.on('console', (message) => {
      if (message.type() === 'error' && !faviconMiss(message)) {
        errors.push(message.text())
      }
    })
    return errors
  })
