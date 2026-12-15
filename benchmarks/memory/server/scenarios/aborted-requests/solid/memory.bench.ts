import { afterAll, test } from 'vitest'
import {
  memoryBenchHooks,
  memoryBenchOptions,
} from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

afterAll(async () => {
  const { probe } = await import('../../request-churn/probe')
  await probe(workloadGroup.workloads[0]!, 40)
}, 120_000)

test('memory', async ({ bench }) => {
  for (const workload of workloadGroup.workloads) {
    await bench(workload.name, memoryBenchHooks(), workload.run).run(
      memoryBenchOptions,
    )
  }
})
