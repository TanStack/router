/**
 * App and open tab of the route-set reload tests: a change of the client's
 * route tree reloads the open tab once both compilers serve it (SPEC J3.10);
 * an edit that keeps the route set does not.
 */
import path from 'node:path'
import { vi } from 'vitest'
import { pluginReact } from '@rsbuild/plugin-react'
import { trackRequests } from '@tanstack/compiler-test-utils/hmr-sync'
import { SettleTimeout } from '@tanstack/compiler-test-utils/run-node'
import { workspacePackage } from '@tanstack/compiler-test-utils/workspace-packages'
import { openTestPage } from '../../test-page'
import { startServerEntryFiles } from '../../dev-server'
import { pageApp } from '../importProtection/hosts'
import {
  clientCompileModule,
  clientCompileSync,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { TanStackStartRsbuildInputConfig } from '../../../src/rsbuild'

const head = `import { createFileRoute } from '@tanstack/react-router'\n`

export const pageRoute = (id: string, marker: string) =>
  `${head}export const Route = createFileRoute('${id}')({ component: () => <p>${marker}</p> })\n`

export const handlerRoute = (id: string, text: string) =>
  `${head}export const Route = createFileRoute('${id}')({ server: { handlers: { GET: () => new Response('${text}') } } })\n`

export const reloadApp: Record<string, string> = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': pageApp['harness/client-entry.ts'],
  'src/hmr-sync.ts': clientCompileModule,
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
          <Link to="/" data-testid="to-index">index</Link>
          <Link to="/about" data-testid="to-about">about</Link>
          <Link to="/new" data-testid="to-new">new</Link>
          <Link to="/extra" data-testid="to-extra">extra</Link>
        </nav>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/index.tsx': pageRoute('/', 'MARK_INDEX'),
  'src/routes/about.tsx': pageRoute('/about', 'MARK_ABOUT'),
}

/** React Refresh leaving Start out, as for an app that installed it (the harness links it from the workspace). */
export const installedReact = () =>
  pluginReact({
    reactRefreshOptions: {
      exclude: [
        /[\\/]node_modules[\\/]/,
        path.dirname(workspacePackage('@tanstack/react-start')) + path.sep,
      ],
    },
  })

/** `linked`: React Refresh instruments Start's client, as in a monorepo. */
export type StartLayout = 'installed' | 'linked'

export const startLayouts: ReadonlyArray<StartLayout> = ['installed', 'linked']

export interface ReloadServer {
  server: RsbuildDevServer
  url: string
  clientHash: () => string | undefined
  /** Message types the dev server sent its clients (`custom:<event>`). */
  sent: Array<string>
}

export async function startReloadServer(
  options: {
    /** `null` leaves a file of `reloadApp` out. */
    files?: Record<string, string | null>
    symlinks?: Record<string, string>
    config?: RsbuildConfig
    plugins?: Array<RsbuildPlugin>
    start?: TanStackStartRsbuildInputConfig
    hmr?: boolean
    layout?: StartLayout
  } = {},
): Promise<ReloadServer> {
  const sync = clientCompileSync()
  const server = await startRsbuildStartDevServer({
    hmr: options.hmr ?? true,
    browser: true,
    start: options.start,
    symlinks: options.symlinks,
    config: {
      ...options.config,
      dev: {
        ...options.config?.dev,
        client: { logLevel: 'error', ...options.config?.dev?.client },
      },
      tools: { htmlPlugin: false, ...options.config?.tools },
      plugins: [
        ...((options.layout ?? 'installed') === 'installed'
          ? [installedReact()]
          : []),
        sync.plugin,
        ...(options.plugins ?? []),
      ],
    },
    files: Object.fromEntries(
      Object.entries({ ...reloadApp, ...options.files }).filter(
        (entry): entry is [string, string] => entry[1] !== null,
      ),
    ),
  })
  const sent: Array<string> = []
  const record = (type: string, data: unknown) =>
    sent.push(
      type === 'custom'
        ? `custom:${String((data as { event?: unknown } | undefined)?.event)}`
        : type,
    )
  const { devServer } = server
  const hot = devServer.environments.client?.hot
  if (hot) {
    const send = hot.send.bind(hot)
    hot.send = ((type: string, data?: unknown) => {
      record(type, data)
      send(type as never, data as never)
    }) as typeof hot.send
  }
  const sockWrite = devServer.sockWrite.bind(devServer)
  devServer.sockWrite = ((type: string, data?: unknown) => {
    record(type, data)
    sockWrite(type as never, data as never)
  }) as typeof devServer.sockWrite
  return { server, url: server.url!, clientHash: sync.clientHash, sent }
}

export interface TabDocument {
  status: number
  body: string
}

export interface Tab {
  browser: BrowserPage
  /** Navigation responses, in order. */
  documents: Array<Promise<TabDocument>>
  loads: () => number
  shows: () => Promise<string>
  /** Clicks the link `testId` and waits for `expected` in `#app`. */
  visit: (testId: string, expected: string) => Promise<void>
  /** `app: false`: the last document is a handler's, never hydrated. */
  loaded: (count: number, options?: { app?: boolean }) => Promise<void>
  /** Waits until the tab runs the client's last compile with nothing in flight. */
  settled: () => Promise<void>
  failedUpdates: () => Array<string>
}

export async function openTab(reload: ReloadServer, path: string) {
  const documents: Array<Promise<TabDocument>> = []
  const browser = await openTestPage(new URL(path, reload.url).href)
  browser.page.on('response', (response) => {
    if (
      response.request().isNavigationRequest() &&
      response.frame() === browser.page.mainFrame()
    ) {
      documents.push(
        response.text().then(
          (body) => ({ status: response.status(), body }),
          () => ({ status: response.status(), body: '' }),
        ),
      )
    }
  })
  documents.push(Promise.resolve({ status: 200, body: '(first document)' }))
  const inFlight = trackRequests(browser)
  const hydrated = () =>
    browser.page
      .evaluate(
        () =>
          document.querySelector('[data-testid=hydrated]')?.textContent ===
          'hydrated',
      )
      .catch(() => false)
  const pageState = () =>
    browser.page
      .evaluate(() => [
        (window as any).__harnessHash?.() as string | undefined,
        document.readyState,
      ])
      .catch(() => [undefined, 'loading'])
  await browser.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  const tab: Tab = {
    browser,
    failedUpdates: () =>
      browser.console.filter((line) => line.includes('HMR update failed')),
    documents,
    loads: () => browser.loads(),
    shows: () => browser.text('#app').catch(() => ''),
    async visit(testId, expected) {
      await browser.page.locator(`[data-testid=${testId}]`).click()
      await browser.waitForText(expected, { selector: '#app' })
    },
    loaded: (count, options) =>
      vi.waitFor(
        async () => {
          const loaded =
            browser.loads() >= count &&
            (options?.app === false ||
              ((await browser.page
                .evaluate(() => document.readyState === 'complete')
                .catch(() => false)) &&
                (await hydrated())))
          if (!loaded || inFlight() > 0) {
            throw new SettleTimeout(
              `the tab did not load ${count} documents: ${browser.loads()} loads, ${inFlight()} request(s) in flight, errors ${JSON.stringify(browser.errors)}`,
            )
          }
        },
        { timeout: 15_000, interval: 25 },
      ),
    settled: () =>
      vi.waitFor(
        async () => {
          const [hash, readyState] = await pageState()
          if (
            hash !== reload.clientHash() ||
            readyState !== 'complete' ||
            !(await hydrated()) ||
            inFlight() > 0
          ) {
            throw new SettleTimeout(
              `the tab did not run the client's last compile ${reload.clientHash()}: ${JSON.stringify(await pageState())}`,
            )
          }
        },
        { timeout: 10_000, interval: 25 },
      ),
  }
  return tab
}

export async function documentAfter(tab: Tab, index: number) {
  return (await tab.documents[index])?.body
}
