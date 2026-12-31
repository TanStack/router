import * as Solid from 'solid-js'
import type { AnyRouteMatch } from '@tanstack/router-core'

export type NearestMatchContextValue = readonly [
  routeId: Solid.Accessor<string | undefined>,
  match: Solid.Accessor<AnyRouteMatch | undefined>,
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
