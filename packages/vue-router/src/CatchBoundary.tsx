import * as Vue from 'vue'
import { isPromise } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { renderInNonRouteComponentContext } from './nonRouteComponentContext'
import { useRouter } from './useRouter'
import type { ErrorRouteComponent } from './route'

type CatchBoundaryProps = {
  getResetKey: () => unknown
  children: Vue.VNode
  errorComponent?: ErrorRouteComponent | Vue.Component
  onCatch?: (error: unknown) => void
}

const VueErrorBoundary = Vue.defineComponent({
  name: 'VueErrorBoundary',
  props: {
    onError: Function,
    accept: Function,
    resetKey: [String, Number, Object],
    children: null,
    errorComponent: null,
  },
  setup(props) {
    if (
      isServer ??
      useRouter({ warn: false })?.isServer ??
      typeof document === 'undefined'
    ) {
      // A server render cannot replace a failed child after Vue has rendered
      // it. Let the request renderer see the failure instead of an empty 200.
      return () => props.children as Vue.VNode
    }
    const error = Vue.shallowRef<{ cause: unknown; rendered?: true }>()

    const reset = () => {
      error.value = undefined
    }

    Vue.watch(
      () => props.resetKey,
      () => {
        if (error.value) {
          reset()
        }
      },
    )

    Vue.onErrorCaptured((err: unknown, origin) => {
      if (
        error.value?.rendered
          ? // A failing fallback escapes. A child that was removed with the
            // failed subtree may still report late and stays here, whatever
            // it throws.
            !origin?.$.isUnmounted
          : props.accept && !props.accept(err)
      ) {
        return
      }
      // Vue may render after setup throws.
      if (error.value || isPromise(err)) {
        return false
      }

      error.value = { cause: err }

      if (props.onError) {
        props.onError(err)
      }

      return false
    })

    return () => {
      if (!error.value) {
        // A reset can render the same children prop again. Keep it unmounted
        // so Vue doesn't try to hydrate the detached failed subtree.
        return Vue.cloneVNode(props.children as Vue.VNode)
      }

      error.value.rendered = true
      const errorComponent = props.errorComponent ?? ErrorComponent
      const errorProps = {
        error: error.value.cause,
        reset,
      }

      return process.env.NODE_ENV !== 'production'
        ? renderInNonRouteComponentContext(
            errorComponent,
            errorProps,
            'errorComponent',
          )
        : Vue.h(errorComponent, errorProps)
    }
  },
})

export function renderCatchBoundary(
  props: CatchBoundaryProps,
  accept?: (error: unknown) => boolean,
) {
  return Vue.h(VueErrorBoundary, {
    resetKey: props.getResetKey() as any,
    onError: props.onCatch,
    accept,
    children: props.children,
    errorComponent: props.errorComponent,
  })
}

export function CatchBoundary(props: CatchBoundaryProps) {
  return renderCatchBoundary(props)
}
CatchBoundary.inheritAttrs = false
CatchBoundary.props = ['getResetKey', 'children', 'errorComponent', 'onCatch']

export const ErrorComponent = Vue.defineComponent({
  name: 'ErrorComponent',
  props: {
    error: null as unknown as Vue.PropType<unknown>,
    reset: Function,
  },
  setup(props) {
    return () =>
      Vue.h('details', { open: process.env.NODE_ENV !== 'production' }, [
        Vue.h('summary', 'Something went wrong!'),
        Vue.h('pre', (props.error as { message?: string } | null)?.message),
      ])
  },
})
