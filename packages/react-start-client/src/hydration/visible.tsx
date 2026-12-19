'use client'

import * as React from 'react'

import { readPromise } from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import { prefetchStrategy, useStableInput } from './triggers'
import type {
  HydrationPrefetchStrategy,
  VisibleHydrationOptions,
} from '@tanstack/start-client-core/hydration'
import type {
  HydrateProps,
  InternalHydrateProps,
  ReactHydrationStrategy,
} from '../Hydrate'

type VisibleGate = {
  p: Promise<void> & { status?: string }
  s: () => void
  stopPrefetch?: void | (() => void)
}

/* @__NO_SIDE_EFFECTS__ */
function HydrationBoundary(props: {
  g: VisibleGate
  o?: () => void
  children?: React.ReactNode
}) {
  // Above the gate: a replay after `use` suspended can find the gate open and
  // skip `use`, and only `use` leaves the replay's dispatcher, which rejects a
  // hook the first attempt did not reach.
  const { o } = props
  React.useEffect(() => {
    o?.()
  }, [o])

  readPromise(props.g.p)

  return props.children as React.JSX.Element
}

/* @__NO_SIDE_EFFECTS__ */
export function VisibleHydrate(
  this: ReactHydrationStrategy,
  props: HydrateProps,
): React.JSX.Element {
  const strategy = this as ReactHydrationStrategy<'visible', true>
  const prefetch = useStableInput(
    typeof props.prefetch === 'function' ? undefined : props.prefetch,
  )
  const preload = (props as InternalHydrateProps).p
  const markerRef = React.useRef<HTMLDivElement | null>(null)
  const [gate] = React.useState<VisibleGate>(() => {
    let resolvePromise!: () => void
    const nextGate: VisibleGate = {
      p: new Promise<void>((resolve) => {
        resolvePromise = resolve
      }),
      s: () => {
        nextGate.p.status = 'fulfilled'
        resolvePromise()
        nextGate.stopPrefetch?.()
        nextGate.stopPrefetch = undefined
      },
    }
    if (
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      isServer ??
      typeof window === 'undefined'
    ) {
      nextGate.s()
    }

    return nextGate
  })

  React.useEffect(() => {
    if (!preload || !prefetch || gate.p.status === 'fulfilled') {
      return
    }

    gate.stopPrefetch = prefetchStrategy(prefetch)._s?.({
      element: markerRef.current,
      prefetch: preload,
    })
    return () => {
      gate.stopPrefetch?.()
      gate.stopPrefetch = undefined
    }
  }, [gate, prefetch, preload])

  React.useEffect(() => {
    if (gate.p.status === 'fulfilled') return

    return strategy._s?.({
      element: markerRef.current,
      prefetch: gate.s,
    })
  }, [gate, strategy])

  return (
    <div ref={markerRef}>
      <React.Suspense
        fallback={
          <VisibleFallback marker={markerRef} gate={gate}>
            {props.fallback}
          </VisibleFallback>
        }
      >
        <HydrationBoundary g={gate} o={props.onHydrated}>
          {props.children}
        </HydrationBoundary>
      </React.Suspense>
    </div>
  )
}

function VisibleFallback(props: {
  marker: React.RefObject<HTMLDivElement | null>
  gate: VisibleGate
  children: React.ReactNode
}) {
  // An ancestor update can make React discard the dehydrated subtree.
  // Only then retain its nodes, before React detaches them in the commit.
  const [restore] = React.useState(() => {
    const marker = props.marker.current
    if (!marker || props.gate.p.status === 'fulfilled') {
      return null
    }
    const nodes = Array.from(marker.childNodes)
    return (element: HTMLDivElement | null) =>
      element?.replaceChildren(...nodes)
  })
  return restore ? (
    <div style={{ display: 'contents' }} ref={restore} />
  ) : (
    props.children
  )
}

/* @__NO_SIDE_EFFECTS__ */
export function visible(
  options?: VisibleHydrationOptions,
): ReactHydrationStrategy<'visible', true> &
  HydrationPrefetchStrategy<'visible'> {
  const rootMargin = options?.rootMargin ?? '600px'
  const threshold = options?.threshold ?? 0

  return {
    _t: 'visible',
    _s: ({ element, gate, prefetch }) => {
      const callback = prefetch ?? gate!.resolve

      if (!element) {
        callback()
        return
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries[0]!.isIntersecting) return
          observer.disconnect()
          callback()
        },
        { rootMargin, threshold },
      )
      observer.observe(element)
      return () => observer.disconnect()
    },
    _h: VisibleHydrate,
  }
}
