import type { HydrationStrategy } from './types'

const neverType = 'never'

const neverStrategy = {
  _t: neverType,
  _d: () => true,
} as HydrationStrategy<typeof neverType, false>

/* @__NO_SIDE_EFFECTS__ */
export function never(): HydrationStrategy<typeof neverType, false> {
  return neverStrategy
}
