import { benchLifecycle } from '../../cpu-simulation'
import type { test } from 'vitest'
import type { LinkVariant, selectLinks } from '../react/linkVariants'
import type { createScenarioSetup } from './harness'

type AdditionalVariant = Exclude<LinkVariant, 'legacy'>
export type CheckIntent = (container: HTMLElement) => void

export function linkAppPath(variant: LinkVariant) {
  if (variant === 'legacy' || variant === 'legacy-intent') {
    return './dist/app.js'
  }
  const active = variant === 'active' || variant === 'active-intent'
  return `./dist/${active ? 'active' : 'plain'}/app.js`
}

export function verifyVariant(
  variant: LinkVariant,
  selected: ReturnType<typeof selectLinks>,
) {
  if (
    selected.future !== (variant !== 'legacy' && variant !== 'legacy-intent') ||
    selected.active !==
      (variant === 'legacy' ||
        variant === 'legacy-intent' ||
        variant === 'active' ||
        variant === 'active-intent') ||
    selected.intent !== variant.endsWith('intent')
  ) {
    throw new Error(`Unexpected Link configuration for ${variant}`)
  }
  return selected.active
}

export async function checkIntent(variant: LinkVariant): Promise<CheckIntent> {
  const { vi } = await import('vitest')
  return (container) => {
    // A focus followed by blur must schedule and cancel one dwell. Never
    // let the timer fire: a warm route would change subsequent navigations.
    const anchor = container.querySelector('a')!
    const start = vi.spyOn(globalThis, 'setTimeout')
    const stop = vi.spyOn(globalThis, 'clearTimeout')
    try {
      anchor.focus()
      anchor.blur()
      const dwell = start.mock.calls.findIndex(([, delay]) => delay === 50)
      const expected = variant.endsWith('intent')
      if (
        start.mock.calls.filter(([, delay]) => delay === 50).length !==
          Number(expected) ||
        (expected &&
          !stop.mock.calls.some(
            ([timer]) => timer === start.mock.results[dwell]?.value,
          ))
      ) {
        throw new Error(`Unexpected intent dwell for ${variant}`)
      }
    } finally {
      start.mockRestore()
      stop.mockRestore()
    }
  }
}

export function benchLink(
  register: typeof test,
  scenarioName: string,
  setup: (
    variant: AdditionalVariant,
    check: CheckIntent,
  ) => Promise<ReturnType<typeof createScenarioSetup>>,
  workload: {
    ticksPerIteration: number
    benchOptions: { warmupIterations: number; time: number; throws: boolean }
  },
  variant: AdditionalVariant,
) {
  const label =
    variant === 'legacy-intent'
      ? `${scenarioName} legacy intent`
      : `${scenarioName} future ${variant}`
  register(label, async ({ bench }) => {
    const scenario = await setup(variant, await checkIntent(variant))
    await bench(`${label} (react)`, benchLifecycle(scenario), async () => {
      for (let i = 0; i < workload.ticksPerIteration; i++) {
        await scenario.tick()
      }
      await scenario.finishBatch()
    }).run(workload.benchOptions)
  })
}
