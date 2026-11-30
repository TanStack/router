/**
 * Measurement and debugging aids for the compiler (see "Debugging knobs" in
 * README.md), inert unless their environment variables are set. They run in
 * the bundler's Node process only and never reach a bundle.
 *
 * - `TSR_COMPILER_STATS=1`: process-wide counters of the compiler's work
 *   (`compilerStats()`), plain numbers that retain nothing.
 * - `TSR_COMPILER_NO_CACHE=<list>`: disables caches for an on/off
 *   comparison (`plans`, `facts`, `registry`; `all`). Every
 *   cache stays correct when disabled (each request recomputes).
 */

type CacheKnob = 'plans' | 'facts' | 'registry'

/** Whether `TSR_COMPILER_NO_CACHE` disables a cache (read at cache creation). */
export function cacheDisabled(knob: CacheKnob): boolean {
  const list = process.env.TSR_COMPILER_NO_CACHE
  if (!list) {
    return false
  }
  const names = list.split(',').map((s) => s.trim())
  return names.includes(knob) || names.includes('all')
}

/** What the counters count, all since the process started counting. */
const COUNTERS = {
  /** Compiles' parses of their own module. */
  parses: 0,
  /** Raw-facts parses of another file (its summary and target facts). */
  factsParses: 0,
  /** Raw-facts texts read (a file, a virtual module's load). */
  factsReads: 0,
  /** Raw-facts requests answered from the cache. */
  factsHits: 0,
  /** File texts a file event read. */
  eventReads: 0,
  /** Plans published. */
  plans: 0,
  /** Validated plan hits. */
  planHits: 0,
  /** Plan hits that failed validation on a fact: an invalidation missed it, a defect. */
  staleHits: 0,
  /** Plan hits that failed on a resolution or a route-registry digest, asked again by design. */
  lazyHits: 0,
  /** Resolutions the analysis asked the host's resolver. */
  resolverCalls: 0,
  /** Paths the resolver reported missing for the analysis' resolutions (Rsbuild). */
  missedPaths: 0,
  /** Of the resolver's other file dependencies, the paths whose real path is the file found's: linked paths (Rsbuild). */
  linkedPaths: 0,
  /** `realpath` calls made to find linked paths. */
  realpathCalls: 0,
  /** Module records written (`buildInfo`, webpack family). */
  recordWrites: 0,
  /** Paths a restore asked again (`RecordCheck`: the distinct paths its records name, less the files it holds unbuilt). */
  restorePaths: 0,
  /** Failed resolutions a check asked again (`RecordCheck`). */
  failedAsked: 0,
  /** Paths in the stale sets now. */
  stalePaths: 0,
  /** Compiler caches alive now (`createCompilerCaches`; counted down when collected). */
  liveCaches: 0,
}

export type CompilerCounter = keyof typeof COUNTERS

const KEY = Symbol.for('tanstack.compiler.stats')

/**
 * The process's counters while `TSR_COMPILER_STATS=1` was set when a
 * compiler cache was created; null before. Shared through `globalThis`, so
 * two copies of the package in one process count together.
 */
let active: Record<CompilerCounter, number> | null = null

/** Starts counting when `TSR_COMPILER_STATS=1` (one environment read, where a cache is created). */
export function countFromEnv(): void {
  if (active === null && process.env.TSR_COMPILER_STATS === '1') {
    const g = globalThis as { [KEY]?: Record<CompilerCounter, number> }
    active = g[KEY] ??= { ...COUNTERS }
  }
}

/** Adds `n` to a counter (nothing unless counting). */
export function count(counter: CompilerCounter, n = 1): void {
  if (active !== null) {
    active[counter] += n
  }
}

/** Whether the counters count (a host computes a count only then). */
export function counting(): boolean {
  return active !== null
}

const collected = new FinalizationRegistry<number>(() => {
  count('liveCaches', -1)
})

/** Counts `owner` alive until it is collected. */
export function countLive(owner: object): void {
  if (active !== null) {
    active.liveCaches++
    collected.register(owner, 0)
  }
}

/** The counters now (all zero when nothing counted). */
export function compilerStats(): Readonly<Record<CompilerCounter, number>> {
  const g = globalThis as { [KEY]?: Record<CompilerCounter, number> }
  return { ...(g[KEY] ?? COUNTERS) }
}
