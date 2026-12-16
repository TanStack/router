import * as React from 'react'
import { bindNative, onAbort, sameLeaf } from '@tanstack/router-core/triggers'
import { interaction } from '@tanstack/start-client-core/hydration'
import { hydrateInteractionEventsAttribute } from '@tanstack/start-client-core/hydration/constants'
import type { HydrateTrigger, HydrationPrefetchTrigger } from '../Hydrate'
import type {
  HydrationInteractionEvent,
  HydrationPrefetchStrategy,
  HydrationRuntimeContext,
  HydrationStrategy,
} from '@tanstack/start-client-core/hydration'

type Input = HydrateTrigger | HydrationPrefetchTrigger | HydrationStrategy

export function isTrigger(
  input: Input,
): input is HydrateTrigger | HydrationPrefetchTrigger {
  return 'bind' in input || 'triggers' in input
}

function interactionEvents(strategy: HydrationStrategy) {
  return (
    strategy._a?.()?.[hydrateInteractionEventsAttribute] ??
    'pointerenter focusin pointerdown click'
  )
}

function sameInput(a: Input, b: Input): boolean {
  if (a === b) {
    return true
  }
  if ('triggers' in a || 'triggers' in b) {
    return (
      'triggers' in a &&
      'triggers' in b &&
      a.triggers.length === b.triggers.length &&
      a.triggers.every((child, i) => sameInput(child, b.triggers[i]!))
    )
  }
  if (!('bind' in a)) {
    return (
      !('bind' in b) &&
      a._t === 'interaction' &&
      b._t === 'interaction' &&
      interactionEvents(a) === interactionEvents(b)
    )
  }
  return 'bind' in b && sameLeaf(a, b)
}

export function useStableInput<T extends Input | undefined>(input: T): T {
  const previous = React.useRef(input)
  if (!previous.current || !input || !sameInput(previous.current, input)) {
    previous.current = input
  }
  return previous.current
}

function setup(input: Input, context: HydrationRuntimeContext) {
  const controller = new AbortController()
  const { signal } = controller
  const fire = () => {
    controller.abort()
    ;(context.prefetch ?? context.gate!.resolve)()
  }

  function bind(child: Input) {
    if (signal.aborted || context.gate?.resolved) {
      return
    }
    if ('triggers' in child) {
      child.triggers.forEach(bind)
    } else if ('bind' in child) {
      if (context.element) {
        bindNative(child, { element: context.element, signal, fire })
      }
    } else if (context.prefetch || child._t !== 'interaction') {
      onAbort(
        signal,
        child._s?.(context.prefetch ? { ...context, prefetch: fire } : context),
      )
    }
  }

  try {
    bind(input)
  } catch (error) {
    controller.abort()
    throw error
  }
  return () => controller.abort()
}

export function prefetchStrategy(
  input: HydrationPrefetchTrigger | HydrationPrefetchStrategy,
): HydrationPrefetchStrategy {
  return isTrigger(input) ? { _s: (context) => setup(input, context) } : input
}

export function hydrationStrategy(input: HydrateTrigger | HydrationStrategy): {
  strategy: HydrationStrategy
  subscribe: HydrationStrategy['_s']
} {
  if (!isTrigger(input)) {
    return {
      strategy: input,
      subscribe: input._t === 'interaction' ? undefined : input._s,
    }
  }

  const conditions: Array<() => boolean> = []
  let events: Array<HydrationInteractionEvent> | undefined

  function collect(child: Input) {
    if ('triggers' in child) {
      child.triggers.forEach(collect)
    } else if (!('bind' in child)) {
      if (child._d) {
        conditions.push(child._d)
      }
      if (child._t === 'interaction') {
        events ??= []
        events.push(
          ...(interactionEvents(child).split(
            ' ',
          ) as Array<HydrationInteractionEvent>),
        )
      }
    }
  }

  collect(input)
  return {
    strategy: {
      ...(events ? interaction({ events }) : { _t: 'condition' as const }),
      _d: () => conditions.every((defer) => defer()),
    },
    subscribe: (context) => setup(input, context),
  }
}
