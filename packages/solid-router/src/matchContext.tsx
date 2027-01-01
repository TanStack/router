import * as Solid from 'solid-js'
import type { AnyRouteMatch, ParsedLocation } from '@tanstack/router-core'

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
