export function isMemoryInstrumented() {
  return (
    process.env.CODSPEED_ENV !== undefined &&
    process.env.CODSPEED_RUNNER_MODE === 'memory'
  )
}

// CodSpeed calls beforeEach before its forced GC and measurement marker. End
// the previous warmup's job so WeakRef targets can be released by that GC.
export function endMemoryTurn() {
  return new Promise<void>((resolve) => setImmediate(resolve))
}

const nativeFloorBytes = 512 * 1024
const nativeFloor: Array<ArrayBuffer> = []

/**
 * Holds a constant native block for the whole measured call. CodSpeed flags
 * changes from about 3%, and most peaks are so small that a single V8 heap
 * page (5 KiB of bookkeeping) would reach that. With the block, a peak has to
 * move by at least 16 KiB.
 */
export function withNativeFloor(run: () => Promise<void>) {
  if (!isMemoryInstrumented()) {
    return run
  }

  return async () => {
    nativeFloor.push(new ArrayBuffer(nativeFloorBytes))
    await run()
    nativeFloor.pop()
  }
}

let propertyNames: Record<string, true> | undefined

// V8 keeps all property names in one native table, which doubles once it is
// two thirds full: 512 KiB or 1 MiB in one allocation. Fill it up front, so
// that no benchmark reaches the next size during its measured call.
function growStringTable() {
  if (propertyNames) {
    return
  }

  propertyNames = {}
  for (let index = 0; index < 80_000; index++) {
    propertyNames[`memory-bench-${index}`] = true
  }
}

/**
 * Per-invocation bench hooks. CodSpeed runs them around every warmup
 * invocation and the measured one, outside the measurement marker: the turn
 * ends first, then the workload prepares fresh state before the forced GC.
 */
export function memoryBenchHooks(
  workload: {
    before?: () => Promise<void> | void
    after?: () => Promise<void> | void
  } = {},
) {
  return {
    async beforeEach() {
      if (isMemoryInstrumented()) {
        growStringTable()
        await endMemoryTurn()
      }
      await workload.before?.()
    },
    afterEach: workload.after,
  }
}
