/**
 * Vitest `setupFiles` entry of the compiler test projects. Setup files run
 * once per test file, also when the worker keeps its modules across files
 * (`isolate: false`), so every file gets both:
 *
 * - what a test stubbed and spied on ends with it (`vi.unstubAllEnvs`,
 *   `vi.restoreAllMocks`; Vitest's own `unstubEnvs`/`restoreMocks` run only
 *   before the next test, after the next file's `beforeAll`), but for the
 *   spies of the captures still open (a file's dev server, a concurrent
 *   file's capture), put back at once; and the working directory is the
 *   file's again (a build that timed out in its app's directory leaves it
 *   there);
 * - the process environment is the one the file started with again once
 *   the file's tests ended: tools change it as they run (a dev server sets
 *   `NODE_ENV=development`, as `vite dev` does), so with modules kept across
 *   files a file would see what an earlier file's tools left there;
 * - the run pages of `./browser`, which the file's tests shared, are closed
 *   once its tests ended, after the file's own `afterAll` hooks (they ran
 *   first: hooks after the tests run in reverse order, and this file
 *   registers its hooks first);
 * - a file fails when the compilers it ran used a plan against facts an
 *   invalidation should have dropped (`staleHits`: a dependency the file
 *   events' invalidation missed), or left paths in a stale set that no
 *   rebuild took, counted through the compiler's stats knob
 *   (`TSR_COMPILER_STATS`, on for the run: `./run-directory`). A process
 *   keeps the compilers of earlier files alive (Vite 8 keeps every finished
 *   build's plugins): what the file found at its start is not its own.
 */
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { closeRunPages } from './browser'
import { spyOnPrinting } from './diagnostic-channel'

/** What the live compilers of this process count of stale plans and paths. */
async function staleCounts(): Promise<
  Record<string, { staleHits: number; stalePaths: number }>
> {
  const out: Record<string, { staleHits: number; stalePaths: number }> = {}
  // (no compiler ran in this process: nothing to load)
  if (
    !(globalThis as Record<symbol, unknown>)[
      Symbol.for('tanstack.compiler.stats')
    ]
  ) {
    return out
  }
  const { compilerStats } = await import('@tanstack/router-utils/compiler')
  const bytes = process.env.TSR_COMPILER_STATS_BYTES
  // (counts only: the byte estimates serialise every cache)
  process.env.TSR_COMPILER_STATS_BYTES = '0'
  try {
    for (const [label, counts] of Object.entries(compilerStats())) {
      if ('staleHits' in counts || 'stalePaths' in counts) {
        out[label] = {
          staleHits: counts.staleHits ?? 0,
          stalePaths: counts.stalePaths ?? 0,
        }
      }
    }
  } finally {
    if (bytes === undefined) {
      delete process.env.TSR_COMPILER_STATS_BYTES
    } else {
      process.env.TSR_COMPILER_STATS_BYTES = bytes
    }
  }
  return out
}

let atStart: Awaited<ReturnType<typeof staleCounts>> = {}
beforeAll(async () => {
  atStart = await staleCounts()
})

const cwd = process.cwd()
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  spyOnPrinting()
  process.chdir(cwd)
})

const environment = { ...process.env }
afterAll(async () => {
  try {
    await closeRunPages()
    const grown = Object.entries(await staleCounts()).flatMap(
      ([label, { staleHits, stalePaths }]) => {
        const before = atStart[label] ?? { staleHits: 0, stalePaths: 0 }
        return staleHits > before.staleHits || stalePaths > before.stalePaths
          ? [
              `${label}: ${staleHits - before.staleHits} stale hits, ${stalePaths} stale paths (${before.stalePaths} at the file's start)`,
            ]
          : []
      },
    )
    if (grown.length > 0) {
      throw new Error(
        `The compilers of this file used plans an invalidation should have dropped, or left stale paths no rebuild took:\n${grown.join('\n')}`,
      )
    }
  } finally {
    for (const name of Object.keys(process.env)) {
      if (!(name in environment)) {
        delete process.env[name]
      }
    }
    Object.assign(process.env, environment)
  }
})
