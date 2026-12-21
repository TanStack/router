import { test } from 'vitest'
import {
  isolatedBatchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

const workload = workloadGroup.workloads[0]!

test('memory', async ({ bench }) => {
  await bench(workload.name, isolatedBatchHooks(), workload.run).run(
    memoryBenchOptions,
  )
})
