/**
 * The compiler tests' `test`: Vitest's own with the shared fixtures (each
 * package extends it in `tests/test.ts`); what a fixture opened closes when
 * the test ends: `browser` (worker), `workerRoot`/`fileRoot`/`appRoot`,
 * `context`, `page` and `pageErrors` (test).
 */
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { test as base } from 'vitest'
import { closeBrowser, faviconMiss, launch } from './browser'
import { runDirectory } from './run-directory'

/** The page of the `page` fixture (for helpers that take it). */
export type { Page } from '@playwright/test'

export const test = base
  // (Vitest reads what a fixture uses from its first parameter's pattern)
  // eslint-disable-next-line no-empty-pattern
  .extend('browser', { scope: 'worker' }, async ({}, { onCleanup }) => {
    // The process's one browser, `./browser`'s pages' too
    onCleanup(closeBrowser)
    return launch()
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
