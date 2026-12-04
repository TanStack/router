import solid from 'vite-plugin-solid'
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import {
  editLoadedChild,
  expectEditsReached,
  expectRouteBoundaryCounts,
  solidApp,
  solidRouteWithBoundary,
  solidWidgets,
} from './hydrate-dev-edits'

describe('Vite dev, Solid', () => {
  test('a loaded child hot-updates in place, and a sibling opened later shows the edited version', async () => {
    const server = await startDevServer({
      start: {},
      framework: 'solid',
      browser: true,
      plugins: [solid({ ssr: true })],
      files: {
        ...solidApp,
        'src/widgets.tsx': solidWidgets('<i>v1</i>', 'capture-v1'),
      },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await server.idle()
    expectEditsReached(await editLoadedChild(server, browser, solidWidgets))
    expect(browser.loads()).toBe(1)
    expect(browser.errors).toEqual([])
  })

  test('a boundary written in a split route component loads on a click, hydrates and counts', async () => {
    const server = await startDevServer({
      start: {},
      framework: 'solid',
      browser: true,
      plugins: [solid({ ssr: true })],
      files: { ...solidApp, ...solidRouteWithBoundary },
    })
    const browser = await openTestPage(server.url!)
    await expectRouteBoundaryCounts(browser)
  })
})
