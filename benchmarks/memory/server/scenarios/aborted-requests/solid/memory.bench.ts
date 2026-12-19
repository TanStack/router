import { test } from 'vitest'
import {
  memoryBenchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { isMemoryInstrumented } from '../../../../turn'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

test('memory', async ({ bench }) => {
  // Collect between warmup batches, never between the 40 aborts in a batch.
  const hooks = memoryBenchHooks(
    isMemoryInstrumented() ? { before: () => global.gc!() } : undefined,
  )
  for (const workload of workloadGroup.workloads) {
    await bench(workload.name, hooks, workload.run).run(memoryBenchOptions)
  }
})
