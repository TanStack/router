/**
 * The `test` of `integration-concurrent`: the shared fixtures and the page
 * openers bound to the test (its `appRoot`; the close registered
 * before the start is awaited). Serial files open through `./serial`.
 */
import { test as base } from '@tanstack/compiler-test-utils/test'
import type { ExpectStatic, TestAPI, TestContext } from 'vitest'
import type { RouteHmrPage, RouteHmrPageOptions } from './route-hmr-page'
import type { WebpackHmrPage, WebpackHmrPageOptions } from './webpack-hmr-page'

/**
 * Where an opener opens: the directory it writes under and `expect` (a concurrent test's own; Vitest's global one otherwise).
 */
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
  openRouteHmrPage: ({ appRoot, task, onTestFinished }, provide) =>
    provide(async (options) => {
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
  openWebpackHmrPage: ({ appRoot, task, onTestFinished }, provide) =>
    provide(async (options) => {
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

/** A test's context, for the helpers that take some of it. */
export type RouterFixtures = TestContext &
  (typeof test extends TestAPI<infer TFixtures> ? TFixtures : never)

export { test as it }
