import { isServer } from '@tanstack/router-core/isServer'
import type { Trigger } from '@tanstack/router-core/triggers'

/** @experimental Schedule code warming separately from full route preloading. */
export interface PreloadPlan {
  /** @experimental Import the matched modules without executing loaders. */
  code?: Trigger | false
  /** @experimental Run a full route preload, loading code as needed. */
  data?: Trigger | false
}

type Plan = ReturnType<NonNullable<Trigger['_l']>> | false | undefined

// Spreading targets over a prepared plan or trigger would silently ignore them.
type RawPlan = PreloadPlan & { _p?: never; _l?: never }
type Standalone = { code?: never; data?: never }

function prepare({ data, code }: PreloadPlan): Plan {
  const trigger = data || code
  return trigger && trigger._l?.(data, code)
}

const serverPlan = /* @__PURE__ */ Object.freeze({ _p: undefined })

/** @experimental Prepare a reusable Link plan without starting subscriptions. */
export function preloadPlan(plan: RawPlan): {
  /** Prepared Link description. Short key shared by both bundles. */
  readonly _p: Plan
} {
  return (isServer ?? typeof window === 'undefined')
    ? serverPlan
    : { _p: prepare(plan) }
}

type Prepared = ReturnType<typeof preloadPlan>

export type ReactPreload =
  | RawPlan
  | (Trigger & Standalone & { _p?: never })
  | (Prepared & Standalone & { _l?: never })

export function resolvePlan(value: Trigger | PreloadPlan | Prepared): Plan {
  return '_p' in value
    ? value._p
    : '_l' in value
      ? value._l?.(value, undefined)
      : prepare(value)
}
