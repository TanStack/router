import { pluginReact } from '@rsbuild/plugin-react'
import { describe, expect, test } from 'vitest'
import { errorsOf, visit, waitForHydration } from './rsc-app'
import { blankPage, startRscRsbuildDevServer } from './rsc-serial'
import { callFromPage } from './rsc-start-page'
import { route } from './rsc-start-hmr-page'

describe('Rsbuild dev: edits with a separate RSC provider (SPEC J3.6)', () => {
  // #7618 (SPEC J3.6)
  test('a handler edit reaches the next call and a component edit hot-updates, keeping the state, without a full reload', async () => {
    const page = await blankPage()
    const server = await startRscRsbuildDevServer({
      browser: true,
      hmr: true,
      config: { plugins: [pluginReact()] },
      files: { 'src/routes/index.tsx': route('MARK_HANDLER_V1', 'Page v1') },
    })
    expect(server.errors).toEqual([])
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

    await server.edit({
      'src/routes/index.tsx': route('MARK_HANDLER_V2', 'Page v1'),
    })
    expect(server.errors).toEqual([])
    await callFromPage(browser, /called Page v1 MARK_HANDLER_V2/)
    expect(loads).toBe(1)
    // SPEC J4.12
    const client = [
      ...Object.values(await server.outputs('client')),
      ...Object.values(await server.hotUpdates('client')),
    ].join('\n')
    expect(client).not.toContain('MARK_HANDLER_V2')

    await server.edit({
      'src/routes/index.tsx': route('MARK_HANDLER_V2', 'Page v2'),
    })
    expect(server.errors).toEqual([])
    await browser
      .locator('[data-testid=text]', { hasText: /Page v2/ })
      .waitFor()
    expect(await browser.locator('[data-testid=count]').textContent()).toBe(
      'count 2',
    )
    await callFromPage(browser, /called Page v2 MARK_HANDLER_V2/)

    expect(loads).toBe(1)
    expect(errorsOf(page)).toEqual([])
  })

  // `base` becomes a server fn builder: the route is a stale dependent with no file event
  test('an edit that makes the import of a client module a server fn builder hot-updates the page once built', async () => {
    const page = await blankPage()
    const plainBase = `export const base = { handler: (fn: () => string) => fn }
export const baseText = 'base: plain'
`
    const builderBase = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
export const baseText = 'base: builder'
`
    const server = await startRscRsbuildDevServer({
      browser: true,
      hmr: true,
      config: { plugins: [pluginReact()] },
      files: {
        'src/lib/base.ts': plainBase,
        'src/routes/index.tsx': route(
          'MARK_HANDLER_V1',
          'Page v1',
          '../lib/base',
        ),
      },
    })
    expect(server.errors).toEqual([])
    let loads = 0
    page.on('load', () => loads++)
    const browser = await visit(page, server, '/')
    await browser
      .locator('body', { hasText: /Page v1 MARK_HANDLER_V1/ })
      .waitFor()
    await waitForHydration(browser)
    expect(Object.values(await server.outputs('client')).join('\n')).toContain(
      'MARK_HANDLER_V1',
    )

    await server.edit({ 'src/lib/base.ts': builderBase })
    expect(server.errors).toEqual([])
    const client = [
      ...Object.values(await server.outputs('client')),
      ...Object.values(await server.hotUpdates('client')),
    ].join('\n')
    expect(client).not.toContain('MARK_HANDLER_V1')
    // React Refresh re-renders 30 ms after the update: click once the edit shows
    await browser
      .locator('[data-testid=base]', { hasText: /base: builder/ })
      .waitFor()
    await callFromPage(browser, /called Page v1 MARK_HANDLER_V1/)
    expect(loads).toBe(1)
    expect(errorsOf(page)).toEqual([])
  })

  test('edits after a route file is created reach the page', async () => {
    const page = await blankPage()
    const server = await startRscRsbuildDevServer({
      browser: true,
      hmr: true,
      config: { plugins: [pluginReact()] },
      files: { 'src/routes/index.tsx': route('MARK_HANDLER', 'Page v1') },
    })
    expect(server.errors).toEqual([])
    let loads = 0
    page.on('load', () => loads++)
    const browser = await visit(page, server, '/')
    await browser.locator('body', { hasText: /Page v1 MARK_HANDLER/ }).waitFor()
    await waitForHydration(browser)

    await server.edit({
      'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: () => <p>about</p> })
`,
    })
    expect(server.errors).toEqual([])
    // SPEC J3.10. Edit after hydrating again: an SSR mid-reload can mismatch
    await expect.poll(() => loads, { timeout: 15_000 }).toBe(2)
    await waitForHydration(browser)
    for (const text of ['Page v2', 'Page v3']) {
      await server.edit({
        'src/routes/index.tsx': route('MARK_HANDLER', text),
      })
      expect(server.errors).toEqual([])
      await browser
        .locator('[data-testid=text]', { hasText: new RegExp(text) })
        .waitFor()
    }
    expect(errorsOf(page)).toEqual([])
  })
})
