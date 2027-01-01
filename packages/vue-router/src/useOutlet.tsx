import * as Vue from 'vue'
import {
  _createPageRouter,
  _createPageStore,
  _getOutletKey,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Outlet } from './Match'
import { matchContext, provideLinkLocation } from './matchContext'
import { routerContext } from './routerContext'
import { serverRef, useRouterStore } from './routerStores'
import { useRouter } from './useRouter'

const Page = Vue.defineComponent({
  props: { id: { type: String, required: true } },
  setup({ id }) {
    const router = useRouter()
    if (!(isServer ?? router.isServer)) {
      const [routeId] = Vue.inject(matchContext)!
      const page = _createPageRouter(router, routeId, id, _createPageStore)
      Vue.provide(routerContext, page)
      Vue.provide(matchContext, [
        routeId,
        useRouterStore(page, page.stores.published, (matches) =>
          matches.find((match) => match.routeId === routeId),
        ),
      ])
      provideLinkLocation(page, routeId)
    }
    return () => Vue.h(Outlet)
  },
})

// An app can give the element another key, for example with a `v-if` in a
// template. Then several pages share this component.
const OutletPage = Vue.defineComponent({
  name: 'OutletPage',
  props: { id: { type: String, required: true } },
  setup: (props) => () => Vue.h(Page, { key: props.id, id: props.id }),
})

/**
 * Returns the page below this route as an element for `<component :is>` that
 * can stay rendered after the router has left the page, for example inside of
 * `<KeepAlive>`. The page then keeps its last params, search, loader data and
 * location. The `key` of the element names the page: its route and path params.
 *
 * In a template, do not put a `v-if` on the same `<component>`. It would give
 * all pages one key. Without a page, `<component :is>` renders nothing.
 *
 * @experimental
 *
 * @example
 * <KeepAlive><component :is="outlet" /></KeepAlive>
 *
 * @example
 * <!-- A page can have several root elements, so animate an element around it. -->
 * <Transition mode="out-in">
 *   <div :key="outlet?.key"><component :is="outlet" /></div>
 * </Transition>
 *
 * @returns The element, or `undefined` if there is no child route.
 */
export function useOutlet(): Readonly<Vue.Ref<Vue.VNode | undefined>> {
  const router = useRouter()
  const nearest = Vue.inject(matchContext, undefined)
  const key = useRouterStore(router, router.stores.published, (matches) =>
    nearest?.[2 /* isFailureView */]
      ? undefined
      : _getOutletKey(matches, nearest?.[0 /* routeId */]),
  )
  const render = () =>
    key.value ? Vue.h(OutletPage, { key: key.value, id: key.value }) : undefined
  return (isServer ?? router.isServer)
    ? serverRef(render())
    : Vue.computed(render)
}
