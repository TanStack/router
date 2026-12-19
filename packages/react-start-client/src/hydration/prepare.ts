import * as React from 'react'
import { waitForHydrationPrefetchStrategy } from '@tanstack/start-client-core/hydration/runtime'
import type { HydrationPrefetchFunction } from '@tanstack/start-client-core/hydration'
import type { InternalHydrateProps } from '../Hydrate'

export type HydrationPreparation = {
  _p: typeof start
  _f: HydrationPrefetchFunction
  _b: typeof PreparedBoundary
}

/** Prepare resources for a hydration boundary. Returned work delays activation. */
/* @__NO_SIDE_EFFECTS__ */
export function prepare(
  prefetch: HydrationPrefetchFunction,
): HydrationPreparation {
  return { _p: start, _f: prefetch, _b: PreparedBoundary }
}

function PreparedBoundary(props: {
  pending?: boolean
  children: React.JSX.Element
}) {
  // Preserve the dehydrated DOM across progress updates. React can apply
  // the latest props once the suspended children have hydrated in place.
  const deferred = React.useDeferredValue(
    props.pending === undefined ? null : props.children,
  )
  return props.pending && deferred ? deferred : props.children
}

function start({
  element,
  latest,
  requested,
  resolve,
  reject,
}: {
  element: Element | null
  latest: { current: InternalHydrateProps }
  requested: boolean
  resolve: () => void
  reject: (error: unknown) => void
}) {
  const controller = new AbortController()
  const { signal } = controller
  let listeners: Set<() => void> | undefined
  let ready = false

  // StrictMode may disconnect, or a parent layout effect may commit new props,
  // before preparation starts.
  queueMicrotask(async () => {
    const { prefetch, p } = latest.current
    if (controller.signal.aborted || !prefetch || !('_p' in prefetch)) {
      return
    }
    try {
      await prefetch._f({
        element,
        signal,
        preload: () => (p && !signal.aborted ? p() : Promise.resolve()),
        waitFor: (strategy) =>
          requested && !signal.aborted
            ? Promise.resolve('hydrate')
            : waitForHydrationPrefetchStrategy(strategy, {
                element,
                signal,
                onHydrate(listener) {
                  const active = (listeners ??= new Set())
                  active.add(listener)
                  return () => active.delete(listener)
                },
              }),
      })
    } catch (error) {
      if (!signal.aborted) {
        reject(error)
      }
      return
    }
    ready = true
    if (requested && !signal.aborted) {
      resolve()
    }
  })

  return {
    request() {
      if (requested || signal.aborted) {
        return
      }
      requested = true
      listeners?.forEach((listener) => listener())
      if (ready) {
        resolve()
      }
    },
    cleanup: () => controller.abort(),
  }
}
