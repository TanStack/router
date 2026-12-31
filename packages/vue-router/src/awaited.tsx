import * as Vue from 'vue'

import { TSR_DEFERRED_PROMISE, defer } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import type { DeferredPromise } from '@tanstack/router-core'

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

export const Await = Vue.defineComponent({
  name: 'Await',
  props: {
    promise: {
      type: Promise,
      required: true,
    },
    children: {
      type: Function,
      required: true,
    },
  },
  setup(props) {
    const show = (data: unknown) =>
      (props.children as (result: unknown) => Vue.VNode)(data)

    if (isServer ?? typeof document === 'undefined') {
      return defer(props.promise).then(
        (data) => () => show(data),
        // The deferred rejection travels with the loader data. Let the client
        // boundary handle it without terminating the server's HTML stream.
        () => () => null,
      )
    }

    const read = Vue.shallowRef<() => unknown>()

    return new Promise<() => Vue.VNode>((resolve) => {
      Vue.watchEffect(() => {
        const { promise } = props
        const settle = (result: () => unknown) => {
          // A page that loads again cancels its old request, but renders the
          // new promise first. So an old promise changes nothing any more.
          if (promise === props.promise) {
            read.value = result
            resolve(() => show(read.value!()))
          }
        }
        promise.then(
          (data) => settle(() => data),
          (error) =>
            settle(() => {
              throw error
            }),
        )
      })
    })
  },
})
