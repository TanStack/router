'use client'

import * as React from 'react'

import {
  readPromise,
  useHydrated,
  useLayoutEffect,
} from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import {
  hydrateIdAttribute,
  hydrateWhenAttribute,
} from '@tanstack/start-client-core/hydration/constants'
import {
  createGate,
  getFallbackHtml,
  onGateResolve,
  releaseGate,
  retainGate,
  runHydrationStrategyCleanup,
  saveFallbackHtml,
} from '@tanstack/start-client-core/hydration/runtime'
import { listenForDelegatedHydrationIntent } from '@tanstack/start-client-core/hydration'
import type {
  HydrationRuntimeContext,
  HydrationStrategy,
  HydrationWhen,
} from '@tanstack/start-client-core/hydration'
import type { HydrationGateRecord } from '@tanstack/start-client-core/hydration/runtime'
import type { InternalHydrateProps } from './Hydrate'

type Gate = HydrationGateRecord & { promise: Promise<void> }

const dynamicType = 'dynamic'

function shouldDeferHydration(strategy: HydrationStrategy) {
  return strategy._d ? strategy._d() : strategy._t !== 'load'
}

function useLatest<T>(value: T) {
  const ref = React.useRef(value)
  // An existing trigger must not observe props from a suspended render.
  useLayoutEffect(() => {
    ref.current = value
  }, [value])
  return ref
}

function useHydrationGate(props: InternalHydrateProps, id: string) {
  const when = props.when
  const isDynamicHydrate = typeof when === 'function'
  const dynamicHydrateStrategyRef = React.useRef<HydrationStrategy | undefined>(
    undefined,
  )
  if (isDynamicHydrate) {
    dynamicHydrateStrategyRef.current ??= when()
  }
  const hydrateStrategy = isDynamicHydrate
    ? dynamicHydrateStrategyRef.current!
    : when
  const markerHydrateType: HydrationWhen = isDynamicHydrate
    ? dynamicType
    : hydrateStrategy._t!
  const [prefetchError, setPrefetchError] = React.useState<{ error: unknown }>()
  const latestRef = useLatest(props)
  const { prefetch } = props
  const preparing = prefetch && '_p' in prefetch
  const start = preparing ? prefetch._p : undefined
  const gateRef = React.useRef<HydrationGateRecord | undefined>(undefined)
  const markerElementRef = React.useRef<HTMLDivElement | null>(null)
  const didPrefetchRef = React.useRef(false)
  // Intent belongs to the boundary; prefetch work belongs to one connection.
  const requestedRef = React.useRef(false)
  // Keep the subtree shape stable if preparation is later added or removed.
  const shouldPreserveServerHTML = React.useRef(!useHydrated()).current
  const Prepared = React.useRef(
    shouldPreserveServerHTML &&
      preparing &&
      hydrateStrategy._t !== 'interaction'
      ? prefetch._b
      : undefined,
  ).current

  const defer =
    shouldPreserveServerHTML &&
    !gateRef.current?.resolved &&
    shouldDeferHydration(hydrateStrategy)

  if (!gateRef.current) {
    gateRef.current = createGate(id, hydrateStrategy._t!)

    // Only fresh client mounts and immediately ready boundaries can open
    // during render. Later condition changes must commit before firing.
    if (
      hydrateStrategy._t !== 'never' &&
      (!shouldPreserveServerHTML || (!defer && !start))
    ) {
      gateRef.current.resolve()
    }
  }

  gateRef.current.when = hydrateStrategy._t!

  const markerRef = React.useCallback(
    (element: HTMLDivElement | null) => {
      markerElementRef.current = element
      if (element) {
        if (hydrateStrategy._t === 'never' && !shouldPreserveServerHTML) {
          element.replaceChildren()
        }
        saveFallbackHtml(id, element)
      }
    },
    [hydrateStrategy._t, id, shouldPreserveServerHTML],
  )

  useLayoutEffect(() => {
    const gate = gateRef.current!
    if (gate.resolved && requestedRef.current) {
      return
    }
    const resolve = gate.resolve
    const preparation = start?.({
      element: markerElementRef.current,
      latest: latestRef,
      requested: requestedRef.current || gate.resolved,
      resolve: () => {
        requestedRef.current = true
        resolve()
      },
      reject: (error) => setPrefetchError({ error }),
    })
    gate.resolve = () => {
      requestedRef.current = true
      if (preparation) {
        preparation.request()
      } else {
        resolve()
      }
    }
    if (!preparation && (requestedRef.current || gate.resolved)) {
      gate.resolve()
    }
    return () => {
      gate.resolve = resolve
      preparation?.cleanup()
    }
  }, [start, latestRef])

  // Consume captured intent after installing preparation but before arming
  // listeners whose cleanup would discard intent for nested boundaries.
  useLayoutEffect(() => {
    const gate = retainGate(gateRef.current!)
    // React 18 doesn't rerun the marker ref on reconnect.
    if (markerElementRef.current) {
      saveFallbackHtml(gate.id, markerElementRef.current)
    }
    return () => releaseGate(gate)
  }, [])

  React.useEffect(() => {
    const { prefetch: strategy, p: preload } = latestRef.current
    if (!strategy || '_p' in strategy || !preload || didPrefetchRef.current) {
      return
    }

    return runHydrationStrategyCleanup(
      strategy._s?.({
        element: markerElementRef.current,
        prefetch: () => {
          if (!didPrefetchRef.current) {
            didPrefetchRef.current = true
            void preload()
          }
        },
      }),
    )
  }, [preparing, latestRef])

  useLayoutEffect(() => {
    const gate = gateRef.current!
    const { current: requested } = requestedRef
    if (gate.resolved || hydrateStrategy._t === 'never') {
      return
    }
    // Interaction still needs to intercept clicks until preparation finishes.
    if (requested && hydrateStrategy._t !== 'interaction') {
      return
    }
    if (!defer) {
      gate.resolve()
      return
    }

    const cleanups: Array<() => void> = []
    let removeResolveListener = () => {}
    let disposed = false

    const cleanup = () => {
      if (disposed) return
      disposed = true
      removeResolveListener()
      cleanups.forEach((fn) => fn())
    }

    const addCleanup = (fn: void | (() => void)) => {
      if (!fn) return
      if (disposed || gate.resolved) {
        fn()
        return
      }
      cleanups.push(fn)
    }

    removeResolveListener = onGateResolve(gate, cleanup)

    const context: HydrationRuntimeContext = {
      element: markerElementRef.current,
      gate,
    }
    addCleanup(runHydrationStrategyCleanup(hydrateStrategy._s?.(context)))

    if (!requestedRef.current && hydrateStrategy._t !== 'interaction') {
      addCleanup(
        runHydrationStrategyCleanup(
          markerElementRef.current
            ? listenForDelegatedHydrationIntent(
                markerElementRef.current,
                context,
              )
            : undefined,
        ),
      )
    }

    return cleanup
  }, [hydrateStrategy, defer, start])

  return {
    gate: gateRef.current,
    markerRef,
    markerElementRef,
    hydrateStrategy,
    markerHydrateType,
    prefetchError,
    Prepared,
    latestRef,
    pending: !gateRef.current.resolved ? requestedRef.current : undefined,
    shouldPreserveServerHTML,
  }
}

function HydrationGate(props: { gate: Gate; children: React.ReactNode }) {
  readPromise(props.gate.promise)

  return props.children as React.JSX.Element
}

function HydratedBoundary(props: {
  id: string
  onHydrated?: () => void
  onStrategyHydrated?: (id: string) => void
  children: React.ReactNode
}) {
  const { id, onHydrated, onStrategyHydrated } = props
  const didHydrateRef = React.useRef(false)

  React.useEffect(() => {
    if (didHydrateRef.current) return
    didHydrateRef.current = true
    onHydrated?.()
    onStrategyHydrated?.(id)
  }, [id, onHydrated, onStrategyHydrated])

  return props.children as React.JSX.Element
}

export function GenericHydrate(
  this: HydrationStrategy,
  props: InternalHydrateProps,
): React.JSX.Element {
  const id = (props.h ?? '') + React.useId()
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (isServer ?? typeof window === 'undefined') {
    return (
      <div
        {...{
          [hydrateIdAttribute]: id,
          [hydrateWhenAttribute]: this._t,
          ...this._a?.(),
        }}
      >
        <React.Suspense fallback={null}>{props.children}</React.Suspense>
      </div>
    )
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const state = useHydrationGate(props, id)
  const {
    gate,
    hydrateStrategy,
    markerHydrateType,
    markerElementRef,
    markerRef,
    prefetchError,
    Prepared,
    latestRef,
    pending,
    shouldPreserveServerHTML,
  } = state
  if (prefetchError) {
    throw prefetchError.error
  }

  const fallback = shouldPreserveServerHTML
    ? (() => {
        const html = getFallbackHtml(gate.id)
        return html ? (
          <div
            ref={(element) => {
              gate.fallbackRoot = element
            }}
            style={{ display: 'contents' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : null
      })()
    : (props.fallback ?? null)
  const markerAttributes =
    markerHydrateType === dynamicType ? undefined : hydrateStrategy._a?.()

  const hydrateType = hydrateStrategy._t!

  if (hydrateType === 'never' && !shouldPreserveServerHTML) {
    return (
      <div
        ref={markerRef}
        {...{
          [hydrateIdAttribute]: gate.id,
          [hydrateWhenAttribute]: markerHydrateType,
          ...markerAttributes,
        }}
      >
        {props.fallback ?? null}
      </div>
    )
  }

  const content = (
    <React.Suspense fallback={fallback}>
      <HydrationGate gate={gate}>
        <HydratedBoundary
          id={gate.id}
          onHydrated={() => latestRef.current.onHydrated?.()}
          onStrategyHydrated={(id) => {
            markerElementRef.current?.removeAttribute(hydrateWhenAttribute)
            hydrateStrategy._o?.(id)
          }}
        >
          {props.children}
        </HydratedBoundary>
      </HydrationGate>
    </React.Suspense>
  )

  return (
    <div
      ref={markerRef}
      {...{
        [hydrateIdAttribute]: gate.id,
        [hydrateWhenAttribute]: markerHydrateType,
        ...markerAttributes,
      }}
    >
      {Prepared ? <Prepared pending={pending}>{content}</Prepared> : content}
    </div>
  )
}
