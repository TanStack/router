import * as React from 'react'
import { bindTrigger, sameTrigger } from '@tanstack/router-core/triggers'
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
  if (!('_trigger' in a)) {
    return (
      !('_trigger' in b) &&
      a._t === 'interaction' &&
      b._t === 'interaction' &&
      interactionEvents(a) === interactionEvents(b)
    )
  }
  if (!('_trigger' in b)) {
    return false
  }
  if ('triggers' in a || 'triggers' in b) {
    return (
      'triggers' in a &&
      'triggers' in b &&
      a.triggers.length === b.triggers.length &&
      a.triggers.every((child, i) => sameInput(child, b.triggers[i]!))
    )
  }
  return sameTrigger(a, b)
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
    } else if ('_trigger' in child) {
      if (context.element) {
        bindTrigger(child, { element: context.element, signal, fire })
      }
    } else if (context.prefetch || child._t !== 'interaction') {
      const cleanup = child._s?.(
        context.prefetch ? { ...context, prefetch: fire } : context,
      )
      if (cleanup) {
        // A synchronous setup may have already fired and aborted the group.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        if (signal.aborted) {
          cleanup()
        } else {
          signal.addEventListener('abort', cleanup, { once: true })
        }
      }
    }
  }

  bind(input)
  return () => controller.abort()
}

export function prefetchStrategy(
  input: HydrationPrefetchTrigger | HydrationPrefetchStrategy,
): HydrationPrefetchStrategy {
  return '_trigger' in input
    ? { _s: (context) => setup(input, context) }
    : input
}

export function hydrationStrategy(input: HydrateTrigger | HydrationStrategy): {
  strategy: HydrationStrategy
  subscribe: HydrationStrategy['_s']
} {
  if (!('_trigger' in input)) {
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
    } else if (!('_trigger' in child)) {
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
