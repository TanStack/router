import { test } from 'vitest'
import { cpuBenchmark } from '../cpu-simulation'

export function ssrBench(
  name: string,
  run: () => Promise<void>,
  hooks?: { beforeEach: () => Promise<void> },
) {
  test('ssr', async ({ bench }) => {
    const { label, options, fn } = cpuBenchmark('ssr', name, run)
    await (hooks ? bench(label, hooks, fn) : bench(label, fn)).run(options)
  })
}
