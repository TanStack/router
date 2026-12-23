'use client'

import * as React from 'react'

import { readPromise } from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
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
  clientMount?: boolean
  element: HTMLDivElement | null
  request?: () => void
  requested?: boolean
  error?: unknown
}

const subscribe = () => () => {}

function createGate(): VisibleGate {
  let resolvePromise!: () => void
  const gate: VisibleGate = {
    element: null,
    p: new Promise<void>((resolve) => {
      resolvePromise = resolve
    }),
    s: () => {
      gate.p.status = 'fulfilled'
      resolvePromise()
    },
  }
  return gate
}

/* @__NO_SIDE_EFFECTS__ */
function HydrationBoundary(props: {
  g: VisibleGate
  latest: { current: InternalHydrateProps }
  children?: React.ReactNode
}) {
  // Above the gate: a replay after `use` suspended can find the gate open and
  // skip `use`, and only `use` leaves the replay's dispatcher, which rejects a
  // hook the first attempt did not reach.
  const { latest } = props
  React.useEffect(() => {
    latest.current.onHydrated?.()
  }, [latest])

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
  const { prefetch, p: preload } = props as InternalHydrateProps
  const preparation = prefetch && '_p' in prefetch
  const start = preparation ? prefetch._p : undefined
  const prefetchStrategy = preparation ? undefined : prefetch
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const [gate, setGate] = React.useState(createGate)
  // A changing snapshot would replace the dehydrated subtree with fallback.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  gate.clientMount = React.useSyncExternalStore(
    subscribe,
    () => gate.clientMount ?? true,
    () => false,
  )
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const latest = React.useRef<InternalHydrateProps>(props)
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const Prepared = React.useRef(preparation ? prefetch._b : undefined).current

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  React.useLayoutEffect(() => {
    if (gate.p.status === 'fulfilled') {
      return
    }
    const { element } = gate
    if (start) {
      const { request, cleanup } = start({
        element,
        latest,
        requested: !!gate.requested,
        resolve: gate.s,
        reject: (error) => setGate({ ...gate, error }),
      })
      // Intersection belongs to the boundary, not this effect connection.
      gate.request = () => {
        gate.requested = true
        request()
        if (gate.clientMount) {
          gate.s()
        }
      }
      return () => {
        gate.request = undefined
        cleanup()
      }
    }
    if (gate.requested) {
      gate.s()
      return
    }
    if (preload) {
      return prefetchStrategy?._s?.({ element, prefetch: preload })
    }
  }, [gate, start, prefetchStrategy, preload])

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  React.useLayoutEffect(() => {
    if (gate.requested || gate.p.status === 'fulfilled') {
      return
    }

    return strategy._s?.({
      element: gate.element,
      prefetch: gate.request ?? gate.s,
    })
  }, [gate, strategy, start, preload])

  if ('error' in gate) {
    throw gate.error
  }

  const content = (
    <React.Suspense fallback={props.fallback}>
      <HydrationBoundary g={gate} latest={latest}>
        {props.children}
      </HydrationBoundary>
    </React.Suspense>
  )
  return (
    <div
      ref={(element) => {
        gate.element = element
        latest.current = props
      }}
    >
      {Prepared ? (
        <Prepared pending={gate.p.status === 'fulfilled' ? undefined : true}>
          {content}
        </Prepared>
      ) : (
        content
      )}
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
    _s: ({ element, prefetch }) => {
      if (!element) {
        prefetch!()
        return
      }

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect()
            prefetch?.()
          }
        },
        { rootMargin, threshold },
      )
      observer.observe(element)
      return () => {
        // disconnect() does not discard entries already queued for delivery.
        prefetch = undefined
        observer.disconnect()
      }
    },
    _h: VisibleHydrate,
  }
}
