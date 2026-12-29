import { test } from 'vitest'
import { retainedBench } from '#memory-client/bench-utils'
import { workload } from './setup'

await workload.sanity()

test('memory', ({ bench }) => retainedBench(bench, workload))
