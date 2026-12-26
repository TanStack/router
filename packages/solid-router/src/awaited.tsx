import * as Solid from 'solid-js'

import { TSR_DEFERRED_PROMISE, defer } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type { DeferredPromise } from '@tanstack/router-core'
import type { SolidNode } from './route'

export type AwaitOptions<T> = {
  promise: Promise<T>
}

export function useAwaited<T>({
  promise: _promise,
}: AwaitOptions<T>): [data: T, promise: DeferredPromise<T>] {
  const promise = defer(_promise)

  if (promise[TSR_DEFERRED_PROMISE].status === 'pending') {
    throw promise
  }

  if (promise[TSR_DEFERRED_PROMISE].status === 'error') {
    throw promise[TSR_DEFERRED_PROMISE].error
  }

  return [promise[TSR_DEFERRED_PROMISE].data, promise]
}

export function Await<T>(
  props: AwaitOptions<T> & {
    fallback?: SolidNode
    children: (result: T) => SolidNode
  },
) {
  if (!('fallback' in props)) {
    return <AwaitInner {...props} />
  }

  return (
    <Solid.Suspense fallback={props.fallback}>
      <AwaitInner {...props} />
    </Solid.Suspense>
  )
}

function AwaitInner<T>(
  props: AwaitOptions<T> & {
    fallback?: SolidNode
    children: (result: T) => SolidNode
  },
) {
  const [resource] = Solid.createResource(
    () => defer(props.promise),
    (promise) => {
      if (isServer ?? typeof document === 'undefined') {
        leaveToRouter(promise)
      }
      // Solid reads a settled promise from the server synchronously. Hydration
      // needs that to claim the content. New content has to wait, because Solid
      // doesn't insert nodes into a page that is still hydrating.
      return Solid.sharedConfig.context
        ? promise
        : promise.then((value) => value)
    },
  )
  // Boxed because the value may be falsy. A new promise replaces the box once it
  // has settled.
  const result = Solid.createMemo<{ value: T } | undefined>((previous) => {
    const value = resource() as T
    return resource.state === 'ready' ? { value } : previous
  })

  return (
    <Solid.Show when={result()} keyed>
      {({ value }) => props.children(value)}
    </Solid.Show>
  )
}

/**
 * Keeps Solid from sending a promise that the router already sends.
 *
 * Solid's copy runs as soon as it is parsed, but only the router's scripts wait
 * for the serialization adapters. A value that needs one throws, and the rest of
 * the script is lost, including the signal to hydrate the content.
 */
function leaveToRouter(promise: Promise<unknown>) {
  const context = Solid.sharedConfig.context as
    | { serialize?: (id: string, value: Promise<unknown>) => void }
    | undefined
  const serialize = context?.serialize
  if (
    !serialize ||
    !useRouter({ warn: false })?.serverSsr?.isDehydrated(promise)
  ) {
    return
  }
  // `createResource` calls this next, right after its fetcher.
  context.serialize = (_id, value) => {
    context.serialize = serialize
    // Derived from `promise`, so it rejects as well.
    value.catch(() => {})
  }
}
