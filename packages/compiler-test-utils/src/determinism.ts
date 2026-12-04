/**
 * Determinism versus relocation (SPEC G4, J1.5, J4.4, J5.4, §9), compared on
 * what the test observes, never emitted bytes. `expectDeterministic`: runs
 * differing only in incidental order agree. `expectRelocatable`: each root
 * is checked on its own; only a `portable` projection is compared across
 * roots.
 */
import { expect } from 'vitest'

/** A named order of the same items. */
export interface Ordering<T> {
  name: string
  items: Array<T>
}

/** The given order, the reverse, and an interleaving (odd positions first), deduplicated. */
export function reorderings<T>(items: Array<T>): Array<Ordering<T>> {
  const orders: Array<Ordering<T>> = [
    { name: 'given order', items: [...items] },
    { name: 'reversed', items: [...items].reverse() },
    {
      name: 'interleaved',
      items: [
        ...items.filter((_, index) => index % 2 === 1),
        ...items.filter((_, index) => index % 2 === 0),
      ],
    },
  ]
  return orders.filter(
    (order, index) =>
      orders.findIndex(
        (other) =>
          other.items.length === order.items.length &&
          other.items.every((item, position) => item === order.items[position]),
      ) === index,
  )
}

/** `reorderings` of a record's entries (e.g. app files, written in key order). */
export function reorderedRecords<T>(
  record: Record<string, T>,
): Array<Ordering<[string, T]> & { record: Record<string, T> }> {
  return reorderings(Object.entries(record)).map((order) => ({
    ...order,
    record: Object.fromEntries(order.items),
  }))
}

/** Runs `observe` per variant and asserts each projection equals the first one's. */
export async function expectDeterministic<TVariant, TObservation>(
  variants: Array<TVariant>,
  observe: (
    variant: TVariant,
    index: number,
  ) => TObservation | Promise<TObservation>,
  options: { project?: (observation: TObservation) => unknown } = {},
): Promise<Array<TObservation>> {
  const observations: Array<TObservation> = []
  for (const [index, variant] of variants.entries()) {
    observations.push(await observe(variant, index))
  }
  const project = options.project ?? ((observation) => observation)
  const projections = observations.map(project)
  for (const [index, projection] of projections.entries()) {
    expect(projection, `variant ${index} vs variant 0`).toEqual(projections[0])
  }
  return observations
}

/** Runs `observe` at each root, `check`s each, and compares only `portable` projections across roots. */
export async function expectRelocatable<TObservation>(
  roots: Array<string>,
  observe: (root: string) => TObservation | Promise<TObservation>,
  options: {
    check: (observation: TObservation, root: string) => void | Promise<void>
    portable?: (observation: TObservation, root: string) => unknown
  },
): Promise<Array<TObservation>> {
  const observations: Array<TObservation> = []
  for (const root of roots) {
    const observation = await observe(root)
    await options.check(observation, root)
    observations.push(observation)
  }
  if (options.portable) {
    const portable = observations.map((observation, index) =>
      options.portable!(observation, roots[index]!),
    )
    for (const [index, projection] of portable.entries()) {
      expect(projection, `${roots[index]} vs ${roots[0]}`).toEqual(portable[0])
    }
  }
  return observations
}
