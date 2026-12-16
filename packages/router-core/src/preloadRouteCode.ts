import { reportPreloadError } from './link'
import { loadRouteChunk } from './load-client'
import { getUrlScheme } from './utils'
import type { ToOptions } from './link'
import type { ParsedLocation } from './location'
import type { AnyRoute, PreloadableObj } from './route'
import type { AnyRouter } from './router'

/**
 * Warm the destination's matched UI and split loader modules without navigating,
 * running guards or executing loaders. Returns false when readiness can't be
 * confirmed. Import errors not handled by a component reject the promise.
 * @experimental
 */
export async function preloadRouteCode<
  TRouter extends AnyRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '',
>(
  router: TRouter,
  destination: ToOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): Promise<boolean> {
  if (typeof destination.to === 'string' && getUrlScheme(destination.to)) {
    return false
  }
  const location = router.buildLocation(
    destination as Parameters<typeof router.buildLocation>[0],
  )
  if ((location.maskedLocation ?? location).external) {
    return false
  }
  return _preloadRouteCode(router, location)
}

/** @experimental Internal adapter entry point for sharing work within one wakeup. */
export async function _preloadRouteCode(
  router: AnyRouter,
  location: ParsedLocation,
  batch?: Map<AnyRoute, Promise<boolean>>,
): Promise<boolean> {
  const [routes] = router.getMatchedRoutes(location.pathname)
  const ready = await Promise.all(
    routes.map((route) => {
      let promise = batch?.get(route)
      if (!promise) {
        promise = preloadMatchCode(route)
        if (batch) {
          // Report once per shared import, not once per waiting Link.
          promise = promise.catch(reportPreloadError)
          batch.set(route, promise)
        }
      }
      return promise
    }),
  )
  return ready.every(Boolean)
}

async function preloadMatchCode(route: AnyRoute): Promise<boolean> {
  const options = route.options
  const loader = options.loader
  const handler: PreloadableObj | undefined =
    typeof loader === 'function' ? loader : loader?.handler
  await Promise.all([loadRouteChunk(route), handler?.preload?.()])

  // HMR can replace the options and updateLoader can replace just the handler.
  if (route.options !== options || options.loader !== loader) {
    return false
  }
  // Lazy component wrappers handle failures at render time and only remove
  // their client preload hook on success. A retained custom hook is unknown.
  return (
    !(options.component as PreloadableObj | undefined)?.preload &&
    !(options.pendingComponent as PreloadableObj | undefined)?.preload
  )
}
