import * as Solid from 'solid-js'
import { _getDocumentLocation, _isRouteDeparting } from '@tanstack/router-core'
import { useHydrated } from './ClientOnly'
import type {
  AnyRouteMatch,
  AnyRouter,
  ParsedLocation,
} from '@tanstack/router-core'

export type NearestMatchContextValue = readonly [
  routeId: Solid.Accessor<string | undefined>,
  match: Solid.Accessor<AnyRouteMatch | undefined>,
  /** What the links of the route build from. Only in the browser. */
  location?: Solid.Accessor<ParsedLocation>,
  /**
   * A view that an outlet displays for a failure has no outlet of its own. It
   * would display itself again.
   */
  isFailureView?: boolean,
]

const defaultNearestMatchContext: NearestMatchContextValue = [
  () => undefined,
  () => undefined,
]

export const nearestMatchContext =
  Solid.createContext<NearestMatchContextValue>(defaultNearestMatchContext)

/**
 * What the links of a route, or outside of every route, build from. While a
 * publishing navigation leaves the route, they keep the location that the route
 * still presents, so they do no work: the route unmounts when that navigation
 * commits, and any other outcome publishes a newer location.
 */
export function createLinkLocation(
  router: AnyRouter,
  routeId?: string,
): Solid.Accessor<ParsedLocation> {
  const location = Solid.createMemo((prev?: ParsedLocation) => {
    const next = router.stores.location.get()
    return prev && _isRouteDeparting(router, routeId, next) ? prev : next
  })
  if (!Solid.sharedConfig.context) {
    return location
  }
  // Solid leaves the attributes of the server as they are.
  const hydrated = useHydrated()
  return Solid.createMemo(() =>
    hydrated() ? location() : _getDocumentLocation(router),
  )
}
