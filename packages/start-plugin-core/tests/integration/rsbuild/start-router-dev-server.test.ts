// Start's Rsbuild dev server: the client route tree follows a route switching between page and server-only, in a real browser page.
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
import { installedReact } from './route-set-reload-app'
import type { ServerOnlySwitchServer } from '../start-router-server-only-switch'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

async function startPageServer(): Promise<{
  server: RsbuildDevServer
  scenario: ServerOnlySwitchServer
}> {
  const sync = clientCompileSync()
  const server = await startRsbuildStartDevServer({
    hmr: true,
    browser: true,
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
