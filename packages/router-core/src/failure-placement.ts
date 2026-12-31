import { isNotFound } from './not-found'
import { ERROR, getRoute } from './route-hooks'
import type { AnyRouteMatch } from './Matches'
import type { WorkMatch } from './loader-flights'
import type { AnyRoute } from './route'
import type { LoaderOutcome } from './route-hooks'
import type { AnyRouter } from './router'

export function isTerminalMatch(match: AnyRouteMatch) {
  return match.status !== 'success' || match._outlet
}

/** Return the structural lane through the first terminal render boundary. */
export function _getRenderedMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  const last = matches.find(isTerminalMatch)
  return last ? matches.slice(0, last.index + 1) : matches
}

/** Return the lane whose document assets belong to the current presentation. */
export function _getAssetMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  const last = matches.find(isTerminalMatch)
  // Below the pending UI of a hydrated page the document can already have the
  // assets of what the first client load shows. Hydration marks where they end.
  return last ? matches.slice(0, last._assetEnd ?? last.index + 1) : matches
}

// The owner is part of the required prefix only when it renders its outlet.
type Boundary = [index: number, requiredEnd: number]

export type IndexedOutcome = [
  index: number,
  outcome: LoaderOutcome,
  boundary?: Boundary,
]

/** The status that a match has in another lane. */
export function statusIn(
  lane: Array<AnyRouteMatch>,
  { id, index }: AnyRouteMatch,
): AnyRouteMatch['status'] | undefined {
  const match = lane[index]
  return match?.id === id ? match.status : undefined
}

/**
 * Chooses the match that displays a failure. The choice stays on the failure
 * for the rest of the load: only the matches down to it load their data.
 */
export function getBoundary(
  router: AnyRouter,
  matches: Array<WorkMatch>,
  indexed: IndexedOutcome,
): Boundary {
  const [source, [, error]] = indexed
  const missing = isNotFound(error)
  // Only an ancestor of the thrower can be handed its miss.
  const target = missing
    ? matches.findIndex(
        (match, index) => index < source && match.routeId === error.routeId,
      )
    : -1
  const start = target < 0 ? source : target
  let index = start
  while (
    index >= 0 &&
    !getRoute(router, matches[index]!).options[
      missing ? 'notFoundComponent' : 'errorComponent'
    ]
  ) {
    index--
  }
  if (index < 0) {
    index = start
  }
  // A targeted layout with its own handler is replaced; the root never is.
  return (indexed[2] = [
    index,
    index < source && (!index || index < start) ? index + 1 : index,
  ])
}

/**
 * An unknown URL is a `notFound()` of the deepest route that can have children.
 * Matching marks that route, this moves the mark to the match that displays it.
 */
export function placeMiss<TMatch extends AnyRouteMatch>(
  router: AnyRouter,
  matches: Array<TMatch>,
  miss: TMatch,
): TMatch {
  const [index] = getBoundary(router, matches, [
    miss.index,
    [ERROR, { isNotFound: true }],
  ])
  miss._outlet = undefined
  matches[index]!._outlet = 'notFound'
  return matches[index]!
}

/**
 * The match that displays a failure. A copy: loaders of children can still hold
 * the match of their parent.
 */
export function displayFailure(
  match: AnyRouteMatch,
  [, [, error], boundary]: IndexedOutcome,
): AnyRouteMatch {
  const outlet = match.index < boundary![1 /* requiredEnd */]
  const missing = isNotFound(error)
  const failure = missing ? 'notFound' : 'error'
  return {
    ...match,
    status: outlet ? 'success' : failure,
    error: missing ? { ...error, routeId: match.routeId } : error,
    _outlet: outlet ? failure : undefined,
  }
}

export function fallbackComponent(router: AnyRouter, match: AnyRouteMatch) {
  const error = (match._outlet || match.status) === 'error'
  return (
    getRoute(router, match).options[
      error ? 'errorComponent' : 'notFoundComponent'
    ] ||
    (router.options as any)[
      error ? 'defaultErrorComponent' : 'defaultNotFoundComponent'
    ]
  )
}

/**
 * Names the route that displays a failure, or the option to set when no
 * component of the application displays it. Only for development.
 */
export function warnFailure(
  router: AnyRouter,
  route: AnyRoute,
  missing: boolean,
  error?: unknown,
): void {
  const defaults = router.options as any
  if (!missing) {
    console.warn(
      route.options.errorComponent || defaults.defaultErrorComponent
        ? `Warning: Error in route match: ${route.id}`
        : `Warning: The following error wasn't caught by any route! The built-in view replaces the route "${route.id}". At the very least, consider setting an 'errorComponent' in your RootRoute!`,
      error,
    )
  } else if (
    !(route.options.notFoundComponent || defaults.defaultNotFoundComponent)
  ) {
    console.warn(
      `Warning: A notFoundError was encountered on the route with ID "${route.id}", but a notFoundComponent option was not configured, nor was a router level defaultNotFoundComponent configured. Consider configuring at least one of these to avoid TanStack Router's overly generic defaultNotFoundComponent (<p>Not Found</p>)`,
    )
  }
}

/**
 * No error boundary catches a load error, so the router reports the one that
 * published matches display. In a microtask, because a callback that throws
 * must not end the load.
 */
export function reportError(
  router: AnyRouter,
  matches: Array<AnyRouteMatch>,
): void {
  const match = matches.find(isTerminalMatch)
  if (match && (match._outlet || match.status) === 'error') {
    const route = getRoute(router, match)
    const report = (error: unknown) => {
      if (process.env.NODE_ENV !== 'production') {
        warnFailure(router, route, false, error)
      }
      ;(route.options.onCatch ?? (router.options as any).defaultOnCatch)?.(
        error,
        {},
      )
    }
    queueMicrotask(
      () => router._report?.(report, match.error) ?? report(match.error),
    )
  }
}
