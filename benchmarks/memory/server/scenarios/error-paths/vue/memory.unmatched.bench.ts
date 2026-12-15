import { test } from 'vitest'
import {
  memoryBenchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

const workload = workloadGroup.workloads[3]!
await workload.sanity()

test('memory', async ({ bench }) => {
  await bench(workload.name, memoryBenchHooks(), workload.run).run(
    memoryBenchOptions,
  )
})
