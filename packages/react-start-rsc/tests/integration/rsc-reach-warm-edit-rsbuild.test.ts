/**
 * The server-fn reach gate (`rsc-reach-app.ts`, SPEC J4.2) on an Rsbuild
 * build after an edit of every server fn, restored from the persistent cache.
 */
import { expect } from 'vitest'
import { clickOutcome } from './client-only-reach-app'
import { openRscRsbuildPreviewServer } from './rsc-app'
import {
  answer,
  counterTest,
  editedReach,
  reachFiles,
  reachPositions,
} from './rsc-reach-app'
import { test } from './test'
import type { RscPreviewServer } from './rsc-app'

let server: RscPreviewServer
test.aroundAll(async (runSuite, { fileRoot }) => {
  server = await openRscRsbuildPreviewServer(
    {
      performance: { buildCache: true },
      files: reachFiles,
      buildAgainWith: editedReach(),
    },
    fileRoot,
  )
  try {
    await runSuite()
  } finally {
    await server.close()
  }
}, 120_000)

test.for(reachPositions)(
  'a warm build after an edit: a server fn only $position of a $where imports answers with the edited value',
  async ({ name }, { page }) => {
    expect(await clickOutcome(page, server, name)).toEqual(answer(name, true))
  },
)

// #7943
test(`a warm build after an edit: ${counterTest} with the edited value`, async ({
  page,
}) => {
  expect(await clickOutcome(page, server, 'counter')).toEqual(
    answer('counter', true),
  )
})
