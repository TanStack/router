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

const budgets = {
  'router-core': {
    local: { warmupTime: 250, time: 1_500 },
    walltime: {
      warmupTime: 500,
      warmupIterations: 10,
      time: 1_500,
      iterations: 30,
    },
  },
  ssr: {
    local: { warmupIterations: 100, time: 10_000 },
    walltime: {
      warmupTime: 1_500,
      warmupIterations: 10,
      time: 3_500,
      iterations: 40,
    },
  },
}

// CodSpeed includes both the Vitest test name and the benchmark label in
// the URI. Only the latter changes when profiling the same work on bare metal.
export function cpuBenchmark(
  suite: keyof typeof budgets,
  name: string,
  run: () => void | Promise<void>,
) {
  const walltime = codspeedRunnerMode() === 'walltime'
  const budget = budgets[suite][walltime ? 'walltime' : 'local']
  return {
    label: walltime ? `${name} [walltime]` : name,
    options: { ...budget, throws: true },
    // CodSpeed awaits only AsyncFunctions. SSR loops return promises, while
    // core callbacks must retain their original sync or async timing window.
    fn: suite === 'ssr' ? async () => run() : run,
  }
}

export function cpuSimulationExecArgv() {
  const mode = codspeedRunnerMode()
  if (mode === 'simulation' || mode === 'instrumentation') {
    // CodSpeed 6.1.1 supplies the compiler and minor-GC flags on Node 26.
    return [
      `--import=${new URL('./finish-gc.mjs', import.meta.url).href}`,
      // Collect garbage only when CodSpeed asks for it, not in the measured call.
      // Its --predictable-gc-schedule sets the young generation to 4 MB, and the
      // growth of the old one to 30%.
      '--no-predictable-gc-schedule',
      '--heap-growing-percent=30',
      '--min-semi-space-size=64',
      '--max-semi-space-size=64',
      '--initial-old-space-size=512',
      // --always-sparkplug skips Node's own functions. Compile them during
      // CodSpeed's seven warmup calls, not in the measured eighth.
      '--invocation-count-for-feedback-allocation=4',
      // V8 returns unused pages from a timer on the event loop. Turn it off, or
      // it can fire while the measured call awaits.
      '--memory-pool-timeout=0',
    ]
  }
  if (mode === 'walltime') {
    // Give hot functions in short-lived, isolated workers time to tier up.
    return ['--invocation-count-for-turbofan=1000']
  }
  return []
}

/**
 * Sets the V8 flags of the workers. It has to run after CodSpeed's plugin, which
 * adds its flags to the end of `execArgv`: V8 uses the last value of a flag.
 */
export function cpuSimulation() {
  return {
    name: 'benchmarks:cpu-simulation',
    enforce: 'post' as const,
    config: () => ({ test: { execArgv: cpuSimulationExecArgv() } }),
  }
}

/**
 * Per-bench lifecycle for apps that a bench prepares and disposes outside
 * timing. Analysis measures one invocation after warmups, so each invocation
 * gets fresh state. Local and walltime runs reuse one app per Tinybench phase.
 */
export function benchLifecycle(hooks: {
  before: () => Promise<void> | void
  after: () => Promise<void> | void
}) {
  return isCodSpeedAnalysis()
    ? { beforeEach: hooks.before, afterEach: hooks.after }
    : { beforeAll: hooks.before, afterAll: hooks.after }
}

/**
 * Lets Node load the built packages, as it does in an app. Vitest's module
 * runner turns every read of an import into a function call. That is up to 42%
 * of the instructions of a React SSR benchmark, but less than 1% for Solid and
 * Vue, whose apps don't need this.
 */
export const nativePackages = { external: [/\/packages\/[^/]+\/dist\//] }
