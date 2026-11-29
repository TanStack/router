/**
 * Vitest global setup: this run's directory in the system's temp directory
 * (native real path), removed when the run ends. It holds the test apps,
 * the route generator's temp files (`TSR_TMP_DIR`) and Node's compile cache
 * (`NODE_COMPILE_CACHE`). The compiler's self-checks (`TSR_COMPILER_VERIFY`)
 * and stats knob (`TSR_COMPILER_STATS`) are on unless the environment says
 * otherwise.
 */
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The environment variable that names this run's directory. */
export const runDirectoryVariable = 'TANSTACK_COMPILER_TESTS_RUN_DIR'

/**
 * Where a test puts its temporary directories: this run's directory, or
 * without this setup the system's temporary directory.
 */
export function runDirectory(): string {
  return process.env[runDirectoryVariable] ?? os.tmpdir()
}

export default function setup() {
  const dir = mkdtempSync(
    path.join(realpathSync.native(os.tmpdir()), 'tanstack-compiler-tests-'),
  )
  const variables = {
    [runDirectoryVariable]: dir,
    TSR_TMP_DIR: path.join(dir, 'generator'),
    NODE_COMPILE_CACHE: path.join(dir, 'node-compile-cache'),
    TSR_COMPILER_VERIFY: process.env.TSR_COMPILER_VERIFY ?? '1',
    TSR_COMPILER_STATS: process.env.TSR_COMPILER_STATS ?? '1',
  }
  const previous = Object.fromEntries(
    Object.keys(variables).map((name) => [name, process.env[name]]),
  )
  Object.assign(process.env, variables)
  // Best effort: workers still running write their compile cache into it
  // (ENOTEMPTY on macOS and Windows); the removal at exit gets the rest
  const remove = () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    } catch {}
  }
  // Stopped workers write their compile cache after the teardown: again at exit
  process.once('exit', remove)
  return () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[name]
      } else {
        process.env[name] = value
      }
    }
    remove()
  }
}
