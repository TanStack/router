import { fileURLToPath } from 'node:url'
import { setFlagsFromString } from 'node:v8'

/** Worker settings, also for local runs. CodSpeed adds its own flags. */
export function memoryConfig(
  side: 'client' | 'server',
  measures: 'retained' | 'peak' = 'retained',
) {
  // This runs in Vitest's main process, whose memory CodSpeed counts as well.
  // Without this flag, V8 also marks garbage while that process is idle, which
  // can be in the middle of a worker's measured call.
  setFlagsFromString('--no-incremental-marking')

  const execArgv = [
    '--expose-gc',
    // Limit variation from GC scheduling and bytecode reclamation; keep a
    // fixed initial old-generation budget.
    '--no-flush-bytecode',
    '--no-incremental-marking',
    '--initial-old-space-size=512',
  ]
  if (measures === 'peak') {
    // With the default Scavenger, the GC bookkeeping malloc'd inside the
    // measured call differed between processes running identical code, so peaks
    // jumped between levels 4-27% apart; --minor-ms (mark-sweep young
    // generation) keeps them within ~2%.
    execArgv.push('--minor-ms')
  } else {
    // Compile Node's own functions during CodSpeed's seven warmup calls, not in
    // the measured eighth.
    execArgv.push('--invocation-count-for-feedback-allocation=4')
  }

  return {
    execArgv,
    setupFiles:
      side === 'client'
        ? [fileURLToPath(new URL('./client/vitest.setup.ts', import.meta.url))]
        : [],
  }
}
