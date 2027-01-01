'use client'

import * as React from 'react'

import {
  readPromise,
  useHydrated,
  useLayoutEffect,
} from '@tanstack/react-router'
import { isServer } from '@tanstack/router-core/isServer'
import {
  hydrateCopyAttribute,
  hydrateIdAttribute,
  hydrateWhenAttribute,
} from '@tanstack/start-client-core/hydration/constants'
import {
  createResolvedGate,
  getFallbackHtml,
  getOrCreateGate,
  onGateResolve,
  releaseGate,
  resolveDynamicMarker,
  retainGate,
  runHydrationStrategyCleanup,
  saveFallbackHtml,
  waitForHydrationPrefetchStrategy,
} from '@tanstack/start-client-core/hydration/runtime'
import {
  getCopy,
  getPress,
  listenForHydrationIntent,
} from '@tanstack/start-client-core/hydration'
import type {
  HydrationRuntimeContext,
  HydrationStrategy,
  HydrationWhen,
} from '@tanstack/start-client-core/hydration'
import type { HydrationGateRecord } from '@tanstack/start-client-core/hydration/runtime'
import type { HydrateProps, InternalHydrateProps } from './Hydrate'

type Gate = HydrationGateRecord & { promise: Promise<void> }
type PrefetchController = {
  abortController: AbortController
  hydrationRequested: boolean
  hydrationListeners: Set<() => void>
  hydrationResolvePending: boolean
  started: boolean
  promise?: Promise<void>
  cleanup?: () => void
}

const dynamicType = 'dynamic'
const dynamicHydrateStrategy = {
  _t: dynamicType,
  _d: () => true,
} satisfies HydrationStrategy<typeof dynamicType, false>

// Not in `interaction()`, because the code of a nested boundary can load later
// than its server HTML gets clicked.
if (
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  !(isServer ?? typeof window === 'undefined')
) {
  listenForHydrationIntent()
}

function shouldDeferHydration(strategy: HydrationStrategy) {
  return strategy._d ? strategy._d() : strategy._t !== 'load'
}

function createPrefetchController(): PrefetchController {
  return {
    abortController: new AbortController(),
    hydrationRequested: false,
    hydrationListeners: new Set(),
    hydrationResolvePending: false,
    started: false,
  }
}

function useLatest<T>(value: T) {
  const ref = React.useRef(value)
  ref.current = value
  return ref
}

function useHydrationGate(props: InternalHydrateProps) {
  const hydrated = useHydrated()
  const reactId = React.useId()
  const id = props.h ? `${props.h}${reactId}` : reactId
  const when = props.when
  const isDynamicHydrate = typeof when === 'function'
  const dynamicHydrateStrategyRef = React.useRef<HydrationStrategy | undefined>(
    undefined,
  )
  if (isDynamicHydrate) {
    dynamicHydrateStrategyRef.current ??=
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      (isServer ?? typeof window === 'undefined')
        ? dynamicHydrateStrategy
        : when()
  }
  const hydrateStrategy = isDynamicHydrate
    ? dynamicHydrateStrategyRef.current!
    : when
  const markerHydrateType: HydrationWhen = isDynamicHydrate
    ? dynamicType
    : hydrateStrategy._t!
  const [prefetchError, setPrefetchError] = React.useState<unknown>()
  const latestRef = useLatest({
    prefetch: props.prefetch,
    preload: props.p,
  })
  const gateRef = React.useRef<HydrationGateRecord | undefined>(undefined)
  const markerElementRef = React.useRef<HTMLDivElement | null>(null)
  const shouldPreserveServerHTMLRef = React.useRef<boolean | undefined>(
    undefined,
  )
  const shouldDeferInitialHydrationRef = React.useRef<boolean | undefined>(
    undefined,
  )
  const didPrefetchRef = React.useRef(false)
  const prefetchControllerRef = React.useRef<PrefetchController | undefined>(
    undefined,
  )

  prefetchControllerRef.current ??= createPrefetchController()

  shouldPreserveServerHTMLRef.current ??=
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    (isServer ?? typeof window === 'undefined') || !hydrated
  shouldDeferInitialHydrationRef.current ??=
    !hydrated && shouldDeferHydration(hydrateStrategy)

  if (!gateRef.current) {
    gateRef.current =
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      (isServer ?? typeof window === 'undefined')
        ? createResolvedGate(id, hydrateStrategy._t!)
        : getOrCreateGate(id, hydrateStrategy._t!)
  }

  gateRef.current.when = hydrateStrategy._t!

  if (
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    !(isServer ?? typeof window === 'undefined') &&
    hydrateStrategy._t !== 'never' &&
    (!shouldDeferInitialHydrationRef.current ||
      !shouldDeferHydration(hydrateStrategy))
  ) {
    gateRef.current.resolve()
  }

  const markerRef = React.useCallback(
    (element: HTMLDivElement | null) => {
      markerElementRef.current = element
      if (element) {
        if (
          hydrateStrategy._t === 'never' &&
          !shouldPreserveServerHTMLRef.current
        ) {
          element.replaceChildren()
        }
        saveFallbackHtml(id, element)
      }
    },
    [hydrateStrategy._t, id],
  )

  // Effects can disconnect and reconnect without a new render (StrictMode,
  // a hidden Activity or Suspense boundary), so the gate and the prefetch
  // controller are retained and replaced here rather than during render.
  React.useEffect(() => {
    const gate = retainGate(gateRef.current!)
    // Releasing drops the fallback HTML, and React 18 doesn't rerun the
    // marker ref on reconnect.
    if (markerElementRef.current) {
      saveFallbackHtml(gate.id, markerElementRef.current)
    }
    return () => {
      const controller = prefetchControllerRef.current!
      prefetchControllerRef.current = createPrefetchController()
      controller.abortController.abort()
      controller.cleanup?.()
      controller.hydrationListeners.clear()
      releaseGate(gate)
    }
  }, [])

  React.useEffect(() => {
    if (
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      (isServer ?? typeof window === 'undefined') ||
      !latestRef.current.prefetch
    ) {
      return
    }

    const controller = prefetchControllerRef.current!
    if (controller.started) return
    controller.started = true

    const onHydrate = (listener: () => void) => {
      if (controller.hydrationRequested) {
        listener()
        return () => {}
      }

      controller.hydrationListeners.add(listener)
      return () => {
        controller.hydrationListeners.delete(listener)
      }
    }

    const preload = () => latestRef.current.preload?.() ?? Promise.resolve()
    const prefetchInput = latestRef.current.prefetch

    if (typeof prefetchInput === 'function') {
      const promise = Promise.resolve()
        .then(() =>
          prefetchInput({
            element: markerElementRef.current,
            signal: controller.abortController.signal,
            preload,
            waitFor: (strategy) =>
              waitForHydrationPrefetchStrategy(strategy, {
                element: markerElementRef.current,
                signal: controller.abortController.signal,
                onHydrate,
              }),
          }),
        )
        .then(() => undefined)

      controller.promise = promise
      promise.catch((error) => {
        if (!controller.abortController.signal.aborted) {
          setPrefetchError(error)
        }
      })
      return
    }

    if (!latestRef.current.preload) return

    const prefetch = () => {
      if (didPrefetchRef.current) return
      didPrefetchRef.current = true
      void preload()
    }

    controller.cleanup = runHydrationStrategyCleanup(
      prefetchInput._s?.({
        element: markerElementRef.current,
        prefetch,
      }),
    )
  }, [hydrateStrategy, latestRef])

  useLayoutEffect(() => {
    if (markerElementRef.current) {
      resolveDynamicMarker(markerElementRef.current, hydrateStrategy)
    }

    const gate = gateRef.current!
    if (
      !shouldDeferInitialHydrationRef.current ||
      hydrateStrategy._t === 'never'
    ) {
      return
    }

    if (gate.resolved) {
      return
    }

    const cleanups: Array<() => void> = []
    let removeResolveListener = () => {}
    let disposed = false
    const resolveGate = gate.resolve

    const cleanup = () => {
      if (disposed) return
      disposed = true
      if (gate.resolve === requestHydration) {
        gate.resolve = resolveGate
      }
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

    const requestHydration = () => {
      const controller = prefetchControllerRef.current!
      if (!controller.hydrationRequested) {
        controller.hydrationRequested = true
        controller.hydrationListeners.forEach((listener) => listener())
        controller.hydrationListeners.clear()
      }

      if (!controller.promise) {
        resolveGate()
        return
      }
      if (controller.hydrationResolvePending) return
      controller.hydrationResolvePending = true

      controller.promise.then(
        () => resolveGate(),
        (error) => {
          if (!controller.abortController.signal.aborted) {
            setPrefetchError(error)
          }
        },
      )
    }

    gate.resolve = requestHydration
    removeResolveListener = onGateResolve(gate, cleanup)

    const context: HydrationRuntimeContext = {
      element: markerElementRef.current,
      gate,
    }
    addCleanup(runHydrationStrategyCleanup(hydrateStrategy._s?.(context)))

    return cleanup
  }, [hydrateStrategy, latestRef])

  return {
    gate: gateRef.current,
    hydrated,
    markerRef,
    markerElementRef,
    hydrateStrategy,
    markerHydrateType,
    prefetchError,
    shouldPreserveServerHTML: shouldPreserveServerHTMLRef.current,
  }
}

function HydrationGate(props: { gate: Gate; children: React.ReactNode }) {
  if (
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    isServer ??
    typeof window === 'undefined'
  ) {
    return props.children as React.JSX.Element
  }

  readPromise(props.gate.promise)

  return props.children as React.JSX.Element
}

function HydratedBoundary(props: {
  markerElementRef: React.RefObject<HTMLDivElement | null>
  onHydrated?: () => void
  children: React.ReactNode
}) {
  const { markerElementRef, onHydrated } = props
  const didHydrateRef = React.useRef(false)

  React.useEffect(() => {
    if (didHydrateRef.current) return
    didHydrateRef.current = true
    onHydrated?.()
    markerElementRef.current?.removeAttribute(hydrateWhenAttribute)
  }, [markerElementRef, onHydrated])

  return props.children as React.JSX.Element
}

/** Comes after the children, so they are loaded when this renders. */
function PressGate(props: {
  markerElementRef: React.RefObject<HTMLDivElement | null>
}) {
  const press = getPress()
  const marker = props.markerElementRef.current
  if (press && marker && getCopy(marker)) {
    readPromise(press)
  }
  return null
}

/** A static copy of the server HTML, for when React can't keep the original. */
function ServerHtml(props: { id: string }) {
  const html = getFallbackHtml(props.id)
  return html ? (
    <div
      {...{ [hydrateCopyAttribute]: '' }}
      style={{ display: 'contents' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : null
}

export function GenericHydrate(props: HydrateProps): React.JSX.Element {
  const internalProps = props as InternalHydrateProps
  const {
    gate,
    hydrated,
    hydrateStrategy,
    markerHydrateType,
    markerElementRef,
    markerRef,
    prefetchError,
    shouldPreserveServerHTML,
  } = useHydrationGate(internalProps)

  const hydrateType = hydrateStrategy._t!
  // React hydrates the server HTML in place if the first update brings the same
  // element again. Until then it hides events in there from the page around, so
  // boundaries that may stay static get a copy that React leaves alone.
  const updateId = hydrated || hydrateType === 'interaction'
  const content = React.useMemo(
    () => (
      <React.Suspense
        fallback={
          shouldPreserveServerHTML ? (
            <ServerHtml id={gate.id} />
          ) : (
            (props.fallback ?? null)
          )
        }
      >
        <HydrationGate gate={gate}>
          <HydratedBoundary
            markerElementRef={markerElementRef}
            onHydrated={props.onHydrated}
          >
            {props.children}
            <PressGate markerElementRef={markerElementRef} />
          </HydratedBoundary>
        </HydrationGate>
      </React.Suspense>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new `updateId` must create a new element
    [props, updateId, gate, markerElementRef, shouldPreserveServerHTML],
  )
  if (prefetchError) throw prefetchError

  const markerAttributes =
    markerHydrateType === dynamicType ? undefined : hydrateStrategy._a?.()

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

  return (
    <div
      ref={markerRef}
      {...{
        [hydrateIdAttribute]: gate.id,
        // A client-only mount renders right away
        [hydrateWhenAttribute]: shouldPreserveServerHTML
          ? markerHydrateType
          : 'load',
        ...markerAttributes,
      }}
    >
      {content}
    </div>
  )
}
