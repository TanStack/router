/**
 * Start's router wiring on a running Vite dev server, seen from a real page:
 * the client route tree follows edits between a page and a server-only route,
 * and an edited page route hot-updates.
 */
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import {
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { reactOptimizeDeps } from './hydrate-dev-edits'
import {
  pageBeforeTheClientLoadedTheTree,
  serverOnlySwitchApp,
  switchBetweenServerOnlyAndPage,
} from './start-router-server-only-switch'
import type { ServerOnlySwitchServer } from './start-router-server-only-switch'

async function startPageServer(): Promise<ServerOnlySwitchServer> {
  const server = await startDevServer({
    start: {},
    browser: true,
    config: { optimizeDeps: reactOptimizeDeps },
    plugins: [react()],
    files: { ...serverOnlySwitchApp, 'src/hmr-sync.ts': hmrSyncModule },
  })
  return {
    url: server.url,
    edit: (files) => server.edit(files),
    settled: () => server.idle(),
    settlePage: (page, inFlight) => settlePage(server, page, inFlight),
  }
}

describe('Vite dev: a route switching between page and server-only', () => {
  test('the page follows a route that becomes a page, loses its handlers and becomes server-only again', async () => {
    await switchBetweenServerOnlyAndPage(await startPageServer())
  })

  test('a route that becomes a page before the client loaded the route tree is in the client route tree', async () => {
    await pageBeforeTheClientLoadedTheTree(await startPageServer())
  })
})

describe('Vite dev: route HMR in a real page', () => {
  // Start forces route HMR on its client (`addHmr: false` changes nothing);
  // Start's SSR with HMR: e2e/react-start/hmr.
  test.each([
    { name: 'by default', router: {} },
    {
      name: 'with addHmr: false',
      router: { codeSplittingOptions: { addHmr: false } },
    },
  ])(
    'an edited page route shows its new loader and component without a full reload, and its split component keeps its state ($name)',
    async ({ router }) => {
      const page = (loader: string, text: string) =>
        `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
function Page() {
  const [count, setCount] = useState(0)
  const data = Route.useLoaderData()
  return <button onClick={() => setCount(count + 1)}>${text} {data} count {count}</button>
}
export const Route = createFileRoute('/')({ loader: () => '${loader}', component: Page })
`
      const server = await startDevServer({
        start: { vite: { installDevServerMiddleware: false }, router },
        browser: true,
        config: {
          optimizeDeps: {
            include: [
              'react',
              'react/jsx-dev-runtime',
              'react-dom',
              'react-dom/client',
              '@tanstack/react-router',
            ],
          },
        },
        plugins: [react()],
        files: {
          'index.html': `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
          'src/main.tsx': `import { createRoot } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { getRouter } from './router'
createRoot(document.getElementById('app')!).render(<RouterProvider router={getRouter()} />)
`,
          'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
          'src/hmr-sync.ts': hmrSyncModule,
          'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
          'src/routes/index.tsx': page('loader v1', 'Page v1'),
        },
      })
      const browser = await openTestPage(server.url!)
      const inFlight = trackRequests(browser)
      const settled = () => settlePage(server, browser, inFlight)
      const shows = (text: string) =>
        browser.waitForText(text, { selector: '#app' })
      await shows('Page v1 loader v1 count 0')
      await settled()
      await browser.page.locator('#app button').click()
      await browser.page.locator('#app button').click()
      await shows('Page v1 loader v1 count 2')

      await server.edit({
        'src/routes/index.tsx': page('loader v2', 'Page v1'),
      })
      await settled()
      await shows('Page v1 loader v2 count 2')

      await server.edit({
        'src/routes/index.tsx': page('loader v2', 'Page v2'),
      })
      await settled()
      await shows('Page v2 loader v2 count 2')

      expect(browser.loads()).toBe(1)
      expect(browser.errors).toEqual([])
    },
  )
})
