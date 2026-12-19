import * as Vue from 'vue'
import { isNotFound } from '@tanstack/router-core'
import { useRouterStore } from './routerStores'
import { boundaryChild, renderBoundary } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { ErrorComponentProps, NotFoundError } from '@tanstack/router-core'

export const CatchNotFound = /* @__PURE__ */ Vue.defineComponent({
  name: 'CatchNotFound',
  inheritAttrs: false,
  props: {
    fallback: Function as Vue.PropType<(error: NotFoundError) => Vue.VNode>,
    onCatch: Function as Vue.PropType<(error: NotFoundError) => void>,
    children: Object as Vue.PropType<Vue.VNode>,
  },
  setup(props, ctx) {
    const router = useRouter()
    const matches = useRouterStore(router, router.stores.published)

    const onError = (error: unknown) => {
      if (!isNotFound(error)) {
        return false
      }
      props.onCatch?.(error)
      return true
    }
    const fallback = ({ error }: ErrorComponentProps) =>
      props.fallback?.(error as NotFoundError) ?? renderDefaultNotFound()

    return () =>
      renderBoundary(
        boundaryChild(props, ctx),
        matches.value,
        fallback,
        onError,
      )
  },
})

export function renderDefaultNotFound() {
  return Vue.h('p', 'Not Found')
}

export const DefaultGlobalNotFound = /* @__PURE__ */ Vue.defineComponent({
  name: 'DefaultGlobalNotFound',
  render: renderDefaultNotFound,
})
