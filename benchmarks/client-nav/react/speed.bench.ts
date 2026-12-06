import { test } from 'vitest'
import { benchLifecycle, benchRunOptions } from '../../cpu-simulation'
import { setup } from './setup'

test('client-nav', async ({ bench }) => {
  const scenario = setup()

  await bench(
    'client-side navigation loop (react)',
    benchLifecycle(scenario),
    async () => {
      for (let i = 0; i < 10; i++) {
        await scenario.tick()
      }
      await scenario.finishBatch()
    },
  ).run(
    benchRunOptions({
      warmupIterations: 100,
      time: 10_000,
      throws: true,
    }),
  )
})
