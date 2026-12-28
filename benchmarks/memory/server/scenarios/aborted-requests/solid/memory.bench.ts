import { test } from 'vitest'
import {
  isolatedBatchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

test('memory', async ({ bench }) => {
  const hooks = isolatedBatchHooks()
  for (const workload of workloadGroup.workloads) {
    await bench(workload.name, hooks, workload.run).run(memoryBenchOptions)
  }
})
