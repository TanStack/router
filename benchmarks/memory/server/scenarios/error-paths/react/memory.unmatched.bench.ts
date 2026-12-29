import { test } from 'vitest'
import { retainedBench } from '#memory-server/bench-utils'
import { workloadGroup } from './setup'

await workloadGroup.sanity()

test('memory', ({ bench }) => retainedBench(bench, workloadGroup.workloads[3]!))
