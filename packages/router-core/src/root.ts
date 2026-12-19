/** Stable identifier used for the root route in a route tree. */
export const rootRouteId = '__root__'
export type RootRouteId = typeof rootRouteId

/** Stable sentinel identifier used when a location does not match any route. */
export const notFoundRouteId = '__notFound__'
export type NotFoundRouteId = typeof notFoundRouteId
