import { getRoute } from './route-hooks'
import type { AnyRouteMatch } from './Matches'
import type { AnyRoute, PreloadableObj } from './route'
import type { AnyRouter } from './router'

export function replaceRouteChunk(
  route: AnyRoute,
  lazyFn: AnyRoute['lazyFn'],
): void {
  route.lazyFn = lazyFn ?? route.lazyFn
  route._lazy = undefined
}

export function preloadComponent(
  component: unknown,
): Promise<void> | undefined {
  // Lazy components surface import errors at render time. The loader only
  // needs to know when preparation settled, never the imported value.
  try {
    return (component as PreloadableObj | undefined)
      ?.preload?.()
      ?.catch(() => {})
  } catch {}
  return
}

export function preloadPair(page: unknown, fallback: unknown) {
  const first = preloadComponent(page)
  const second = preloadComponent(fallback)
  return first ? first.then(() => second) : second
}

export function preparePending(router: AnyRouter, route: AnyRoute) {
  return preloadComponent(
    route.options.pendingComponent ??
      (router.options as any).defaultPendingComponent,
  )
}

export async function loadRouteChunk(route: AnyRoute): Promise<void> {
  await loadOptions(route)
  await preloadPair(route.options.component, route.options.pendingComponent)
}

export function loadOptions(route: AnyRoute): Promise<void> | undefined {
  // Loaded options are available synchronously: never hand out a promise.
  if (!route.lazyFn || route._lazy === true) {
    return
  }
  if (!route._lazy) {
    // An async call also turns a synchronous throw into a rejection.
    const promise: Promise<void> = (route._lazy = (async () =>
      route.lazyFn!())().then(
      (lazyRoute) => {
        // HMR clears the owner before an obsolete import can settle.
        if (process.env.NODE_ENV === 'production' || route._lazy === promise) {
          const { id: _id, ...options } = lazyRoute.options
          Object.assign(route.options, options)
          route._lazy = true
        }
      },
      (error) => {
        if (process.env.NODE_ENV === 'production' || route._lazy === promise) {
          route._lazy = undefined
        }
        throw error
      },
    ))
  }
  return route._lazy
}

/**
 * The view for a failure of the match at `index` can be in a `.lazy` file, and
 * it can only be chosen once that file is there. Returns nothing when no file
 * is missing.
 */
export function importViews(
  router: AnyRouter,
  matches: Array<AnyRouteMatch>,
  index: number,
): Promise<unknown> | undefined {
  const files = matches
    .slice(0, index + 1)
    .map((match) => loadOptions(getRoute(router, match)))
  // A file that cannot be imported has no view to offer.
  return files.some(Boolean) ? Promise.allSettled(files) : undefined
}
