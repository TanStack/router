/**
 * Edits with a separate server function provider on Vite and Rsbuild dev
 * (SPEC J3.6): a route module that also declares its server function.
 */
import { describe, expect, test } from 'vitest'
import { describeHmr } from '@tanstack/compiler-test-utils/dev-server'
import { errorsOf, visit, waitForHydration } from './rsc-app'
import { blankPage, startRscDevServer } from './rsc-serial'
import { callFromPage } from './rsc-start-page'
import { route } from './rsc-start-hmr-page'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

const fullReloads = (server: DevServer) =>
  describeHmr(
    server.hmr.filter(
      (message) =>
        message.environment === 'client' && message.type === 'full-reload',
    ),
  )

describe('Vite dev: edits with a separate RSC provider (SPEC J3.6)', () => {
  // #7618 (SPEC J3.6, G10)
  test('a handler edit reaches the next call and a component edit hot-updates, without a full reload', async () => {
    const page = await blankPage()
    const server = await startRscDevServer({
      browser: true,
      files: { 'src/routes/index.tsx': route('MARK_HANDLER_V1', 'Page v1') },
    })
    let loads = 0
    page.on('load', () => loads++)
    const browser = await visit(page, server, '/')
    await browser
      .locator('body', { hasText: /Page v1 MARK_HANDLER_V1/ })
      .waitFor()
    await waitForHydration(browser)
    await browser.locator('[data-testid=count]').click()
    await browser.locator('[data-testid=count]').click()
    await browser.locator('body', { hasText: /count 2/ }).waitFor()
    await callFromPage(browser, /called Page v1 MARK_HANDLER_V1/)

    await server.write({
      'src/routes/index.tsx': route('MARK_HANDLER_V2', 'Page v1'),
    })
    await callFromPage(browser, /called Page v1 MARK_HANDLER_V2/)
    expect(fullReloads(server)).toEqual([])
    // SPEC J4.12
    expect(
      await server.transform('/src/routes/index.tsx', 'client'),
    ).not.toContain('MARK_HANDLER_V2')

    await server.write({
      'src/routes/index.tsx': route('MARK_HANDLER_V2', 'Page v2'),
    })
    await browser
      .locator('[data-testid=text]', { hasText: /Page v2/ })
      .waitFor()
    expect(await browser.locator('[data-testid=count]').textContent()).toBe(
      'count 2',
    )
    await callFromPage(browser, /called Page v2 MARK_HANDLER_V2/)

    expect(loads).toBe(1)
    expect(fullReloads(server)).toEqual([])
    expect(errorsOf(page)).toEqual([])
  })
})
