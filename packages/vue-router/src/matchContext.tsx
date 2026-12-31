import * as Vue from 'vue'
import { _getDocumentLocation, _isRouteDeparting } from '@tanstack/router-core'
import { useHydrated } from './ClientOnly'
import type { InjectionKey, Ref } from 'vue'
import type {
  AnyRouteMatch,
  AnyRouter,
  ParsedLocation,
} from '@tanstack/router-core'

// Field readers can share their route's published selection. Full matches stay live.
export const matchContext = Symbol('TanStackRouterMatch') as InjectionKey<
  readonly [
    routeId: string,
    match: Readonly<Ref<AnyRouteMatch | undefined>>,
    /**
     * A view that an outlet displays for a failure has no outlet of its own. It
     * would display itself again.
     */
    isFailureView?: boolean,
  ]
>

// The location the links of the nearest match, or of the router outside every
// match, build from. Provided on the client only.
export const linkLocationContext = Symbol(
  'TanStackRouterLinkLocation',
) as InjectionKey<Readonly<Ref<ParsedLocation>>>

/**
 * Provides the location the links below build from. A location publication
 * whose navigation leaves `routeId` keeps the location the route still
 * presents, so its links do no work: the route unmounts when that navigation
 * commits, and any other outcome publishes a newer location. The store calls
 * this subscription synchronously inside the publication, the only time the
 * predicate is valid. Without a route the location is the live one. Links
 * hand it to the router, so it stays raw rather than a readonly proxy.
 */
export function provideLinkLocation(router: AnyRouter, routeId?: string) {
  const store = router.stores.location
  const location = Vue.shallowRef(store.get())
  Vue.onScopeDispose(
    store.subscribe((next) => {
      if (!_isRouteDeparting(router, routeId, next)) {
        location.value = next
      }
    }).unsubscribe,
  )
  let linkLocation: Readonly<Ref<ParsedLocation>> = location
  // Vue sets the element before the setup only to hydrate it, and it leaves the
  // attributes of the server as they are.
  if (Vue.getCurrentInstance()!.vnode.el) {
    const hydrated = useHydrated()
    linkLocation = Vue.computed(() =>
      hydrated.value ? location.value : _getDocumentLocation(router),
    )
  }
  Vue.provide(linkLocationContext, linkLocation)
}
