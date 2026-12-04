/**
 * Start's Rsbuild dev server reloads the open tab once when the client's
 * route tree changes, with the server's new document and no failed hot
 * update (SPEC J3.10); an edit keeping the route set reloads nothing.
 */
import { describe, expect, test } from 'vitest'
import { reportedErrors } from '../../rsbuild-dev-server'
import {
  documentAfter,
  handlerRoute,
  openTab,
  pageRoute,
  startLayouts,
  startReloadServer,
} from './route-set-reload-app'

describe.each(startLayouts)('%s Start', (layout) => {
  test('a route added: the tab reloads once and reaches the route with its own router', async () => {
    const reload = await startReloadServer({ layout })
    const tab = await openTab(reload, '/')
    await reload.server.edit({
      'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
    })
    await tab.loaded(2)
    await tab.visit('to-new', 'MARK_NEW')
    await reload.server.settle()
    await tab.settled()
    expect(tab.loads()).toBe(2)
    expect(tab.documents).toHaveLength(2)
    expect(tab.failedUpdates()).toEqual([])
    expect(tab.browser.errors).toEqual([])
    expect(reportedErrors(reload.server)).toEqual([])
  })

  test('a server handler turned into a page: the tab reloads and shows the page', async () => {
    const reload = await startReloadServer({
      layout,
      files: { 'src/routes/about.tsx': handlerRoute('/about', 'HANDLER') },
    })
    const tab = await openTab(reload, '/')
    await reload.server.edit({
      'src/routes/about.tsx': pageRoute('/about', 'MARK_ABOUT_PAGE'),
    })
    await tab.loaded(2)
    await tab.visit('to-about', 'MARK_ABOUT_PAGE')
    expect(tab.browser.errors).toEqual([])
  })

  test("a page turned into a handler: the tab's reload gets the handler's response", async () => {
    const reload = await startReloadServer({ layout })
    const tab = await openTab(reload, '/about')
    await tab.browser.waitForText('MARK_ABOUT', { selector: '#app' })
    await reload.server.edit({
      'src/routes/about.tsx': handlerRoute('/about', 'HANDLER_NEW'),
    })
    await tab.loaded(2, { app: false })
    expect(await documentAfter(tab, 1)).toBe('HANDLER_NEW')
    await reload.server.settle()
    expect(tab.documents).toHaveLength(2)
    expect(tab.failedUpdates()).toEqual([])
    expect(reportedErrors(reload.server)).toEqual([])
  })

  test('an edit of a component reloads nothing', async () => {
    const reload = await startReloadServer({ layout })
    const tab = await openTab(reload, '/')
    await reload.server.edit({
      'src/routes/index.tsx': pageRoute('/', 'MARK_INDEX_EDITED'),
    })
    await tab.browser.waitForText('MARK_INDEX_EDITED', { selector: '#app' })
    await reload.server.settle()
    await tab.settled()
    expect(tab.loads()).toBe(1)
  })
})
