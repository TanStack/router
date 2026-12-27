import { test } from 'vitest'
import {
  gcBeforeWarmupHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

const workload = workloadGroup.workloads[0]!

test('memory', async ({ bench }) => {
  await bench(workload.name, gcBeforeWarmupHooks(), workload.run).run(
    memoryBenchOptions,
  )
})
