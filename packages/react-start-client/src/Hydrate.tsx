'use client'

import * as React from 'react'

import { isServer } from '@tanstack/router-core/isServer'
import type { Trigger, TriggerGroup } from '@tanstack/router-core/triggers'
import type {
  HydrationPrefetchContext as CoreHydrationPrefetchContext,
  HydrationStrategy as CoreHydrationStrategy,
  HydrationPrefetchStrategy,
  HydrationPrefetchWaitReason,
  HydrationPrefetchWhen,
  HydrationWhen,
} from '@tanstack/start-client-core/hydration'

export type {
  HydrationInteractionEvent,
  HydrationInteractionEvents,
  HydrationPrefetchStrategy,
  HydrationPrefetchWaitReason,
  HydrationWhen,
} from '@tanstack/start-client-core/hydration'

export type ReactHydrationStrategy<
  TWhen extends HydrationWhen = HydrationWhen,
  TCanPrefetch extends boolean = boolean,
> = CoreHydrationStrategy<TWhen, TCanPrefetch> & {
  _h: (this: ReactHydrationStrategy, props: HydrateProps) => React.JSX.Element
}

export type HydrationStrategy<
  TWhen extends HydrationWhen = HydrationWhen,
  TCanPrefetch extends boolean = boolean,
> = ReactHydrationStrategy<TWhen, TCanPrefetch>

type ComposedTrigger<T> =
  | Trigger
  | TriggerGroup<ReadonlyArray<T | ComposedTrigger<T>>>

/** @experimental Shared triggers and groups of compatible Start strategies. */
export type HydrateTrigger = ComposedTrigger<
  ReactHydrationStrategy<Exclude<HydrationWhen, 'never' | 'load' | 'dynamic'>>
>

/** @experimental Shared triggers and groups of prefetch-capable strategies. */
export type HydrationPrefetchTrigger = ComposedTrigger<
  HydrationPrefetchStrategy<Exclude<HydrationPrefetchWhen, 'load'>>
>

export type HydrationPrefetchContext = Omit<
  CoreHydrationPrefetchContext,
  'waitFor'
> & {
  /** Wait for a Start strategy or, experimentally, a shared trigger. */
  waitFor: {
    (strategy: HydrationPrefetchStrategy): Promise<HydrationPrefetchWaitReason>
    /** @experimental */
    (trigger: HydrationPrefetchTrigger): Promise<HydrationPrefetchWaitReason>
  }
}

export type HydrationPrefetchFunction = (
  context: HydrationPrefetchContext,
) => void | Promise<void>

/** @experimental Use onTrigger to attach the shared trigger renderer. */
export type TriggerHydrationStrategy = {
  /** Trigger input; short like the other hydration strategy keys. */
  _i: HydrateTrigger
  _h: (props: HydrateProps) => React.JSX.Element
}

export type HydrateWhen =
  | ReactHydrationStrategy
  | (() => ReactHydrationStrategy)
  | TriggerHydrationStrategy

type HydrateCommonOptions = {
  /** Use a TanStack Start strategy, selector, or experimental `onTrigger(...)`. */
  when: HydrateWhen
  fallback?: React.ReactNode
  onHydrated?: () => void
}

export type HydrateOptions =
  | (HydrateCommonOptions & {
      prefetch?: never
      split?: boolean
    })
  | (HydrateCommonOptions & {
      prefetch: HydrationPrefetchStrategy
      split?: true
    })
  | (HydrateCommonOptions & {
      /** @experimental Prefetch the split boundary on a shared trigger. */
      prefetch: HydrationPrefetchTrigger
      split?: true
    })
  | (HydrateCommonOptions & {
      prefetch: HydrationPrefetchFunction
      split?: boolean
    })

export type HydrateProps = HydrateOptions & {
  children: React.ReactNode
}

export type InternalHydrateProps = HydrateProps & {
  h?: string
  p?: () => Promise<void>
}

const dynamicType = 'dynamic'
const hydrateIdAttribute = 'data-ts-hydrate-id'
const hydrateWhenAttribute = 'data-ts-hydrate-when'

/* @__NO_SIDE_EFFECTS__ */
function ServerDynamicHydrate(props: HydrateProps): React.JSX.Element {
  const internalProps = props as InternalHydrateProps
  const reactId = React.useId()
  const id = internalProps.h ? `${internalProps.h}${reactId}` : reactId

  return (
    <div
      {...{
        [hydrateIdAttribute]: id,
        [hydrateWhenAttribute]: dynamicType,
      }}
    >
      <React.Suspense fallback={props.fallback ?? null}>
        {props.children}
      </React.Suspense>
    </div>
  )
}

/* @__NO_SIDE_EFFECTS__ */
export function Hydrate(props: HydrateProps): React.JSX.Element {
  if (
    typeof props.when === 'function' &&
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    (isServer ?? typeof window === 'undefined')
  ) {
    return <ServerDynamicHydrate {...props} />
  }

  return (typeof props.when === 'function' ? props.when() : props.when)._h(
    props,
  )
}
