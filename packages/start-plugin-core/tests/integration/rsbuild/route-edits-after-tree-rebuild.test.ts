// Start's Rsbuild dev server: a loader edit after a route was added or renamed shows on its page (SPEC J5.2, G10).
import { describe, expect, test } from 'vitest'
import { pluginReact } from '@rsbuild/plugin-react'
import {
  clientCompileModule,
  clientCompileSync,
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import {
  editLoaderAroundTreeRebuilds,
  treeRebuildApp,
} from '../route-edits-after-tree-rebuild'

describe('Rsbuild dev: route edits after a route tree rebuild', () => {
  test('a loader edit shows after a route was added, and after a route was renamed', async () => {
    const sync = clientCompileSync()
    const server = await startRsbuildStartDevServer({
      hmr: true,
      browser: true,
      config: {
        tools: { htmlPlugin: false },
        plugins: [pluginReact(), sync.plugin],
      },
      files: { ...treeRebuildApp, 'src/hmr-sync.ts': clientCompileModule },
    })
    expect(reportedErrors(server)).toEqual([])
    await editLoaderAroundTreeRebuilds({
      url: server.url,
      edit: (files) => server.edit(files),
      rename: (from, to) => server.rename(from, to),
      settled: () => server.settle(),
      settlePage: (page, inFlight) => sync.settlePage(page, inFlight),
    })
    expect(reportedErrors(server)).toEqual([])
  })
})
