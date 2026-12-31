import { isNotFound } from './not-found'
import { isRedirect } from './redirect'
import type { AnyRouteMatch } from './Matches'
import type { WorkMatch } from './loader-flights'
import type { ParsedLocation } from './location'
import type { AnyRedirect } from './redirect'
import type { AnyRoute } from './route'
import type { AnyRouter } from './router'

export const SUCCESS = 0
/** Everything that a boundary displays, a `notFound()` included. */
export const ERROR = 1
export const REDIRECTED = 2

export type RedirectOutcome = [
  kind: typeof REDIRECTED,
  redirect: AnyRedirect,
  // Present once the redirect is resolved against the lane that threw it, unless
  // it loads a document.
  location?: ParsedLocation,
]

export type LoaderOutcome =
  | [kind: typeof SUCCESS, data: unknown]
  | [kind: typeof ERROR, error: unknown]
  | RedirectOutcome

export function getRoute(router: AnyRouter, match: WorkMatch): AnyRoute {
  return (router.routesById as Record<string, AnyRoute>)[match.routeId]!
}

// Redirects and not-founds count the same whether they are thrown or returned.
export function normalize(value: unknown, rejected?: boolean): LoaderOutcome {
  if (isRedirect(value)) {
    return [REDIRECTED, value]
  }
  return [rejected || isNotFound(value) ? ERROR : SUCCESS, value]
}

export function normalizeError(route: AnyRoute, cause: unknown): LoaderOutcome {
  if (!isRedirect(cause) && !isNotFound(cause)) {
    try {
      route.options.onError?.(cause)
    } catch (onErrorCause) {
      cause = onErrorCause
    }
  }
  return normalize(cause, true)
}

// The fields every route hook and loader receives.
export function baseContext(
  router: AnyRouter,
  location: ParsedLocation,
  match: WorkMatch,
  controller: AbortController,
  preload: boolean,
) {
  return {
    params: match.params,
    location,
    navigate: (opts: any) =>
      router.navigate({ ...opts, _fromLocation: location }),
    cause: preload ? ('preload' as const) : match.cause,
    abortController: controller,
    preload,
  }
}

export function hookContext(
  router: AnyRouter,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  match: WorkMatch,
  controller: AbortController,
  preload: boolean,
) {
  return {
    ...baseContext(router, location, match, controller, preload),
    buildLocation: router.buildLocation,
    matches,
    routeId: match.routeId,
  }
}
