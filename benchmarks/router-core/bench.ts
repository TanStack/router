import { test } from 'vitest'
import { cpuBenchmark } from '../cpu-simulation'

export function coreBench(name: string, run: () => undefined) {
  test(name, async ({ bench }) => {
    const { label, options, fn } = cpuBenchmark('router-core', name, run)
    await bench(label, fn).run(options)
  })
}
