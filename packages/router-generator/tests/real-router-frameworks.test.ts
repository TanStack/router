/** React, Solid and Vue route trees render through each framework's real router on the server. */
import { describe } from 'vitest'
import { checkApp } from './real-router'
import { frameworkCases } from './real-router-cases'
import { test } from './test'

describe('the real router on the route trees of each framework', () => {
  test.for(frameworkCases)(
    '$name',
    { timeout: 60_000 },
    (testCase, { appRoot, routeTreeHost }) =>
      checkApp({ appRoot, routeTreeHost }, testCase, { types: false }),
  )
})
