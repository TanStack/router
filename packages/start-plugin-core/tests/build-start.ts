/** Serial opener of `build-harness.ts` (it registers with the current test, eslint.config.js). */
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { buildStartShared } from './build-harness'
import type { StartBuild, StartBuildOptions } from './build-harness'

export function buildStart(options: StartBuildOptions): Promise<StartBuild> {
  return closeAtEnd(() => buildStartShared(options))
}
