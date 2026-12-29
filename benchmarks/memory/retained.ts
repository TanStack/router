import { getHeapCodeStatistics, getHeapStatistics } from 'node:v8'

export interface RetainedWorkload {
  name: string
  /** Opens the app. */
  before?: () => Promise<void> | void
  /** Leaves the app or the last requests open. */
  run: () => Promise<void> | void
  /** Closes what is still open. */
  after?: () => Promise<void> | void
}

type Bench = (
  name: string,
  hooks: {
    beforeEach: () => Promise<void>
    afterEach?: () => Promise<void> | void
  },
  run: () => Promise<void>,
) => { run: (options: object) => Promise<unknown> }

/** The size of all JavaScript objects. Compiled code does not count. */
async function usedHeapSize() {
  // Solid completes a response from a timer, and React keeps a finished request
  // until the event loop has turned.
  for (let turn = 0; turn < 16; turn++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  // Some objects only become free in the next collection. This repeats it until
  // none are left.
  global.gc!({ flavor: 'last-resort' })
  // V8 completes the collection before it returns these statistics.
  const code = getHeapCodeStatistics()
  return (
    getHeapStatistics().used_heap_size -
    code.code_and_metadata_size -
    code.bytecode_and_metadata_size
  )
}

/**
 * Measures the JavaScript heap that is still in use after `run`, including what
 * `before` opened. CodSpeed only sees memory from `malloc`, which V8 does not
 * use for JavaScript objects. The measured part therefore allocates a buffer
 * that is as large as they are.
 */
export async function retainedBench(bench: Bench, workload: RetainedWorkload) {
  let size = 0

  await bench(
    workload.name,
    {
      async beforeEach() {
        const before = await usedHeapSize()
        await workload.before?.()
        await workload.run()
        size = (await usedHeapSize()) - before
      },
      afterEach: workload.after,
    },
    // CodSpeed only awaits the hooks of functions that are declared as `async`.
    async () => {
      Buffer.allocUnsafeSlow(size)
    },
    // Only for local runs: as many calls as with CodSpeed
  ).run({ iterations: 8, time: 0, warmup: false, throws: true })

  console.log(`${workload.name}: ${size} bytes`)
}
