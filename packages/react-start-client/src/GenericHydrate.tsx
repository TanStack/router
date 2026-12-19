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
  createResolvedGate,
  getFallbackHtml,
  getOrCreateGate,
  onGateResolve,
  releaseGate,
  retainGate,
  runHydrationStrategyCleanup,
  saveFallbackHtml,
  waitForHydrationPrefetchStrategy,
} from '@tanstack/start-client-core/hydration/runtime'
import { listenForDelegatedHydrationIntent } from '@tanstack/start-client-core/hydration'
import {
  hydrationStrategy,
  isTrigger,
  prefetchStrategy,
  useStableInput,
} from './hydration/triggers'
import type {
  HydrationPrefetchStrategy,
  HydrationPrefetchWaitReason,
  HydrationRuntimeContext,
  HydrationStrategy,
} from '@tanstack/start-client-core/hydration'
import type { HydrationGateRecord } from '@tanstack/start-client-core/hydration/runtime'
import type {
  HydrateProps,
  HydrationPrefetchTrigger,
  InternalHydrateProps,
} from './Hydrate'

type Gate = HydrationGateRecord & { promise: Promise<void> }
type PrefetchController = {
  abortController: AbortController
  hydrationRequested: boolean
  hydrationListeners: Set<() => void>
  promise?: Promise<void>
}

const dynamicType = 'dynamic'
const dynamicHydrateStrategy = {
  _t: dynamicType,
  _d: () => true,
} satisfies HydrationStrategy<typeof dynamicType, false>

function shouldDeferHydration(strategy: HydrationStrategy) {
  return strategy._d ? strategy._d() : strategy._t !== 'load'
}

function createPrefetchController(): PrefetchController {
  return {
    abortController: new AbortController(),
    hydrationRequested: false,
    hydrationListeners: new Set(),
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
  const input = useStableInput(
    isDynamicHydrate
      ? dynamicHydrateStrategyRef.current!
      : '_i' in when
        ? when._i
        : when,
  )
  const { strategy: hydrateStrategy, subscribe } = React.useMemo(
    () => hydrationStrategy(input),
    [input],
  )
  const markerHydrateType = isDynamicHydrate
    ? dynamicType
    : isTrigger(input) && hydrateStrategy._t !== 'interaction'
      ? 'trigger'
      : hydrateStrategy._t!
  const prefetchTrigger = useStableInput(
    typeof props.prefetch === 'object' && isTrigger(props.prefetch)
      ? props.prefetch
      : undefined,
  )
  const hasPrefetch = !!props.prefetch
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
    const marker = markerElementRef.current
    // Releasing drops the fallback HTML, and React 18 doesn't rerun the
    // marker ref on reconnect.
    if (marker) {
      saveFallbackHtml(gate.id, marker)
    }
    return () => {
      const controller = prefetchControllerRef.current!
      prefetchControllerRef.current = createPrefetchController()
      controller.abortController.abort()
      controller.hydrationListeners.clear()
      releaseGate(gate, marker)
    }
  }, [])

  useLayoutEffect(() => {
    if (
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      (isServer ?? typeof window === 'undefined') ||
      !latestRef.current.prefetch
    ) {
      return
    }

    const controller = prefetchControllerRef.current!
    const waitFor = (
      strategy: HydrationPrefetchStrategy | HydrationPrefetchTrigger,
      signal = controller.abortController.signal,
    ): Promise<HydrationPrefetchWaitReason> => {
      if (
        !signal.aborted &&
        (controller.hydrationRequested || gateRef.current!.resolved)
      ) {
        return Promise.resolve('hydrate')
      }

      return waitForHydrationPrefetchStrategy(prefetchStrategy(strategy), {
        element: markerElementRef.current,
        signal,
        onHydrate: (listener) => {
          controller.hydrationListeners.add(listener)
          return () => controller.hydrationListeners.delete(listener)
        },
      })
    }

    const preload = () => latestRef.current.preload?.() ?? Promise.resolve()
    const prefetchInput = latestRef.current.prefetch
    const reportError = (signal: AbortSignal) => (error: unknown) => {
      if (!signal.aborted) {
        setPrefetchError(error)
      }
    }

    if (typeof prefetchInput === 'function') {
      if (controller.promise) {
        return
      }
      controller.promise = Promise.resolve().then(() =>
        prefetchInput({
          element: markerElementRef.current,
          signal: controller.abortController.signal,
          preload,
          waitFor,
        }),
      )
      controller.promise.catch(reportError(controller.abortController.signal))
      return
    }

    if (!latestRef.current.preload || didPrefetchRef.current) {
      return
    }

    const pending = new AbortController()
    void waitFor(prefetchInput, pending.signal).then((reason) => {
      if (reason !== 'abort' && !pending.signal.aborted) {
        didPrefetchRef.current = true
        void preload()
      }
    }, reportError(pending.signal))
    return () => pending.abort()
  }, [hasPrefetch, prefetchTrigger, latestRef])

  useLayoutEffect(() => {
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

    const resolveGate = gate.resolve
    const controller = prefetchControllerRef.current!
    const context: HydrationRuntimeContext = {
      element: markerElementRef.current,
      gate,
    }
    // Replay stays active while an awaited prefetch keeps the gate closed.
    const stopCapture = runHydrationStrategyCleanup(
      hydrateStrategy._t === 'interaction'
        ? hydrateStrategy._s?.(context)
        : context.element
          ? listenForDelegatedHydrationIntent(context.element, context)
          : undefined,
    )
    let unsubscribe: (() => void) | undefined

    const stopWaiting = () => {
      unsubscribe?.()
      unsubscribe = undefined
    }

    const requestHydration = () => {
      if (controller.hydrationRequested) {
        return
      }
      controller.hydrationRequested = true
      stopWaiting()
      controller.hydrationListeners.forEach((listener) => listener())
      controller.hydrationListeners.clear()

      if (!controller.promise) {
        resolveGate()
        return
      }
      controller.promise.then(
        () => {
          if (!controller.abortController.signal.aborted) {
            resolveGate()
          }
        },
        // The original promise reports the error. Keep the gate closed.
        () => {},
      )
    }

    gate.resolve = requestHydration
    const cleanup = () => {
      if (gate.resolve === requestHydration) {
        gate.resolve = resolveGate
        stopWaiting()
        stopCapture?.()
      }
    }
    const removeResolveListener = onGateResolve(gate, cleanup)
    const dispose = () => {
      removeResolveListener()
      cleanup()
    }
    if (!controller.hydrationRequested) {
      try {
        unsubscribe = runHydrationStrategyCleanup(subscribe?.(context))
      } catch (error) {
        dispose()
        throw error
      }
    }
    // A trigger can fire during setup, before it returns its cleanup.
    if (controller.hydrationRequested) {
      stopWaiting()
    }
    return dispose
  }, [hydrateStrategy, subscribe])

  return {
    gate: gateRef.current,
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

export function GenericHydrate(props: HydrateProps): React.JSX.Element {
  const internalProps = props as InternalHydrateProps
  const {
    gate,
    hydrateStrategy,
    markerHydrateType,
    markerElementRef,
    markerRef,
    prefetchError,
    shouldPreserveServerHTML,
  } = useHydrationGate(internalProps)
  if (prefetchError) throw prefetchError

  const fallback = shouldPreserveServerHTML
    ? (() => {
        const html = getFallbackHtml(gate.id)
        return html ? (
          <div
            data-ts-hydrate-fallback=""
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

  return (
    <div
      ref={markerRef}
      {...{
        [hydrateIdAttribute]: gate.id,
        [hydrateWhenAttribute]: markerHydrateType,
        ...markerAttributes,
      }}
    >
      <React.Suspense fallback={fallback}>
        <HydrationGate gate={gate}>
          <HydratedBoundary
            id={gate.id}
            onHydrated={props.onHydrated}
            onStrategyHydrated={(id) => {
              markerElementRef.current?.removeAttribute(hydrateWhenAttribute)
              hydrateStrategy._o?.(id)
            }}
          >
            {props.children}
          </HydratedBoundary>
        </HydrationGate>
      </React.Suspense>
    </div>
  )
}
