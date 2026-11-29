/**
 * The server-only switch scenarios of the Vite and Rsbuild router dev-server
 * tests: the client route tree leaves out server-only routes (SPEC J2.15) and
 * follows each edit between a page and a server-only route, in a real page.
 */
import { expect } from 'vitest'
import { trackRequests } from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { startServerEntryFiles } from '../dev-server'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

const head = `import { createFileRoute } from '@tanstack/react-router'\n`
const handlers = (text: string) =>
  `server: { handlers: { GET: () => new Response('${text}') } }`
const api = (options: string) =>
  `${head}export const Route = createFileRoute('/api')({ ${options} })\n`
const component = `component: () => 'MARK_API_PAGE'`

export const serverOnlySwitchApp = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
  'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './hmr-sync'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { HeadContent, Link, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: Root,
  notFoundComponent: () => <p>MARK_NOT_FOUND</p>,
})
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <nav>
          <Link to="/page" data-testid="to-page">to page</Link>
          <Link to="/api" data-testid="to-api">to api</Link>
        </nav>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/page.tsx': `${head}export const Route = createFileRoute('/page')({ component: () => 'MARK_PAGE' })\n`,
  'src/routes/api.tsx': api(handlers('x')),
}

export interface ServerOnlySwitchServer {
  url: string | undefined
  edit: (files: Record<string, string | null>) => Promise<unknown>
  settled: () => Promise<void>
  settlePage: (page: BrowserPage, inFlight: () => number) => Promise<void>
}

function apiAnswers(server: ServerOnlySwitchServer, expected: string) {
  return expect
    .poll(async () => (await fetch(new URL('/api', server.url))).text(), {
      timeout: 10_000,
    })
    .toContain(expected)
}

/**
 * A full reload is allowed for a tree change (SPEC J3.10, J1.10); an edit that
 * keeps the route server-only does not reload.
 */
export async function switchBetweenServerOnlyAndPage(
  server: ServerOnlySwitchServer,
): Promise<void> {
  const browser = await openTestPage(new URL('/page', server.url).href)
  const inFlight = trackRequests(browser)
  await browser.waitForText('MARK_PAGE', { selector: '#app' })
  await browser.waitForText('hydrated', {
    selector: '[data-testid=hydrated]',
  })
  const settled = () => server.settlePage(browser, inFlight)
  const visitApi = async (expected: string) => {
    await browser.page.locator('[data-testid=to-api]').click()
    await browser.waitForText(expected, { selector: '#app' })
  }
  await visitApi('MARK_NOT_FOUND')
  await browser.page.locator('[data-testid=to-page]').click()
  await browser.waitForText('MARK_PAGE', { selector: '#app' })
  await settled()

  const loads = browser.loads()
  await server.edit({ 'src/routes/api.tsx': api(handlers('y')) })
  await apiAnswers(server, 'y')
  await settled()
  expect(browser.loads()).toBe(loads)

  await server.edit({
    'src/routes/api.tsx': api(`${handlers('y')}, ${component}`),
  })
  await settled()
  await visitApi('MARK_API_PAGE')

  await server.edit({ 'src/routes/api.tsx': api(component) })
  await apiAnswers(server, 'MARK_API_PAGE')
  await settled()
  await browser.page.locator('[data-testid=to-page]').click()
  await browser.waitForText('MARK_PAGE', { selector: '#app' })
  await visitApi('MARK_API_PAGE')

  // Edited while the page shows another route: a page left on the route would
  // reload into the handler's response.
  await browser.page.locator('[data-testid=to-page]').click()
  await browser.waitForText('MARK_PAGE', { selector: '#app' })
  await server.edit({ 'src/routes/api.tsx': api(handlers('z')) })
  await apiAnswers(server, 'z')
  await settled()
  await visitApi('MARK_NOT_FOUND')
  expect(browser.errors).toEqual([])
}

export async function pageBeforeTheClientLoadedTheTree(
  server: ServerOnlySwitchServer,
): Promise<void> {
  await server.edit({
    'src/routes/api.tsx': api(`${handlers('x')}, ${component}`),
  })
  await server.settled()
  const browser = await openTestPage(new URL('/page', server.url).href)
  await browser.waitForText('hydrated', {
    selector: '[data-testid=hydrated]',
  })
  await browser.page.locator('[data-testid=to-api]').click()
  await browser.waitForText('MARK_API_PAGE', { selector: '#app' })
}
