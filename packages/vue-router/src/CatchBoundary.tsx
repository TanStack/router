import * as Vue from 'vue'
import { isNotFound, isPromise } from '@tanstack/router-core'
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

/**
 * Renders what displays a caught error, or returns nothing when a boundary
 * further up has to display it.
 */
type ErrorView = (
  error: unknown,
  reset?: () => void,
) => Vue.VNode | false | undefined

const VueErrorBoundary = Vue.defineComponent({
  name: 'VueErrorBoundary',
  props: {
    view: Function,
    onError: Function,
    getResetKey: Function,
    children: null,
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
    const instance = Vue.getCurrentInstance()!
    const error = Vue.shallowRef<{ cause: unknown; rendered?: true }>()

    const reset = () => {
      error.value = undefined
    }

    Vue.watch(() => props.getResetKey!(), reset)

    Vue.onErrorCaptured((err: unknown, origin) => {
      if (origin?.$.isUnmounted && !instance.isUnmounted) {
        // Too late for a component that has left the page. Its error goes on to
        // the app's error handler, unless another one is already displayed.
        return error.value || isNotFound(err) ? false : undefined
      }
      // A failing fallback escapes.
      if (error.value?.rendered || !props.view!(err)) {
        return
      }
      // Vue may render after setup throws.
      if (error.value || isPromise(err)) {
        return false
      }

      error.value = { cause: err }
      props.onError?.(err)
      return false
    })

    return () => {
      if (!error.value) {
        // A reset can render the same children prop again. Keep it unmounted
        // so Vue doesn't try to hydrate the detached failed subtree.
        return Vue.cloneVNode(props.children as Vue.VNode)
      }

      error.value.rendered = true
      return props.view!(error.value.cause, reset)
    }
  },
})

export function renderErrorView(
  component: ErrorRouteComponent | Vue.Component,
  error: unknown,
  reset?: () => void,
) {
  const props = { error, reset }
  return process.env.NODE_ENV !== 'production'
    ? renderInNonRouteComponentContext(component, props, 'errorComponent')
    : Vue.h(component, props)
}

/** A new reset key does not render the boundary again unless it shows an error. */
export function renderCatchBoundary(
  getResetKey: () => unknown,
  children: Vue.VNode,
  view: ErrorView,
  onError?: (error: unknown) => void,
) {
  return Vue.h(VueErrorBoundary, { getResetKey, children, view, onError })
}

export function CatchBoundary(props: CatchBoundaryProps) {
  // Read with every render, because the key can depend on plain values.
  const resetKey = props.getResetKey()
  return renderCatchBoundary(
    () => resetKey,
    props.children,
    (error, reset) =>
      renderErrorView(props.errorComponent ?? ErrorComponent, error, reset),
    props.onCatch,
  )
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
