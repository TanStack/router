/**
 * With RSC, Start turns Rsbuild's live reload off, so the route-set reload
 * reaches the tab over the RSC client's channel, and only while the app's
 * config leaves live reload on.
 */
import { expect, test } from 'vitest'
import { startRsbuildRscApp } from '../rsc-warning-app'
import {
  documentAfter,
  handlerRoute,
  installedReact,
  openTab,
  reloadApp,
} from './route-set-reload-app'
import type { RsbuildConfig } from '@rsbuild/core'

async function startRscReloadServer(
  config: Pick<RsbuildConfig, 'dev' | 'environments'> = {},
) {
  const { 'src/router.ts': router, ...files } = reloadApp
  const server = await startRsbuildRscApp(
    { ...files, 'src/router.tsx': router! },
    {
      dev: { ...config.dev, client: { logLevel: 'error' } },
      environments: config.environments,
      react: installedReact(),
    },
  )
  return { server, url: server.url!, clientHash: () => undefined, sent: [] }
}

test("RSC: a page turned into a handler reloads the tab into the handler's response", async () => {
  const reload = await startRscReloadServer()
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
})

test.each([
  { where: 'dev.liveReload', config: { dev: { liveReload: false } } },
  {
    where: 'client environment dev.liveReload',
    config: { environments: { client: { dev: { liveReload: false } } } },
  },
] as const)(
  "RSC with the app's $where false: a page turned into a handler keeps the tab's document",
  async ({ config }) => {
    const reload = await startRscReloadServer(config)
    const tab = await openTab(reload, '/about')
    await tab.browser.waitForText('MARK_ABOUT', { selector: '#app' })
    await tab.browser.page.evaluate(() => {
      ;(window as any).__kept = true
    })
    await reload.server.edit({
      'src/routes/about.tsx': handlerRoute('/about', 'HANDLER_NEW'),
    })
    await reload.server.settle()
    expect(tab.loads()).toBe(1)
    expect(await tab.browser.page.evaluate(() => (window as any).__kept)).toBe(
      true,
    )
  },
)
