'use client'

import * as React from 'react'

import { readPromise } from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import { hydrateWhenAttribute } from '@tanstack/start-client-core/hydration/constants'
import { renderServerBoundary } from './renderServerBoundary'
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
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (isServer ?? typeof window === 'undefined') {
    return renderServerBoundary(props.children, props.fallback)
  }

  const strategy = this as ReactHydrationStrategy<'visible', true>
  const prefetchStrategy = props.prefetch
  const preload = (props as InternalHydrateProps).p
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const markerRef = React.useRef<HTMLDivElement | null>(null)
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const [gate] = React.useState<VisibleGate>(() => {
    let resolvePromise!: () => void
    const nextGate: VisibleGate = {
      p: new Promise<void>((resolve) => {
        resolvePromise = resolve
      }),
      s: () => {
        nextGate.p.status = 'fulfilled'
        resolvePromise()
      },
    }
    return nextGate
  })

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  React.useEffect(() => {
    if (!preload || typeof prefetchStrategy === 'function') {
      return
    }

    return prefetchStrategy?._s?.({
      element: markerRef.current,
      prefetch: preload,
    })
  }, [prefetchStrategy, preload])

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  React.useEffect(() => {
    // From the server HTML of a `when` function, which holds back clicks
    markerRef.current?.removeAttribute(hydrateWhenAttribute)
    if (gate.p.status === 'fulfilled') return

    return strategy._s?.({
      element: markerRef.current,
      gate: gate as never,
    })
  }, [gate, strategy])

  return (
    <div ref={markerRef} suppressHydrationWarning>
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
