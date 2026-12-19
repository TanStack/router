import { test } from 'vitest'
import { setup } from './setup'

const walltime = process.env.CODSPEED_RUNNER_MODE === 'walltime'
for (const name of ['StartClient', 'RouterProvider', 'RouterClient']) {
  for (const endpoint of ['shell', 'settled']) {
    test(`react19-entry ${name} ${endpoint}`, async ({ bench }) => {
      const scenario = setup(name, endpoint)
      const label =
        endpoint === 'shell'
          ? 'first handled shell click'
          : 'both clicks, effects and idle scheduler'
      await bench(
        `${name}: ${label}${walltime ? ' [walltime]' : ''}`,
        { beforeEach: scenario.before, afterEach: scenario.after },
        async () => {
          await scenario.run()
        },
      ).run({
        time: 3000,
        warmupTime: 750,
        warmupIterations: 20,
        iterations: 50,
        throws: true,
      })
    })
  }
}
