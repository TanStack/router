/**
 * Start's router wiring on a running Rsbuild dev server, seen from a real
 * browser page served by Start's own dev middleware: the client route
 * tree, which leaves out server-only routes, follows edits that turn a
 * route into a page or into a server-only route
 * (`../start-router-server-only-switch.ts`; the Vite counterpart:
 * start-router-dev-server.test.ts). Its own file so that each bundler's dev
 * servers run in a worker of their own.
 */
import { describe, expect, test } from 'vitest'
import {
  clientCompileModule,
  clientCompileSync,
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import {
  pageBeforeTheClientLoadedTheTree,
  serverOnlySwitchApp,
  switchBetweenServerOnlyAndPage,
} from '../start-router-server-only-switch'
// (React Refresh as in an installed app: the tab gets a new route set by
// Start's reload, not by Rsbuild's for an update nothing accepts)
import { installedReact } from './route-set-reload-app'
import type { ServerOnlySwitchServer } from '../start-router-server-only-switch'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

/**
 * Start's Rsbuild dev server on the scenarios' app. A page took in what the
 * server sent once it runs the client's last compile with nothing in flight
 * (`clientCompileSync`).
 */
async function startPageServer(): Promise<{
  server: RsbuildDevServer
  scenario: ServerOnlySwitchServer
}> {
  const sync = clientCompileSync()
  const server = await startRsbuildStartDevServer({
    hmr: true,
    browser: true,
    // Start serves the pages, not an HTML template.
    config: {
      tools: { htmlPlugin: false },
      plugins: [installedReact(), sync.plugin],
    },
    files: { ...serverOnlySwitchApp, 'src/hmr-sync.ts': clientCompileModule },
  })
  return {
    server,
    scenario: {
      url: server.url,
      edit: (files) => server.edit(files),
      settled: () => server.settle(),
      settlePage: (page, inFlight) => sync.settlePage(page, inFlight),
    },
  }
}

describe('Rsbuild dev: a route switching between page and server-only', () => {
  // Source: research on review round 4 (the client did not compile again
  // when a server-only route became a page: no client module depended on
  // the route's file, and the route tree file did not change).
  test('the page follows a route that becomes a page, loses its handlers and becomes server-only again', async () => {
    const { server, scenario } = await startPageServer()
    await switchBetweenServerOnlyAndPage(scenario)
    expect(reportedErrors(server)).toEqual([])
  })

  test('a route that becomes a page before the client loaded the route tree is in the client route tree', async () => {
    const { server, scenario } = await startPageServer()
    await pageBeforeTheClientLoadedTheTree(scenario)
    expect(reportedErrors(server)).toEqual([])
  })
})
