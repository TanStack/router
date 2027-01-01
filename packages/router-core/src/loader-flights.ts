import { SUCCESS, normalize, normalizeError } from './route-hooks'
import type { AnyRouteMatch } from './Matches'
import type { LoadTransaction } from './load-client'
import type { AnyRoute } from './route'
import type { LoaderOutcome } from './route-hooks'
import type { AnyRouter } from './router'

export type LoaderFlight = [
  outcome: Promise<LoaderOutcome>,
  controller: AbortController,
  leases: number,
  matchId: string,
]

export type WorkMatch = AnyRouteMatch & {
  _flight?: LoaderFlight
}

/** Keeps a loader alive. */
export type LoaderUser = WorkMatch | Pick<WorkMatch, '_flight'>

let abortReason: unknown

/**
 * Aborts with the reason of the first abort. Without a reason every `abort()`
 * builds a new exception and captures a stack for it.
 */
export function abort(controller?: AbortController): void {
  if (controller && !controller.signal.aborted) {
    controller.abort(abortReason)
    abortReason ??= controller.signal.reason
  }
}

export function retainLoaders(users: Array<LoaderUser>): void {
  for (const { _flight } of users) {
    if (_flight) {
      _flight[2 /* leases */]++
    }
  }
}

/** From now on no other load can join this loader. */
function closeLoader(router: AnyRouter, flight: LoaderFlight): AbortController {
  if (router._flights!.get(flight[3 /* matchId */]) === flight) {
    router._flights!.delete(flight[3 /* matchId */])
  }
  return flight[1 /* controller */]
}

/**
 * Takes the loaders off their users and ends those without another one. An
 * abort listener can start another load, so everything lets go before the first
 * abort.
 */
export function releaseLoaders(
  router: AnyRouter,
  users: Array<LoaderUser>,
): void {
  const unused: Array<AbortController> = []
  for (const user of users) {
    const flight = user._flight
    user._flight = undefined
    if (flight && !--flight[2 /* leases */]) {
      unused.push(closeLoader(router, flight))
    }
  }
  unused.forEach(abort)
}

/**
 * Shows the progress of a match, or of all matches, where a user can see it.
 * Matches that a user can already hold never change: copies replace them.
 */
export function showFetching(
  router: AnyRouter,
  value: AnyRouteMatch['isFetching'],
  matchId?: string,
): void {
  const changes = (match: AnyRouteMatch) =>
    match.isFetching !== value && (!matchId || match.id === matchId)
  const update = (matches: Array<AnyRouteMatch>) =>
    matches.some(changes)
      ? matches.map((match) =>
          changes(match) ? { ...match, isFetching: value } : match,
        )
      : matches
  router._committed = update(router._committed)
  router.stores.matches.set(update)
}

export function setFetching(
  router: AnyRouter,
  tx: LoadTransaction,
  match: WorkMatch,
  value: AnyRouteMatch['isFetching'],
): void {
  // The commit empties the lane.
  const foreground = tx[3 /* matches */][match.index]
  if (foreground) {
    foreground.isFetching = value
  }
  if (router._tx === tx) {
    showFetching(router, value, match.id)
  }
}

/**
 * Prepares a loader that every load with the same match can join. The registry
 * controls who finds it; the leases of its matches keep it alive.
 */
export function prepareLoader(
  router: AnyRouter,
  route: AnyRoute,
  matchId: string,
  run: (controller: AbortController) => unknown,
  starts: Array<() => void>,
): LoaderFlight {
  const controller = new AbortController()
  const load = async (): Promise<LoaderOutcome> => {
    let outcome: LoaderOutcome
    try {
      // Every load that wanted the data can be gone before the loader starts.
      outcome = normalize(
        controller.signal.aborted ? undefined : await run(controller),
      )
    } catch (cause) {
      outcome = normalize(cause, true)
    }
    if (outcome[0 /* kind */] !== SUCCESS) {
      // The next load calls the loader again.
      closeLoader(router, flight)
      releaseLoaders(
        router,
        router._tx?.[6 /* reserved */].filter(
          (user) => user._flight === flight,
        ) ?? [],
      )
      // Only a failure that a load waits for is reported.
      if (flight[2 /* leases */]) {
        outcome = normalizeError(route, outcome[1])
      }
    }
    return outcome
  }
  const flight: LoaderFlight = [
    new Promise((resolve) => starts.push(() => resolve(load()))),
    controller,
    0,
    matchId,
  ]
  ;(router._flights ??= new Map()).set(matchId, flight)
  return flight
}
