import { test } from 'vitest'
import { cpuBenchmark } from '../cpu-simulation'
import type { BenchOptions } from 'vitest'

export function ssrBench(
  name: string,
  run: () => void | Promise<void>,
  hooks?: Pick<BenchOptions, 'beforeEach' | 'afterEach'>,
) {
  test('ssr', async ({ bench }) => {
    const { label, options, fn } = cpuBenchmark('ssr', name, run)
    await (hooks ? bench(label, hooks, fn) : bench(label, fn)).run(options)
  })
}
