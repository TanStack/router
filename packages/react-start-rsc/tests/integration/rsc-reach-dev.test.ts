import { test } from 'vitest'
import { startRscDevServer } from './rsc-serial'
/** The server-fn reach gate (`rsc-reach-app.ts`, SPEC J4.2) on Vite dev with RSC. */
import { expectReachHistory, reachFiles } from './rsc-reach-app'

test('Vite dev with RSC: every server fn the client calls answers after a fresh start, a restart and an edit of every server fn', async () => {
  const server = await startRscDevServer({ browser: true, files: reachFiles })
  await expectReachHistory(server, async () => {
    await server.vite.restart()
    return server
  })
})
