/**
 * Generated route trees loaded by the real router: each route gets the id,
 * full path and parent its file name or virtual route config gives it, URLs
 * match and pages render.
 */
import { describe } from 'vitest'
import { checkApp } from './real-router'
import {
  groupLayout,
  lazyOnlyPathlessLayout,
  shapeCases,
} from './real-router-cases'
import { test } from './test'

describe('the real router on a generated route tree', () => {
  test.for(shapeCases)(
    '$name',
    { timeout: 60_000 },
    (testCase, { appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, testCase, { types: false }),
  )

  test(
    'the layout route of a route group directory adds no path segment and renders around its children',
    ({ appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, groupLayout, { types: false }),
    60_000,
  )

  // main: the child matches `/profile` (SPEC J1.8)
  test(
    'a pathless layout with only a lazy route file keeps its directory path',
    ({ appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, lazyOnlyPathlessLayout, {
        types: false,
      }),
    60_000,
  )
})
