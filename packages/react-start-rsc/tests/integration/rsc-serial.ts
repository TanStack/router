/** The openers of serial tests, closed with the current test. */
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import {
  openRscBuild,
  openRscDevServer,
  openRscPreviewServer,
  openRscRsbuildDevServer,
  openRscRsbuildPreviewServer,
  visit,
} from './rsc-app'
import type { Page } from '@tanstack/compiler-test-utils/test'

const closedAfterTest =
  <TOptions, TOpened extends { close: () => Promise<void> }>(
    open: (options: TOptions) => Promise<TOpened>,
  ) =>
  (options: TOptions): Promise<TOpened> =>
    closeAtEnd(() => open(options))

export const startRscDevServer = closedAfterTest(openRscDevServer)
export const startRscRsbuildDevServer = closedAfterTest(openRscRsbuildDevServer)
export const startRscPreviewServer = closedAfterTest(openRscPreviewServer)
export const startRscRsbuildPreviewServer = closedAfterTest(
  openRscRsbuildPreviewServer,
)
export const serveRscBuild = closedAfterTest(openRscBuild)

export async function blankPage(): Promise<Page> {
  return (await closeAtEnd(() => openPage('about:blank'))).page
}

export async function openRscPage(
  server: { url?: string },
  pathname: string,
): Promise<Page> {
  return visit(await blankPage(), server, pathname)
}
