/** The `test` of `integration-concurrent`: page openers bound to the test. */
import { test as base } from '@tanstack/compiler-test-utils/test'
import type { ExpectStatic, TestAPI, TestContext } from 'vitest'
import type { RouteHmrPage, RouteHmrPageOptions } from './route-hmr-page'
import type { WebpackHmrPage, WebpackHmrPageOptions } from './webpack-hmr-page'

/** The directory an opener writes under, and the test's own `expect`. */
export interface At {
  parent?: string
  expect?: ExpectStatic
}

export const test = base.extend<{
  openRouteHmrPage: (options: RouteHmrPageOptions) => Promise<RouteHmrPage>
  openWebpackHmrPage: (
    options: WebpackHmrPageOptions,
  ) => Promise<WebpackHmrPage>
}>({
  openRouteHmrPage: ({ appRoot, task, signal, onTestFinished }, provide) =>
    provide(async (options) => {
      // (a timed-out test's body runs on: it opens nothing more)
      signal.throwIfAborted()
      const { openRouteHmrPageAt } = await import('./route-hmr-page')
      const opening = openRouteHmrPageAt(
        { parent: appRoot, expect: task.context.expect },
        options,
      )
      onTestFinished(() =>
        opening.then(
          (app) => app.close(),
          () => {},
        ),
      )
      return opening
    }),
  openWebpackHmrPage: ({ appRoot, task, signal, onTestFinished }, provide) =>
    provide(async (options) => {
      // (a timed-out test's body runs on: it opens nothing more)
      signal.throwIfAborted()
      const { openWebpackHmrPageAt } = await import('./webpack-hmr-page')
      const opening = openWebpackHmrPageAt(
        { parent: appRoot, expect: task.context.expect },
        options,
      )
      onTestFinished(() =>
        opening.then(
          (app) => app.close(),
          () => {},
        ),
      )
      return opening
    }),
})

export type RouterFixtures = TestContext &
  (typeof test extends TestAPI<infer TFixtures> ? TFixtures : never)

export { test as it }
