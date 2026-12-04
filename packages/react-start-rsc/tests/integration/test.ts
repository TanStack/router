/** The `test` of this package's concurrent files, with `openRscPage`. */
import { test as base } from '@tanstack/compiler-test-utils/test'
import { visit } from './rsc-app'

export const test = base.extend(
  'openRscPage',
  ({ page }) =>
    (server: { url?: string }, pathname: string) =>
      visit(page, server, pathname),
)
