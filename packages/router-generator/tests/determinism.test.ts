/**
 * The route tree is deterministic (SPEC J1.5, G4): the filesystem's listing
 * order and the working directory change neither the routes the real router
 * builds nor, for the listing order, the diagnostics.
 */
import { describe } from 'vitest'
import { expectDeterministic } from '@tanstack/compiler-test-utils/determinism'
import {
  generateFresh,
  inDirectory,
  listingOrders,
  routeTreeSemantics,
  withListingOrder,
  workingDirectories,
} from './determinism-app'
import { test } from './test'

describe('route tree determinism', () => {
  test('the order the filesystem lists the route files in does not change the routes', async ({
    createApp,
    routeTreeHost,
  }) => {
    const root = await createApp({})
    await expectDeterministic(
      listingOrders,
      (order) =>
        withListingOrder(order, () => generateFresh(routeTreeHost, root)),
      { project: routeTreeSemantics },
    )
  })

  test('the working directory does not change the routes', async ({
    createApp,
    routeTreeHost,
  }) => {
    const root = await createApp({})
    await expectDeterministic(
      workingDirectories(root),
      (directory) =>
        inDirectory(directory, () => generateFresh(routeTreeHost, root)),
      // diagnostics may name files relative to the working directory (§5.7)
      { project: (generation) => routeTreeSemantics(generation).routes },
    )
  })
})
