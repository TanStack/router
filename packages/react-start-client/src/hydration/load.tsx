'use client'

import * as React from 'react'

import { isServer } from '@tanstack/router-core/isServer'
import {
  load as coreLoad,
  withHydrationRenderer,
} from '@tanstack/start-client-core/hydration'
import { hydrateWhenAttribute } from '@tanstack/start-client-core/hydration/constants'
import { renderServerBoundary } from './renderServerBoundary'
import type { HydrationPrefetchStrategy } from '@tanstack/start-client-core/hydration'
import type { HydrateProps, ReactHydrationStrategy } from '../Hydrate'

function HydratedBoundary(props: {
  markerRef: React.RefObject<HTMLDivElement | null>
  onHydrated?: () => void
  children: React.ReactNode
}) {
  const { markerRef, onHydrated, children } = props
  const didHydrateRef = React.useRef(false)

  React.useEffect(() => {
    if (didHydrateRef.current) return
    didHydrateRef.current = true
    onHydrated?.()
    // From the server HTML of a `when` function, which holds back clicks
    markerRef.current?.removeAttribute(hydrateWhenAttribute)
  }, [markerRef, onHydrated])

  return children as React.JSX.Element
}

export function LoadHydrate(props: HydrateProps): React.JSX.Element {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (isServer ?? typeof window === 'undefined') {
    return renderServerBoundary(props.children, props.fallback ?? null)
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const markerRef = React.useRef<HTMLDivElement | null>(null)

  return (
    <div ref={markerRef} suppressHydrationWarning>
      <React.Suspense fallback={props.fallback ?? null}>
        <HydratedBoundary markerRef={markerRef} onHydrated={props.onHydrated}>
          {props.children}
        </HydratedBoundary>
      </React.Suspense>
    </div>
  )
}

const loadStrategy = /* @__PURE__ */ withHydrationRenderer(
  coreLoad(),
  LoadHydrate,
) as ReactHydrationStrategy<'load', true> & HydrationPrefetchStrategy<'load'>

/* @__NO_SIDE_EFFECTS__ */
export function load(): ReactHydrationStrategy<'load', true> &
  HydrationPrefetchStrategy<'load'> {
  return loadStrategy
}
