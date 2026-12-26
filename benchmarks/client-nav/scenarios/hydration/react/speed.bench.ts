import { test } from 'vitest'
import { setup, setupUpdates, updateSamples } from './setup'

test('client-hydration', async ({ bench }) => {
  const scenario = setup()

  await bench(
    'hydrate restored route state and mixed Links (react)',
    { beforeEach: scenario.before, afterEach: scenario.after },
    async () => {
      await scenario.run()
    },
  ).run({
    time: 5000,
    warmupTime: 1000,
    warmupIterations: 20,
    throws: true,
  })
})

function matchBench(name: string, options: Parameters<typeof setup>[0]) {
  const update = options?.update
  const label = update ? `${name} (${updateSamples} fresh documents)` : name
  test(`react-match: ${label}`, async ({ bench }) => {
    const scenario = update
      ? setupUpdates({ ...options, update })
      : setup(options)
    await bench(
      label,
      { beforeEach: scenario.before, afterEach: scenario.after },
      async () => {
        await scenario.run()
      },
    ).run({ warmupIterations: 5, iterations: 30, time: 500, throws: true })
  })
}

matchBench('hydrate React only', { workload: 'react' })
matchBench('hydrate useMatch bound without options', {
  workload: 'bound-default',
})
matchBench('render React only', { workload: 'react', update: 'render' })
for (const workload of ['from', 'nearest', 'bound'] as const) {
  matchBench(`hydrate useMatch ${workload}`, { workload })
  matchBench(`render useMatch ${workload}`, { workload, update: 'render' })
  if (workload !== 'bound') {
    for (const update of ['loaderDeps', 'sibling'] as const) {
      matchBench(`update useMatch ${workload} on ${update}`, {
        workload,
        update,
      })
    }
  }
}
matchBench('hydrate lazy route through shell commit', {
  workload: 'split',
  shell: true,
})
matchBench('hydrate lazy route through leaf commit', { workload: 'split' })
