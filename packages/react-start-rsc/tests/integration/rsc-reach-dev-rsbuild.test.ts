import { test } from 'vitest'
import { startRscRsbuildDevServer } from './rsc-serial'
/**
 * The server-fn reach gate (`rsc-reach-app.ts`, SPEC J4.2) on Rsbuild dev
 * with RSC and the persistent cache.
 */
import { expectReachHistory, reachFiles } from './rsc-reach-app'

test('Rsbuild dev with RSC: every server fn the client calls answers after a fresh start, a restart and an edit of every server fn', async () => {
  const server = await startRscRsbuildDevServer({
    browser: true,
    config: { performance: { buildCache: true } },
    files: reachFiles,
  })
  await expectReachHistory(server, () => server.restart())
})
