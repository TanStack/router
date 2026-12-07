function codspeedRunnerMode() {
  return process.env.CODSPEED_ENV === undefined
    ? undefined
    : process.env.CODSPEED_RUNNER_MODE
}

/**
 * Whether CodSpeed's simulation or memory instrument drives the run. Both
 * measure one invocation after a few warmup calls instead of sampling.
 */
export function isCodSpeedAnalysis() {
  const mode = codspeedRunnerMode()
  return (
    mode === 'simulation' || mode === 'instrumentation' || mode === 'memory'
  )
}

/**
 * Whether CodSpeed's walltime instrument drives the run (sampling real wall
 * time on Macro Runners with full V8 JIT enabled).
 */
export function isCodSpeedWalltime() {
  return codspeedRunnerMode() === 'walltime'
}

export interface BenchRunOptions {
  warmupTime?: number
  warmupIterations?: number
  time?: number
  iterations?: number
  throws?: boolean
}

const DEFAULT_WALLTIME_OPTIONS: Pick<
  BenchRunOptions,
  'warmupTime' | 'warmupIterations' | 'time' | 'iterations'
> = {
  warmupTime: 1_500,
  warmupIterations: 10,
  time: 3_500,
  iterations: 40,
}

/**
 * Extra V8 flags for CodSpeed `walltime` workers.
 *
 * V8 14.6's default `--invocation-count-for-turbofan=16000` (with Maglev
 * enabled; `3000` applies only when Maglev is disabled) leaves slow SSR
 * benchmark forks stuck at Maglev/Sparkplug across short isolated runs.
 * Lowering the tier-up threshold to `1000` lets hot TanStack Start SSR forks
 * (and most TanStack Router hot paths) reach TurboFan within their walltime
 * warmup windows while keeping V8 GC flags completely production-default.
 */
export const WALLTIME_V8_FLAGS = [
  '--invocation-count-for-turbofan=1000',
] as const

/**
 * Namespace benchmark names in CodSpeed `walltime` mode so `simulation` and
 * `walltime` series for the same `.bench.ts` file never share a CodSpeed URI.
 * Simulation and local runs keep the original baseline name unchanged.
 */
export function benchName(name: string) {
  return isCodSpeedWalltime() ? `${name} [walltime]` : name
}

/**
 * Resolve Tinybench run options for the current runner mode.
 *
 * In CodSpeed `walltime` mode, local 10s/100-warmup defaults are scaled to
 * steady-state budgets sized for TurboFan convergence and stall resilience
 * while preserving non-timing flags such as `throws: true`. In
 * `simulation`/`memory` modes and plain local Vitest runs, `localOptions` is
 * returned unchanged.
 */
export function benchRunOptions<TOptions extends BenchRunOptions>(
  localOptions: TOptions,
  walltimeOverrides?: Partial<BenchRunOptions>,
): TOptions {
  if (!isCodSpeedWalltime()) {
    return localOptions
  }

  return {
    ...localOptions,
    ...DEFAULT_WALLTIME_OPTIONS,
    ...walltimeOverrides,
  }
}

/** Extra worker flags for CodSpeed CPU simulation and walltime benchmarks. */
export function cpuSimulationExecArgv() {
  const mode = codspeedRunnerMode()
  if (mode === 'simulation' || mode === 'instrumentation') {
    // CodSpeed supplies --no-opt (TurboFan) and --predictable-gc-schedule.
    // Keep --no-maglev and --always-sparkplug explicit alongside
    // @codspeed/vitest-plugin@^6.1.1 so functions compile to Sparkplug on first
    // use without late tier-up cliffs.
    // V8 renamed --scavenge-task in Node 20; keep minor GC tied to allocations
    // rather than foreground tasks with --no-minor-gc-task.
    // Fix the initial/minimum old-generation allocation budget to eliminate
    // Major GC cliffs. Note: V8's --predictable-gc-schedule pins semi-space to
    // 4 MB via DEFINE_VALUE_IMPLICATION, so --min/max-semi-space-size flags are
    // intentionally omitted (they are silently overridden); minor GC (Scavenge)
    // remains active from the post-global.gc() baseline.
    return [
      '--no-maglev',
      '--always-sparkplug',
      '--no-minor-gc-task',
      '--initial-old-space-size=512',
    ]
  }
  if (mode === 'walltime') {
    return [...WALLTIME_V8_FLAGS]
  }
  return []
}

/**
 * Per-bench lifecycle for apps that a bench prepares and disposes outside
 * timing. CodSpeed analysis modes (`simulation`/`instrumentation`/`memory`)
 * measure a single invocation after warmups with optimizing JIT disabled, so
 * stateful scenarios must stay on `beforeEach`/`afterEach` to avoid leaking
 * history, cache, or DOM growth across warmups (raise `ticksPerIteration`
 * inside the measured callback if more steady-state amortization is needed).
 * Walltime/Tinybench samples many iterations and reuses one instance per phase.
 */
export function benchLifecycle(hooks: {
  before: () => Promise<void> | void
  after: () => Promise<void> | void
}) {
  return isCodSpeedAnalysis()
    ? { beforeEach: hooks.before, afterEach: hooks.after }
    : { beforeAll: hooks.before, afterAll: hooks.after }
}
