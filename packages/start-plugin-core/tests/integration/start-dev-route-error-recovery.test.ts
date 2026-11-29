/**
 * Route HMR after a route component threw in the browser, on Vite dev with
 * React, Solid and Vue, in apps whose root route renders the document: an edit
 * that fixes the component shows without a manual reload (SPEC J3.3), or
 * reloads once where the framework cannot recover in place.
 */
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { apps, index, rootRendersDocument } from './route-error-apps'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

const waitForThrow = (browser: BrowserPage) =>
  expect
    .poll(
      () =>
        [...browser.console, ...browser.errors].some((line) =>
          line.includes('home-throws-in-browser'),
        ),
      { timeout: 15_000 },
    )
    .toBe(true)

describe('Vite dev, Start with a document shell: a route edit after a component threw', () => {
  // On main a Solid route edit full-reloads; found by the real-app corpus
  // (Solid renders no `<html>` outside hydration).
  test.each(['react', 'solid', 'vue'] as const)(
    '%s: an edit that fixes a component that threw during hydration shows',
    async (framework) => {
      const app = apps[framework]
      const server = await startDevServer({
        ...app,
        start: {},
        browser: true,
        files: {
          ...app.files,
          'src/routes/index.tsx': index(framework, 'home-v1', true),
        },
      })
      const browser = await openTestPage(server.url!)
      await waitForThrow(browser)
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v2', false),
      })
      await browser.waitForText('home-v2', {
        selector: '[data-probe=home]',
        timeout: 20_000,
      })
    },
  )

  test.each(['react', 'solid', 'vue'] as const)(
    '%s: an edit that makes a component throw, then one that fixes it, shows the fix',
    async (framework) => {
      const app = apps[framework]
      const server = await startDevServer({
        ...app,
        start: {},
        browser: true,
        files: {
          ...app.files,
          'src/routes/index.tsx': index(framework, 'home-v1', false),
        },
      })
      const browser = await openTestPage(server.url!)
      await browser.waitForText('home-v1', { selector: '[data-probe=home]' })
      await browser.page.waitForFunction(
        () => (window as any).__TSR_ROUTER__ !== undefined,
      )
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v2', true),
      })
      await waitForThrow(browser)
      if (framework === 'react') {
        // The reloaded document throws again while hydrating; a save during its
        // hydration is a known limit (KNOWN-BUGS.md).
        await expect.poll(() => browser.loads()).toBe(2)
        await browser.page.waitForFunction(
          () =>
            (window as any).__TSR_ROUTER__ !== undefined &&
            document.body.innerText.includes('Something went wrong'),
        )
      }
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v3', false),
      })
      await browser.waitForText('home-v3', {
        selector: '[data-probe=home]',
        timeout: 20_000,
      })
    },
  )

  test.each(['react', 'solid', 'vue'] as const)(
    '%s: with a route error component, an edit that makes a component throw, then one that fixes it, shows the fix',
    async (framework) => {
      const app = apps[framework]
      const server = await startDevServer({
        ...app,
        start: {},
        browser: true,
        files: {
          ...app.files,
          'src/routes/index.tsx': index(framework, 'home-v1', false, true),
        },
      })
      const browser = await openTestPage(server.url!)
      await browser.waitForText('home-v1', { selector: '[data-probe=home]' })
      await browser.page.waitForFunction(
        () => (window as any).__TSR_ROUTER__ !== undefined,
      )
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v2', true, true),
      })
      await browser.waitForText('route-error', {
        selector: '[data-probe=error]',
      })
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v3', false, true),
      })
      await browser.waitForText('home-v3', {
        selector: '[data-probe=home]',
        timeout: 20_000,
      })
      await expect.poll(() => browser.loads()).toBe(1)
    },
  )

  test.each(['react', 'solid', 'vue'] as const)(
    '%s: a root route rendering the document with its own error component: an edit that fixes a component that threw during hydration shows',
    async (framework) => {
      const app = apps[framework]
      const server = await startDevServer({
        ...app,
        start: {},
        browser: true,
        files: {
          ...app.files,
          'src/routes/__root.tsx': rootRendersDocument[framework],
          'src/routes/index.tsx': index(framework, 'home-v1', true),
        },
      })
      const browser = await openTestPage(server.url!)
      await expect
        .poll(
          () =>
            browser.console.some((line) =>
              line.includes('Error in route match: __root__'),
            ),
          { timeout: 15_000 },
        )
        .toBe(true)
      await server.idle()

      await server.edit({
        'src/routes/index.tsx': index(framework, 'home-v2', false),
      })
      await browser.waitForText('home-v2', {
        selector: '[data-probe=home]',
        timeout: 20_000,
      })
    },
  )
})

// Known bug (runtime, main too; KNOWN-BUGS.md): the first edit can land while
// the page still loads the route's chunk.
test.fails(
  'react: a route edit made while the page loads its split component chunk shows',
  async () => {
    const app = apps.react
    const server = await startDevServer({
      ...app,
      start: {},
      browser: true,
      files: {
        ...app.files,
        'src/routes/index.tsx': index('react', 'home-v1', false, true),
      },
    })
    const browser = await openTestPage('about:blank')
    const requested = Promise.withResolvers<void>()
    const edited = Promise.withResolvers<void>()
    await browser.page.route(
      (url) => url.searchParams.get('tsr-split') === 'component',
      async (route) => {
        const response = await route.fetch()
        requested.resolve()
        await edited.promise
        await route.fulfill({ response })
      },
      { times: 1 },
    )
    await browser.page.goto(server.url!)
    await requested.promise
    await server.edit({
      'src/routes/index.tsx': index('react', 'home-v2', false, true),
    })
    edited.resolve()
    await expect
      .poll(() => browser.text('[data-probe=home]').catch(() => ''))
      .toBe('home-v2')
  },
)
