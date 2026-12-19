import { expect, test } from 'vitest'
import { hashLinkCount, ordinaryLinkCount, readers } from './fixture'
import { setup } from './setup'
import { settleHydration } from './settle'

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))

test.each(['react', 'from', 'nearest', 'bound'] as const)(
  'hydrates and re-renders each %s reader once',
  async (workload) => {
    const scenario = setup({ workload, countRenders: true, update: 'render' })
    await scenario.before()
    try {
      const { order, renders } = scenario.snapshot().diagnostics
      expect(order).toEqual(['shell', 'leaf'])
      expect(renders).toBe(readers)
      await scenario.run()
      expect(scenario.snapshot().diagnostics.renders).toBe(2 * readers)
    } finally {
      await scenario.after()
    }
  },
)

for (const workload of ['from', 'nearest', 'bound', 'bound-default'] as const) {
  const changes =
    workload === 'bound-default'
      ? (['team'] as const)
      : (['team', 'loaderDeps', 'sibling'] as const)
  test.each(changes)(
    `${workload}: reuses readers across %s changes`,
    async (update) => {
      const scenario = setup({ workload, update, countRenders: true })
      await scenario.before()
      try {
        expect(scenario.snapshot().diagnostics.renders).toBe(readers)
        await scenario.run()
        const { mounts, renders } = scenario.snapshot().diagnostics
        expect(mounts).toBe(1)
        expect(renders).toBe(
          update === 'team' || (workload === 'nearest' && update === 'sibling')
            ? 2 * readers
            : readers,
        )
      } finally {
        await scenario.after()
      }
    },
  )
}

test.each(['cached', 0, 1, 4] as const)(
  'hydrates a lazy route (%s)',
  async (turns) => {
    for (const shell of [true, false]) {
      const scenario = setup({
        workload: 'split',
        shell,
        turns,
        countRenders: true,
      })
      await scenario.before()
      try {
        await scenario.run()
        const { diagnostics } = scenario.snapshot()
        expect(diagnostics.shell).toBe(true)
        if (turns === 'cached') {
          expect(diagnostics.order.slice(0, 3)).toEqual([
            'import',
            'release',
            'cached',
          ])
        }
        if (shell) {
          expect(diagnostics.mounted).toBe(false)
          expect(diagnostics.renders).toBe(0)
          expect(diagnostics.order.at(-1)).toBe('shell')
        } else {
          expect(diagnostics.chunkReady).toBe(true)
          expect(diagnostics.renders).toBe(readers)
          expect(diagnostics.order).toEqual(
            expect.arrayContaining(['import', 'release', 'shell']),
          )
          expect(diagnostics.order.at(-1)).toBe('leaf')
        }
      } finally {
        await scenario.after()
      }
    }
  },
)

test('restores data and context into fresh DOMs and includes follow-up renders', async () => {
  const scenario = setup({ countRenders: true })
  const schedulerTasks = new Set<number>()
  for (let iteration = 0; iteration < 3; iteration++) {
    await scenario.before()
    try {
      expect(scenario.snapshot().diagnostics.mounted).toBe(false)
      expect(scenario.snapshot().matches).toBeUndefined()
      await scenario.run()
      schedulerTasks.add(scenario.schedulerTasks())
      const completed = scenario.snapshot()
      // Supports both main's extra Link update and the optimized snapshot.
      expect([ordinaryLinkCount, ordinaryLinkCount * 2]).toContain(
        completed.diagnostics.ordinaryRenders,
      )
      expect(completed.diagnostics.hashRenders).toBeGreaterThanOrEqual(
        hashLinkCount + hashLinkCount / 2,
      )
      for (let index = 0; index < 4; index++) {
        await turn()
      }
      expect(scenario.snapshot()).toEqual(completed)
      await expect(scenario.run()).rejects.toThrow('newly prepared sample')
    } finally {
      await scenario.after()
    }
  }
  // React yields on its pinned clock, never on wall time spent hydrating.
  expect(schedulerTasks.size).toBe(1)
})

test('rejects an empty measurement and still releases its sample', async () => {
  const scenario = setup()
  await scenario.before()
  await expect(scenario.after()).rejects.toThrow(
    'Hydration sample was not completed',
  )
  await scenario.before()
  try {
    await scenario.run()
  } finally {
    await scenario.after()
  }
})

test('waits for a commit and scheduler work lasting more than 100 turns', async () => {
  let committed = false
  const commit = (async () => {
    for (let index = 0; index < 150; index++) {
      await turn()
    }
    committed = true
  })()
  let remainingCallbacks = 150
  await settleHydration(
    commit,
    () => {
      expect(committed).toBe(true)
      return remainingCallbacks-- <= 0
    },
    () => 'delayed commit',
  )
  expect(remainingCallbacks).toBeLessThan(0)
})

test('retains a watchdog for a commit that never completes', async () => {
  await expect(
    settleHydration(
      new Promise<void>(() => {}),
      () => true,
      () => 'commit pending',
      10,
    ),
  ).rejects.toThrow('Hydration did not settle within 10ms: commit pending')
})

test('retains a watchdog when scheduler work never becomes idle', async () => {
  await expect(
    settleHydration(
      Promise.resolve(),
      () => false,
      () => 'callbacks pending',
      10,
    ),
  ).rejects.toThrow('Hydration did not settle within 10ms: callbacks pending')
})
