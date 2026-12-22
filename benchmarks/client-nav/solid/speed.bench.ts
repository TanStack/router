import { test } from 'vitest'
import { benchLifecycle } from '../../cpu-simulation'
import { ticksPerIteration } from '../baseline-setup'
import { setup } from './setup'

test('client-nav', async ({ bench }) => {
  const scenario = setup()

  await bench(
    'client-side navigation loop (solid)',
    benchLifecycle(scenario),
    async () => {
      for (let i = 0; i < ticksPerIteration; i++) {
        await scenario.tick()
      }
      await scenario.finishBatch()
    },
  ).run({
    warmupIterations: 100,
    time: 10_000,
    throws: true,
  })
})
