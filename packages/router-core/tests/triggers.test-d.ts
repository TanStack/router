import { expectTypeOf, test } from 'vitest'
import { any, createTrigger, hover, idle, whileVisible } from '../src/triggers'
import type { Trigger, TriggerGroup } from '../src/triggers'

test('custom factories infer their options from setup', () => {
  const highlighted = createTrigger(({ element, fire, signal }) => {
    expectTypeOf(fire).parameters.toEqualTypeOf<[]>()
    element.addEventListener('highlighted', fire, { signal })
  })
  const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
    const timer = setTimeout(fire, ms)
    return () => clearTimeout(timer)
  })
  expectTypeOf(highlighted).parameters.toEqualTypeOf<[]>()
  expectTypeOf(after).parameters.toEqualTypeOf<[{ ms: number }]>()
  expectTypeOf(any(highlighted(), after({ ms: 100 }))).toExtend<Trigger>()
})

test('groups retain the hosts of every child, including nested groups', () => {
  const interaction = { _t: 'interaction' } as const
  const mixed = any(interaction, idle())
  expectTypeOf(mixed).toExtend<
    TriggerGroup<readonly [typeof interaction, Trigger]>
  >()
  expectTypeOf(any(hover(), mixed)).not.toExtend<Trigger>()
  expectTypeOf(any(hover(), whileVisible(idle()))).toExtend<Trigger>()
  // @ts-expect-error Start-only strategies cannot be gated by Link triggers
  whileVisible(mixed)
  // @ts-expect-error load and never are boundary modes
  any({ _t: 'load' })
  // @ts-expect-error never cannot join a group
  any({ _t: 'never' })
  // @ts-expect-error callbacks aren't descriptors
  any(() => idle())
})
