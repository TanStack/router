/** The serial opener of `build-harness.ts` (a module that registers with the current test is serial, eslint.config.js). */
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { buildStartShared } from './build-harness'
import type { StartBuild, StartBuildOptions } from './build-harness'

/** Builds the app with Start's plugin of `bundler` (client, then SSR); closed when the current test finishes. */
export function buildStart(options: StartBuildOptions): Promise<StartBuild> {
  return closeAtEnd(() => buildStartShared(options))
}
