import { test } from 'vitest'
import {
  isolatedBatchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

test('memory', async ({ bench }) => {
  for (const workload of workloadGroup.workloads) {
    await bench(workload.name, isolatedBatchHooks(), workload.run).run(
      memoryBenchOptions,
    )
  }
})
