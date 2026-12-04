// The route-set reload follows the app's `dev` options, as Rsbuild's own reloads do.
import { expect, test } from 'vitest'
import { openTab, pageRoute, startReloadServer } from './route-set-reload-app'

test('with dev.liveReload false, a route added reloads nothing', async () => {
  const reload = await startReloadServer({
    config: { dev: { liveReload: false } },
  })
  const tab = await openTab(reload, '/')
  await reload.server.edit({
    'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
  })
  await reload.server.settle()
  await tab.settled()
  expect(tab.loads()).toBe(1)
})

// Rsbuild's client reloads at every client compile then; Start adds none.
test('with dev.hmr false and live reload on, a route added reloads the tab once, by Rsbuild alone', async () => {
  const reload = await startReloadServer({
    hmr: false,
    config: { dev: { hmr: false, liveReload: true } },
  })
  const tab = await openTab(reload, '/')
  await reload.server.edit({
    'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
  })
  await tab.loaded(2)
  await tab.visit('to-new', 'MARK_NEW')
  await reload.server.settle()
  expect(tab.loads()).toBe(2)
  expect(tab.documents).toHaveLength(2)
  expect(reload.sent.filter((type) => type === 'full-reload')).toEqual([])
})
