import { test } from 'vitest'
import { cpuBenchmark } from '../cpu-simulation'

export function ssrBench(name: string, run: () => Promise<void>) {
  test('ssr', async ({ bench }) => {
    const { label, options, fn } = cpuBenchmark('ssr', name, run)
    await bench(label, fn).run(options)
  })
}
