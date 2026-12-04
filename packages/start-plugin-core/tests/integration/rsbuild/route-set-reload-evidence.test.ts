/**
 * The route-set reload waits until the server's compiler was handed the
 * generator's bytes of the tree and route files (or the reload loads the old
 * page); a file the tree does not import holds nothing up.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import {
  documentAfter,
  handlerRoute,
  openTab,
  pageRoute,
  startReloadServer,
} from './route-set-reload-app'
import type { Rspack } from '@rsbuild/core'

// Polling watchers have not reported the edit when another plugin invalidates both compilers.
test("compilers invalidated before their watchers reported the edit: the tab's reload gets the server's new response", async () => {
  const compilers = new Map<string, Rspack.Compiler>()
  const reload = await startReloadServer({
    config: {
      tools: {
        rspack: (config, { environment }) => {
          config.watchOptions = { ...config.watchOptions, poll: 4_000 }
          config.plugins.push({
            apply(compiler: Rspack.Compiler) {
              compilers.set(environment.name, compiler)
            },
          })
        },
      },
    },
  })
  const tab = await openTab(reload, '/about')
  await tab.browser.waitForText('MARK_ABOUT', { selector: '#app' })
  const clientBefore = reload.clientHash()
  await reload.server.write({
    'src/routes/about.tsx': handlerRoute('/about', 'HANDLER_NEW'),
    'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
  })
  await expect
    .poll(
      () =>
        readFile(path.join(reload.server.root, 'src/routeTree.gen.ts'), 'utf8'),
      { timeout: 10_000 },
    )
    .toContain("'/new'")
  compilers.get('ssr')!.watching!.invalidate()
  compilers.get('client')!.watching!.invalidate()
  await expect
    .poll(reload.clientHash, {
      timeout: 10_000,
      message: 'the client compiled again',
    })
    .not.toBe(clientBefore)
  await tab.loaded(2, { app: false })
  expect(await documentAfter(tab, 1)).toBe('HANDLER_NEW')
})

test('a route file linked from elsewhere in the app: the reload gets the new response, and a route added later reloads the tab', async () => {
  const reload = await startReloadServer({
    files: {
      'src/routes/about.tsx': null,
      'src/shared/about-route.tsx': pageRoute('/about', 'MARK_ABOUT'),
    },
    symlinks: { 'src/routes/about.tsx': 'src/shared/about-route.tsx' },
  })
  const tab = await openTab(reload, '/about')
  await tab.browser.waitForText('MARK_ABOUT', { selector: '#app' })
  await reload.server.edit({
    'src/shared/about-route.tsx': handlerRoute('/about', 'HANDLER_NEW'),
  })
  await tab.loaded(2, { app: false })
  expect(await documentAfter(tab, 1)).toBe('HANDLER_NEW')
  await tab.browser.page.goto(new URL('/', reload.url).href)
  await tab.loaded(3)
  await reload.server.edit({
    'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
  })
  await tab.loaded(4)
  await tab.visit('to-new', 'MARK_NEW')
})

test("an edit of a root lazy file the route tree does not import (the app's own code does) holds no later reload", async () => {
  const rootLazy = (marker: string) =>
    `import { createLazyFileRoute } from '@tanstack/react-router'
export const Route = createLazyFileRoute('__root__')({})
export const marker = '${marker}'
`
  const reload = await startReloadServer({
    files: {
      'src/routes/__root.lazy.tsx': rootLazy('ROOT_LAZY_1'),
      'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
import './routes/__root.lazy'
export const getRouter = () => createRouter({ routeTree })
`,
    },
  })
  const tab = await openTab(reload, '/')
  await reload.server.edit({
    'src/routes/__root.lazy.tsx': rootLazy('ROOT_LAZY_2'),
  })
  await reload.server.settle()
  await tab.settled()
  const loads = tab.loads()
  await reload.server.edit({
    'src/routes/new.tsx': pageRoute('/new', 'MARK_NEW'),
  })
  await tab.loaded(loads + 1)
  await tab.visit('to-new', 'MARK_NEW')
})

test("a syntax error saved in another route with a page's turn into a handler: once fixed, the reload gets the handler's response", async () => {
  const reload = await startReloadServer()
  const tab = await openTab(reload, '/about')
  await tab.browser.waitForText('MARK_ABOUT', { selector: '#app' })
  await reload.server.edit({
    'src/routes/about.tsx': handlerRoute('/about', 'HANDLER_NEW'),
    'src/routes/index.tsx': `${pageRoute('/', 'MARK_INDEX')}export const broken = (\n`,
  })
  await reload.server.edit({
    'src/routes/index.tsx': pageRoute('/', 'MARK_INDEX_FIXED'),
  })
  await tab.loaded(2, { app: false })
  expect(await documentAfter(tab, 1)).toBe('HANDLER_NEW')
  await reload.server.settle()
  expect(tab.documents).toHaveLength(2)
})
