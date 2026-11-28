/** Serial files' openers, closed with the current test. */
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import type { RouteHmrPageOptions } from './route-hmr-page'
import type { WebpackHmrPageOptions } from './webpack-hmr-page'

export const openRouteHmrPage = (options: RouteHmrPageOptions) =>
  closeAtEnd(async () =>
    (await import('./route-hmr-page')).openRouteHmrPageAt({}, options),
  )

export const openWebpackHmrPage = (options: WebpackHmrPageOptions) =>
  closeAtEnd(async () =>
    (await import('./webpack-hmr-page')).openWebpackHmrPageAt({}, options),
  )
