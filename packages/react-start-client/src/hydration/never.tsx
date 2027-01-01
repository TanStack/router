'use client'

import * as React from 'react'

import { readPromise, useHydrated } from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import {
  never as coreNever,
  withHydrationRenderer,
} from '@tanstack/start-client-core/hydration'
import {
  hydrateCopyAttribute,
  hydrateIdAttribute,
  hydrateWhenAttribute,
} from '@tanstack/start-client-core/hydration/constants'
import {
  getFallbackHtml,
  saveFallbackHtml,
} from '@tanstack/start-client-core/hydration/runtime'
import { LoadHydrate } from './load'
import type {
  HydrateProps,
  InternalHydrateProps,
  ReactHydrationStrategy,
} from '../Hydrate'

const neverType = 'never'
const neverPromise = new Promise<void>(() => {})

function NeverGate(props: { children: React.ReactNode }) {
  if (
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    isServer ??
    typeof window === 'undefined'
  ) {
    return props.children as React.JSX.Element
  }

  readPromise(neverPromise)

  return props.children as React.JSX.Element
}

export function NeverHydrate(props: HydrateProps): React.JSX.Element {
  const internalProps = props as InternalHydrateProps
  // Only the first snapshot distinguishes a fresh mount from server HTML.
  const [clientMount] = React.useState(useHydrated())
  const reactId = React.useId()
  const id = internalProps.h ? `${internalProps.h}${reactId}` : reactId
  const markerRef = React.useCallback(
    (element: HTMLDivElement | null) => {
      if (element) {
        // The server HTML of a `when` function says `dynamic`
        element.setAttribute(hydrateWhenAttribute, neverType)
        saveFallbackHtml(id, element)
      }
    },
    [id],
  )

  if (clientMount) {
    return LoadHydrate(props)
  }

  const html = getFallbackHtml(id)
  const fallback = html ? (
    <div
      {...{ [hydrateCopyAttribute]: '' }}
      style={{ display: 'contents' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    (props.fallback ?? null)
  )

  return (
    <div
      ref={markerRef}
      suppressHydrationWarning
      {...{
        [hydrateIdAttribute]: id,
        [hydrateWhenAttribute]: neverType,
      }}
    >
      <React.Suspense fallback={fallback}>
        <NeverGate>{props.children}</NeverGate>
      </React.Suspense>
    </div>
  )
}

/* @__NO_SIDE_EFFECTS__ */
export function never(): ReactHydrationStrategy<'never', false> {
  return /* @__PURE__ */ withHydrationRenderer(coreNever(), NeverHydrate)
}
