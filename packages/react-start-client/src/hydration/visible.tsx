'use client'

import * as React from 'react'

import { reactUse } from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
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
  p: Promise<void>
  r: boolean
  s: () => void
  // The boundary committed with its server HTML still dehydrated.
  d?: boolean
  // The boundary already suspended on the closed gate.
  a?: boolean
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

  if (!props.g.r) {
    // After the boundary suspended once and was left dehydrated, React only
    // renders it again before the gate opens when an update from outside
    // (context, props) or an event needs it hydrated. Suspending again would
    // make React discard the server HTML and show the fallback, so hydrate now.
    if (props.g.d && props.g.a) {
      props.g.s()
      return props.children as React.JSX.Element
    }

    props.g.a = true

    if (!reactUse) {
      throw props.g.p
    }

    reactUse(props.g.p)
  }

  return props.children as React.JSX.Element
}

/* @__NO_SIDE_EFFECTS__ */
export function VisibleHydrate(
  this: ReactHydrationStrategy,
  props: HydrateProps,
): React.JSX.Element {
  const strategy = this as ReactHydrationStrategy<'visible', true>
  const prefetchStrategy = props.prefetch
  const preload = (props as InternalHydrateProps).p
  const markerRef = React.useRef<HTMLDivElement | null>(null)
  const [gate] = React.useState<VisibleGate>(() => {
    let resolvePromise!: () => void
    const nextGate: VisibleGate = {
      p: new Promise<void>((resolve) => {
        resolvePromise = resolve
      }),
      r: false,
      s: () => {
        nextGate.r = true
        resolvePromise()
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
    if (!preload || typeof prefetchStrategy === 'function') {
      return
    }

    return prefetchStrategy?._s?.({
      element: markerRef.current,
      prefetch: preload,
    })
  }, [prefetchStrategy, preload])

  React.useEffect(() => {
    if (gate.r) return

    // React keeps a dehydrated Suspense boundary's `<!--$-->` comment in place.
    gate.d = markerRef.current?.firstChild?.nodeType === 8

    return strategy._s?.({
      element: markerRef.current,
      gate: gate as never,
    })
  }, [gate, strategy])

  return (
    <div ref={markerRef}>
      <React.Suspense fallback={props.fallback}>
        <HydrationBoundary g={gate} o={props.onHydrated}>
          {props.children}
        </HydrationBoundary>
      </React.Suspense>
    </div>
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
    _s: ({ element, gate, prefetch }) => {
      const callback = prefetch || (gate as never as VisibleGate).s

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
