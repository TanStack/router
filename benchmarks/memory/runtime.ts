import { fileURLToPath } from 'node:url'
import { setFlagsFromString } from 'node:v8'
import { isMemoryInstrumented } from './turn'

/** Worker settings for the CodSpeed memory instrument. */
export function memoryExecArgv() {
  if (!isMemoryInstrumented()) {
    return []
  }

  // CodSpeed 6.1.1 supplies --no-maglev and --no-minor-gc-task on Node 26.
  // Limit variation from GC scheduling and bytecode reclamation; keep a
  // fixed initial old-generation budget. With the default Scavenger, the GC
  // bookkeeping malloc'd inside the measured call differed between processes
  // running identical code, so peaks jumped between levels 4-27% apart;
  // --minor-ms (mark-sweep young generation) keeps identical code within ~2%.
  return [
    '--minor-ms',
    '--no-flush-bytecode',
    '--no-incremental-marking',
    '--initial-old-space-size=512',
  ]
}

export function memoryConfig(side: 'client' | 'server') {
  const execArgv = memoryExecArgv()

  if (isMemoryInstrumented()) {
    // This runs in Vitest's main process, which CodSpeed counts as well. Once
    // it is idle, V8 would start an incremental collection there, and its
    // 260-780 KiB of marking memory can land inside a worker's measured call.
    setFlagsFromString('--no-incremental-marking')
  }

  return {
    execArgv,
    setupFiles:
      side === 'client'
        ? [fileURLToPath(new URL('./client/vitest.setup.ts', import.meta.url))]
        : [],
  }
}
