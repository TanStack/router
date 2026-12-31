import * as Vue from 'vue'
import { isNotFound } from '@tanstack/router-core'
import { useRouterStore } from './routerStores'
import { renderCatchBoundary, renderErrorView } from './CatchBoundary'
import { useRouter } from './useRouter'
import type { NotFoundError } from '@tanstack/router-core'

export const CatchNotFound = Vue.defineComponent({
  name: 'CatchNotFound',
  inheritAttrs: false,
  props: {
    fallback: Function as Vue.PropType<(error: NotFoundError) => Vue.VNode>,
    onCatch: Function as Vue.PropType<(error: NotFoundError) => void>,
    children: {
      type: Object as Vue.PropType<Vue.VNode>,
      required: true,
    },
  },
  setup(props) {
    const router = useRouter()
    const matches = useRouterStore(router, router.stores.published)

    // One component for the lifetime of this boundary, so that a new render
    // updates the fallback instead of replacing it.
    const Fallback = ({ error }: { error: NotFoundError }) =>
      props.fallback ? props.fallback(error) : Vue.h('p', null, 'Not Found')

    return () =>
      renderCatchBoundary(
        () => matches.value,
        props.children,
        (error) =>
          isNotFound(error) ? renderErrorView(Fallback, error) : undefined,
        props.onCatch as (error: unknown) => void,
      )
  },
})

export const DefaultGlobalNotFound = () => Vue.h('p', null, 'Not Found')
