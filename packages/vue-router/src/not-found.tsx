import * as Vue from 'vue'
import { isNotFound } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useSelector } from '@tanstack/vue-store'
import { CatchBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { ErrorComponentProps, NotFoundError } from '@tanstack/router-core'

export const CatchNotFound = Vue.defineComponent({
  name: 'CatchNotFound',
  inheritAttrs: false,
  props: {
    fallback: Function as Vue.PropType<(error: NotFoundError) => Vue.VNode>,
    onCatch: Function as Vue.PropType<(error: NotFoundError) => void>,
    children: Object as Vue.PropType<Vue.VNode>,
  },
  setup(props, { slots }) {
    const router = useRouter()
    let getResetKey: () => string
    if (isServer ?? router.isServer) {
      getResetKey = () => router.stores.location.get().pathname
    } else {
      const pathname = useSelector(
        router.stores.location,
        (location) => location.pathname,
      )
      const status = useSelector(router.stores.status)
      getResetKey = () => `${pathname.value}\0${status.value}`
    }

    // `onCatch` already filters non-not-found errors before rendering fallback.
    const errorComponentFn = ({ error }: ErrorComponentProps) =>
      props.fallback?.(error as NotFoundError) ?? Vue.h('p', null, 'Not Found')

    return () =>
      Vue.h(
        CatchBoundary,
        {
          getResetKey,
          onCatch: (error: unknown) => {
            if (!isNotFound(error)) {
              throw error
            }
            props.onCatch?.(error)
          },
          errorComponent: errorComponentFn,
          children: props.children,
        },
        slots,
      )
  },
})

export const DefaultGlobalNotFound = Vue.defineComponent({
  name: 'DefaultGlobalNotFound',
  setup() {
    return () => Vue.h('p', null, 'Not Found')
  },
})
