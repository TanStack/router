/**
 * A separate server function provider on a Vite dev server (SPEC J4.2,
 * J4.3, J4.16): the `rsc` environment runs the handlers, SSR forwards its
 * calls to it, and a real page calls them from the browser.
 */
import { describe, expect, test } from 'vitest'
import { errorsOf, visit, waitForHydration } from './rsc-app'
import { blankPage, startRscDevServer } from './rsc-serial'
import { callFromPage, envMarkerFiles } from './rsc-start-page'

describe('Vite dev: a separate RSC provider', () => {
  // SPEC J4.3, J4.16
  test('each environment runs its own entry of a dependency; the provider runs the handler, whether SSR or the browser calls it', async () => {
    const page = await blankPage()
    const server = await startRscDevServer({
      browser: true,
      config: {
        // Bundled: Vite's dev runner imports an external dependency with Node's conditions
        environments: { rsc: { resolve: { noExternal: ['env-marker'] } } },
        optimizeDeps: { include: ['env-marker'] },
      },
      files: envMarkerFiles,
    })
    // What the browser loaded as code (a split route module has a query)
    const loaded: Array<{ url: () => string; text: () => Promise<string> }> = []
    page.on('response', (response) => {
      if (
        !['document', 'fetch', 'xhr'].includes(
          response.request().resourceType(),
        )
      ) {
        loaded.push(response)
      }
    })
    const browser = await visit(page, server, '/env')
    await browser
      .locator('[data-testid=label]', {
        hasText: /ssr MARK_DEFAULT provider MARK_REACT_SERVER:1/,
      })
      .waitFor()
    await waitForHydration(browser)
    await callFromPage(browser, /called MARK_REACT_SERVER:1/)
    await browser.locator('[data-testid=where]').click()
    await browser
      .locator('[data-testid=browser]', { hasText: /browser MARK_BROWSER/ })
      .waitFor()

    const leaks: Array<string> = []
    for (const response of loaded) {
      if (/MARK_REACT_SERVER|MARK_DEFAULT/.test(await response.text())) {
        leaks.push(response.url())
      }
    }
    expect(
      loaded.some((response) => response.url().includes('env-marker')),
    ).toBe(true)
    expect(leaks).toEqual([])
    expect(errorsOf(page)).toEqual([])
  })
})
