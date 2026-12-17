import * as Vue from 'vue'
import { isNotFound } from '@tanstack/router-core'
import { useRouterStore } from './routerStores'
import { CatchBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { ErrorComponentProps, NotFoundError } from '@tanstack/router-core'

export const CatchNotFound = Vue.defineComponent({
  name: 'CatchNotFound',
  inheritAttrs: false,
  props: {
    fallback: Function as Vue.PropType<(error: NotFoundError) => Vue.VNode>,
    onCatch: Function as Vue.PropType<(error: NotFoundError) => void>,
    children: {
      type: Object as Vue.PropType<Vue.VNode>,
    },
  },
  setup(props, { slots }) {
    const router = useRouter()
    const matches = useRouterStore(router, router.stores.published)

    // Create a function that returns a VNode to match the SyncRouteComponent signature
    const errorComponentFn = (componentProps: ErrorComponentProps) => {
      const error = componentProps.error

      if (isNotFound(error)) {
        // If a fallback is provided, use it
        if (props.fallback) {
          return props.fallback(error)
        }
        // Otherwise return a default not found message
        return Vue.h('p', null, 'Not Found')
      } else {
        // Re-throw non-NotFound errors
        throw error
      }
    }

    return () =>
      CatchBoundary(
        {
          getResetKey: () => matches.value,
          accept: isNotFound,
          onCatch: (error: unknown) => props.onCatch?.(error as NotFoundError),
          errorComponent: errorComponentFn,
          children: props.children,
        },
        { slots },
      )
  },
})

export const DefaultGlobalNotFound = Vue.defineComponent({
  name: 'DefaultGlobalNotFound',
  setup() {
    return () => Vue.h('p', null, 'Not Found')
  },
})
