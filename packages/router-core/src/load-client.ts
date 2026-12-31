// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isNotFound } from './not-found'
import { isRedirect } from './redirect'
import {
  getLocationChangeInfo,
  lifecycleEnd,
  runRouteLifecycle,
} from './router'
import { dehydrateSsrMatchId } from './ssr/ssr-match-id'
import { isPromise } from './utils'
import type { GLOBAL_SEROVAL, GLOBAL_TSR } from './ssr/constants'
import type { TsrSsrGlobal } from './ssr/types'
import type { ParsedLocation } from './location'
import type { NavigateOptions } from './link'
import type { AnyRouteMatch } from './Matches'
import type { NotFoundError } from './not-found'
import type {
  AnyRoute,
  LoaderFnContext,
  PreloadableObj,
  RouteContextOptions,
  RouteLoaderFn,
} from './route'
import type { AnyRedirect } from './redirect'
import type { AnyRouter, RouterCore, TrailingSlashOption } from './router'
import type { RoutePaths } from './routeInfo'
import type { RouterHistory } from '@tanstack/history'

export function replaceRouteChunk(
  route: AnyRoute,
  lazyFn: AnyRoute['lazyFn'],
): void {
  route.lazyFn = lazyFn ?? route.lazyFn
  route._lazy = undefined
}

export function preloadComponent(
  component: unknown,
  signal?: AbortSignal,
  notify?: () => void,
): Promise<void> | undefined {
  // Lazy components surface import errors at render time. The loader only
  // needs to know when preparation settled, never the imported value.
  const done = () => notify?.()
  let work: Promise<void> | undefined
  try {
    work = (component as PreloadableObj | undefined)?.preload?.()
  } catch {}
  if (!work) {
    done()
    return
  }
  return (signal ? waitFor(work, signal) : work).then(done, done)
}

function preloadPair(page: unknown, fallback: unknown) {
  const first = preloadComponent(page)
  const second = preloadComponent(fallback)
  return first && second ? first.then(() => second) : (first ?? second)
}

export function preparePending(router: AnyRouter, route: AnyRoute) {
  return preloadComponent(
    route.options.pendingComponent ??
      (router.options as any).defaultPendingComponent,
  )
}

export function loadRouteChunk(route: AnyRoute): Promise<void> | undefined {
  const prepare = () =>
    preloadPair(route.options.component, route.options.pendingComponent)
  const loading = loadOptions(route)
  return loading ? loading.then(prepare) : prepare()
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

function hasOutlet(match: AnyRouteMatch) {
  return match._notFound || match._error
}

export function isTerminalMatch(match: AnyRouteMatch) {
  return match.status !== 'success' || hasOutlet(match)
}

/** Return the structural lane through the first terminal render boundary. */
export function _getRenderedMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  const end = matches.findIndex(isTerminalMatch) + 1
  return end && end < matches.length ? matches.slice(0, end) : matches
}

/**
 * Truthy when the transaction publishing `location` leaves `routeId` out of its
 * matches, so subscribers scoped to that route can skip the publication: the
 * route unmounts when the transaction commits, and a transaction that ends
 * otherwise is superseded or redirected by a newer publication. Only valid
 * synchronously inside the publication: the transaction's matches are emptied
 * at commit and before following a redirect. Publications without a matching
 * transaction (hydration) and scopes without a route never depart.
 */
export function _isRouteDeparting(
  router: AnyRouter,
  routeId: string | undefined,
  location: ParsedLocation,
): unknown {
  const tx = router._tx
  return (
    routeId &&
    tx?.[2 /* location */] === location &&
    !tx[3 /* matches */].some((match) => match.routeId === routeId)
  )
}

/** Return the lane whose document assets belong to the current presentation. */
export function _getAssetMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  let end = matches.length
  for (let index = 0; index < end; index++) {
    const match = matches[index]!
    // `_assetEnd` is only ever set on hydration presentation clones that are
    // `status: 'pending'`, `ssr: 'data-only'`, error-free, and not not-found
    // (see hydrate.ts), and commits clear it — so its presence alone is the guard.
    if (match._assetEnd !== undefined) {
      end = Math.min(end, Math.max(index + 1, match._assetEnd))
      continue
    }
    if (isTerminalMatch(match)) {
      end = index + 1
      break
    }
  }
  // `end` only ever shrinks to `index + 1 >= 1`, so no zero guard is needed.
  return end < matches.length ? matches.slice(0, end) : matches
}

export const SUCCESS = 0
export const ERROR = 1
const NOT_FOUND = 2
// Control outcomes stay contiguous so the hot path can test them together.
export const REDIRECTED = 3
const CANCELED = 4
const CANCELED_OUTCOME: [kind: typeof CANCELED] = [CANCELED]
const IMPORTED: [kind: typeof SUCCESS, data: undefined] = [SUCCESS, undefined]

type RedirectOutcome = [
  kind: typeof REDIRECTED,
  redirect: AnyRedirect,
  // Present once the redirect is resolved against the lane that threw it.
  location?: ParsedLocation,
]

type LoaderOutcome =
  | [kind: typeof SUCCESS, data: unknown]
  | [kind: typeof ERROR, error: unknown]
  | [kind: typeof NOT_FOUND, error: NotFoundError]
  | [kind: typeof CANCELED]
  | RedirectOutcome

/** Ends a lane without a commit: a redirect to follow, or a superseded lane. */
type ControlOutcome = RedirectOutcome | [kind: typeof CANCELED]

// The owner is part of the required prefix only when it renders its outlet.
type Boundary = [index: number, requiredEnd: number]

export type IndexedOutcome = [
  index: number,
  outcome: LoaderOutcome,
  boundary?: Boundary,
]

export type LoaderFlight = [
  outcome: Promise<LoaderOutcome>,
  controller: AbortController,
  leases: number,
]

type WorkMatch = AnyRouteMatch & {
  _flight?: LoaderFlight
}

declare const settled: unique symbol

/**
 * A match that holds the outcome of its loader. Only `settleInto` grants this
 * type, so the compiler rejects caching a match before its loader settled.
 * It does not exist at runtime.
 */
type SettledMatch = WorkMatch & { readonly [settled]: true }

export type LoadTransaction = [
  controller: AbortController,
  redirects: number,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  startedAt: number,
  done: Promise<void>,
  /**
   * Dev-only HMR refresh mode. Presence forces successor rematerialization
   * until this publication is acknowledged. The optional hydration handoff is
   * retired when the refresh publishes.
   */
  refresh?: [handoff: NonNullable<AnyRouter['_handoff']> | undefined],
  planning?: boolean,
]

export type PendingSession = [
  generation: LoadTransaction,
  boundaryId: string,
  /** Pending reveal time until acknowledged, then minimum-visible-until time. */
  deadline: number,
  revealTimer?: ReturnType<typeof setTimeout>,
  ack?: Promise<boolean> | true,
  component?: unknown,
]

type CoordinatorRouter = AnyRouter & {
  /** Active speculative lanes retained for cancellation, invalidation, and cache clearing. */
  _preloads?: Map<AbortController, Array<AnyRouteMatch>>
  _refreshNextLoad?: boolean
}

/** A loader or route-file import that the lane waits for. */
type LoaderTask = [index: number, outcome: Promise<LoaderOutcome>]

/** A loader that refreshes stale data into a private copy of its match. */
type RefreshTask = [...LoaderTask, candidate: WorkMatch]

/**
 * Publishes the background refresh of a lane once that lane is committed. It
 * drops the refresh when the lane is not, or no longer, the committed one.
 */
type Refresh = () => Promise<void>

export function waitFor<T>(
  value: T | PromiseLike<T>,
  signal: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal)
    if (signal.aborted) {
      abort()
    }
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve(value)
      .then(resolve, reject)
      // Both settlement callbacks return normally, so this chain fulfills.
      .then(() => signal.removeEventListener('abort', abort))
  })
}

export function getRoute(router: AnyRouter, match: WorkMatch): AnyRoute {
  return (router.routesById as Record<string, AnyRoute>)[match.routeId]!
}

function normalize(value: unknown, rejected: boolean): LoaderOutcome {
  if (isRedirect(value)) {
    return [REDIRECTED, value]
  }
  if (isNotFound(value)) {
    return [NOT_FOUND, value]
  }
  if (!rejected) {
    return [SUCCESS, value]
  }
  return [ERROR, value]
}

export function normalizeError(route: AnyRoute, cause: unknown): LoaderOutcome {
  let outcome = normalize(cause, true)
  if (outcome[0 /* kind */] !== ERROR) {
    return outcome
  }
  try {
    route.options.onError?.(outcome[1 /* error */])
  } catch (onErrorCause) {
    outcome = normalize(onErrorCause, true)
  }
  return outcome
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

function releaseOwnedFlight(
  router: AnyRouter,
  match: WorkMatch,
  flight?: LoaderFlight,
): AbortController | undefined {
  if (!flight || --flight[2 /* leases */]) {
    return
  }
  if (router._flights?.get(match.id) === flight) {
    const current = router._tx
    if (
      current?.[7 /* planning */] &&
      current[3 /* matches */].some(
        (candidate) => candidate !== match && candidate.id === match.id,
      )
    ) {
      // A transaction that has not planned its loaders yet may still adopt
      // this one. Planning retires what it did not adopt.
      return
    }
    router._flights.delete(match.id)
  }
  return flight[1 /* controller */]
}

function releaseFlight(router: AnyRouter, match: WorkMatch): void {
  const flight = match._flight
  match._flight = undefined
  releaseOwnedFlight(router, match, flight)?.abort()
}
/** Releases the loaders of matches that are no longer used. */
function transferMatchResources(
  router: AnyRouter,
  previous: Array<AnyRouteMatch>,
  retained?: Map<string, AnyRouteMatch>,
  previousCache?: Map<string, AnyRouteMatch>,
): void {
  const abort: Array<AbortController> = []
  const detach = (match: WorkMatch) => {
    const flight = match._flight
    if (flight && retained?.get(match.id) !== match) {
      match._flight = undefined
      const controller = releaseOwnedFlight(router, match, flight)
      if (controller) {
        abort.push(controller)
      }
    }
  }
  previousCache?.forEach(detach)
  previous.forEach(detach)
  for (const controller of abort) {
    controller.abort()
  }
}

function acquireMatchResources(matches: Array<AnyRouteMatch>): void {
  for (const match of matches as Array<WorkMatch>) {
    const flight = match._flight
    if (flight) {
      flight[2 /* leases */]++
    }
  }
}

function setFetching(
  router: AnyRouter,
  match: WorkMatch,
  value: AnyRouteMatch['isFetching'],
  owner?: AbortController,
): void {
  if (owner) {
    match.isFetching = value
    const tx = router._tx
    if (tx?.[0 /* controller */] !== owner) {
      return
    }
    // A background candidate and its still-private foreground match must
    // change phase together. The transaction releases this array at commit.
    const foreground = tx[3 /* matches */][match.index]
    if (foreground && foreground !== match) {
      foreground.isFetching = value
    }
  }
  const store = router.stores.byRoute.get(match.routeId)
  const presented = store?.get()
  if (presented?.id === match.id && presented.isFetching !== value) {
    store!.set({ ...presented, isFetching: value })
  }
}

function settleInto(
  match: WorkMatch,
  result: LoaderOutcome,
  preload: boolean,
): asserts match is SettledMatch {
  if (result[0 /* kind */] === REDIRECTED) {
    return
  }
  // Reduction installs only the selected terminal failure. Every other
  // settled attempt remains a renderable, stale match in that lane.
  match.status = 'success'
  if (result[0 /* kind */] === SUCCESS) {
    match.loaderData = result[1 /* data */]
    match.invalid = false
    match.updatedAt = Date.now()
    match.preload = preload
  } else {
    match.invalid = true
  }
}

function cacheLoaderMatch(
  router: AnyRouter,
  match: SettledMatch,
  planned: AnyRouteMatch | undefined,
): void {
  const current = router._cache.get(match.id) as WorkMatch | undefined
  if (
    current !== planned ||
    router._committed.some(
      (candidate) =>
        candidate.id === match.id &&
        (candidate as WorkMatch)._flight === match._flight,
    )
  ) {
    return
  }
  const cached = { ...match, context: {} }
  if (cached._flight) {
    cached._flight[2 /* leases */]++
  }
  router._cache.set(match.id, cached)
  if (current) {
    releaseFlight(router, current)
  }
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
  const [source, outcome] = indexed
  const missing = outcome[0] === NOT_FOUND
  // Only an ancestor of the thrower can be handed its miss.
  const target = missing
    ? matches.findIndex(
        (match, index) =>
          index < source && match.routeId === outcome[1].routeId,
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
  const [index] = getBoundary(router, matches, [miss.index, [NOT_FOUND, {}]])
  miss._notFound = false
  matches[index]!._notFound = true
  return matches[index]!
}

export function installFailure(
  matches: Array<AnyRouteMatch>,
  [, outcome, boundary]: IndexedOutcome,
) {
  const [index, end] = boundary!
  const outlet = index < end
  // Keep the parent's own loader result intact for parentMatchPromise.
  const match = { ...matches[index]! }
  const missing = outcome[0] === NOT_FOUND
  match._notFound = outlet && missing
  match._error = outlet && !missing
  match.status = outlet ? 'success' : missing ? 'notFound' : 'error'
  match.error = missing ? { ...outcome[1], routeId: match.routeId } : outcome[1]
  matches[index] = match
  return match
}

export function fallbackComponent(router: AnyRouter, match: AnyRouteMatch) {
  const error = match._error || match.status === 'error'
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
 * No error boundary catches a load error, so the router reports the one that
 * published matches display. In a microtask, because a callback that throws
 * must not end the load.
 */
function reportError(router: AnyRouter, matches: Array<AnyRouteMatch>): void {
  const match = matches.find(isTerminalMatch)
  if (match?._error || match?.status === 'error') {
    const report = (error: unknown) => {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(`Warning: Error in route match: ${match.id}`, error)
      }
      ;(
        getRoute(router, match).options.onCatch ??
        (router.options as any).defaultOnCatch
      )?.(error, {})
    }
    queueMicrotask(
      () => router._report?.(report, match.error) ?? report(match.error),
    )
  }
}

/**
 * Resolves with the failure that decides a batch of loaders: a redirect or
 * cancellation as soon as it happens, otherwise the shallowest failed route.
 */
async function settleTasks(
  tasks: Array<LoaderTask | RefreshTask>,
  failure?: IndexedOutcome,
  // A background refresh ignores what the committed lane does not show.
  visibleEnd = Infinity,
): Promise<IndexedOutcome | undefined> {
  try {
    await Promise.all(
      tasks.map(([index, work]) =>
        work.then((outcome) => {
          if (outcome[0] === SUCCESS || index >= visibleEnd) {
            return
          }
          if (outcome[0] >= REDIRECTED) {
            throw [index, outcome]
          }
          // Nothing beneath the shallowest failed route is visible.
          if (!failure || index < failure[0]) {
            failure = [index, outcome]
          }
        }),
      ),
    )
  } catch (cause) {
    return cause as IndexedOutcome
  }
  return failure
}

async function projectLane(
  router: AnyRouter,
  matches: Array<AnyRouteMatch>,
  signal: AbortSignal,
  start = 0,
  end = matches.length,
): Promise<void> {
  for (let index = start; index < end && !signal.aborted; index++) {
    const match = matches[index]!
    const routeOptions = getRoute(router, match).options
    if (routeOptions.head || routeOptions.scripts) {
      try {
        const context = {
          ssr: router.options.ssr,
          matches,
          match,
          params: match.params,
          loaderData: match.loaderData,
        }
        let head = routeOptions.head?.(context)
        let scripts = routeOptions.scripts?.(context)
        // Most head functions are synchronous and need no extra turn.
        if (isPromise(head) || isPromise(scripts)) {
          ;[head, scripts] = await waitFor(Promise.all([head, scripts]), signal)
        }
        match.meta = head?.meta
        match.links = head?.links
        match.headScripts = head?.scripts
        match.styles = head?.styles
        match.scripts = scripts
      } catch (cause) {
        // An aborted wait ends the loop.
        if (cause !== signal) {
          console.error(cause)
        }
      }
    }
    if (isTerminalMatch(match)) {
      break
    }
  }
}

/**
 * Loads one lane: guards in route order, then loaders and route code together.
 * Resolves with a redirect or a cancellation, or with nothing once `matches`
 * can be committed. A navigation that shows stale data also gets the function
 * that finishes its background refresh.
 */
async function executeClientLane(
  router: AnyRouter,
  controller: AbortController,
  redirects: number,
  location: ParsedLocation,
  matches: Array<WorkMatch>,
  // Only a navigation has a transaction: a preload has none.
  tx?: LoadTransaction,
  sync?: boolean,
  forceStaleReload?: boolean,
  resolvedPrefix?: number,
): Promise<ControlOutcome | Refresh | undefined> {
  if (resolvedPrefix === matches.length) {
    return
  }
  const signal = controller.signal
  const preload = !tx
  // The committed page. A match below a failure is not on it.
  const base = _getRenderedMatches(router._committed)
  const presented = _getRenderedMatches(router.stores.published.get())
  // Whether the lane has a failure or an unknown URL to show.
  let failed: unknown
  const onReady = tx && (() => offerPending(router, tx, retainedEnd, failed))
  const tasks: Array<LoaderTask> = []
  // Page code that the matches of the lane render with.
  const pages: Array<[index: number, ready: Promise<void>]> = []
  // Loaders that refresh stale data while the lane already shows it.
  const refreshes: Array<RefreshTask> = []
  let refreshed: Promise<IndexedOutcome | undefined>
  // The matches before it stay on screen while the lane loads.
  let retainedEnd: number
  // What the loader of the next planned match is handed as its parent.
  let parentLoad: Promise<LoaderOutcome> | undefined
  let parentCandidate: WorkMatch | undefined

  // A redirect that cannot be followed is an error of its route.
  const resolve = (route: AnyRoute, outcome: LoaderOutcome): LoaderOutcome => {
    for (
      let again = false;
      outcome[0 /* kind */] === REDIRECTED;
      again = true
    ) {
      const redirect = outcome[1 /* redirect */]
      const redirectOptions = redirect.options
      try {
        if (redirectOptions.href || redirect.headers.has('Location')) {
          router.resolveRedirect(redirect)
          if (redirectOptions.reloadDocument) {
            return outcome
          }
        }
        if (redirectOptions.reloadDocument) {
          if (preload) {
            return outcome
          }
        } else if (redirects >= 20) {
          throw new Error('Too many redirects')
        }
        const target = router.buildLocation({
          ...redirectOptions,
          _fromLocation: location,
          _includeValidateSearch: true,
        })
        const publicLocation = target.maskedLocation ?? target
        if (publicLocation.external || redirectOptions.reloadDocument) {
          // A destination that leaves the app resolves to an href.
          redirect.headers.set('Location', publicLocation.publicHref)
          router.resolveRedirect(redirect)
          return outcome
        }
        return [REDIRECTED, redirect, target]
      } catch (cause) {
        outcome = again ? [ERROR, cause] : normalizeError(route, cause)
      }
    }
    failed ||= outcome[0 /* kind */]
    return outcome
  }

  const fail = (route: AnyRoute, cause: unknown): LoaderOutcome =>
    signal.aborted
      ? CANCELED_OUTCOME
      : resolve(route, normalizeError(route, cause))

  const loaderContext = (
    match: WorkMatch,
    route: AnyRoute,
    abortController: AbortController,
    parentMatchPromise: Promise<WorkMatch> | undefined,
  ): LoaderFnContext => ({
    ...baseContext(router, location, match, abortController, preload),
    deps: match.loaderDeps,
    parentMatchPromise: parentMatchPromise as any,
    context: match.context,
    route,
    ...router.options.additionalContext,
  })

  // Joins the running loader of a match, or starts it, and waits for it.
  const load = async (
    match: WorkMatch,
    route: AnyRoute,
    loader: RouteLoaderFn<any>,
    parentMatchPromise: Promise<WorkMatch> | undefined,
  ): Promise<LoaderOutcome> => {
    if (signal.aborted) {
      return CANCELED_OUTCOME
    }
    let flight = match._flight
    setFetching(router, match, 'loader', controller)
    try {
      if (!flight) {
        const abortController = new AbortController()
        const settle = (value: unknown, rejected: boolean): LoaderOutcome => {
          const result = normalize(value, rejected)
          // The registry controls discovery; leases keep current consumers
          // sharing the same terminal outcome.
          if (
            result[0 /* kind */] !== SUCCESS &&
            router._flights?.get(match.id) === flight
          ) {
            router._flights!.delete(match.id)
            if (!flight![2 /* leases */]) {
              abortController.abort()
            }
          }
          return result[0 /* kind */] === ERROR && flight![2 /* leases */]
            ? normalizeError(route, result[1 /* error */])
            : result
        }
        flight = [
          Promise.resolve()
            .then(() => {
              if (!flight![2 /* leases */] && abortController.signal.aborted) {
                return
              }
              return loader(
                loaderContext(
                  match,
                  route,
                  abortController,
                  parentMatchPromise,
                ),
              )
            })
            .then(
              (value) => settle(value, false),
              (cause) => settle(cause, true),
            ),
          abortController,
          1,
        ]
        ;(router._flights ??= new Map()).set(match.id, flight)
      }
      match._flight = flight
      match.abortController = flight[1 /* controller */]
      return resolve(route, await waitFor(flight[0 /* outcome */], signal))
    } catch {
      // Only the abort of this lane ends the wait early.
      releaseFlight(router, match)
      return CANCELED_OUTCOME
    } finally {
      setFetching(router, match, false, controller)
    }
  }

  // Decides how a match gets its data, then starts that work and the import
  // of its route code.
  const plan = (index: number): void => {
    const match = matches[index]!
    const route = getRoute(router, match)
    const routeOptions = route.options
    const routeLoader = routeOptions.loader
    const successful = match.status === 'success'
    const preloadable = !preload || routeOptions.preload !== false
    const parent = parentCandidate ?? matches[index - 1]
    const parentLoaded = parentLoad
    parentLoad = parentCandidate = undefined
    let semanticParent: Promise<WorkMatch> | undefined
    // Even a warm parent delivers asynchronously so observers cannot
    // supersede this lane before the child loader starts.
    const readParent = () =>
      parent &&
      (semanticParent ??= Promise.resolve(parentLoaded).then(() => parent))
    // A match that is new to the lane always loads.
    let reload = !successful
    let reloadFailure: LoaderOutcome | undefined
    let loader: RouteLoaderFn<any> | undefined
    let plannedCacheMatch: AnyRouteMatch | undefined
    // A loader that another lane already runs for this match.
    let donor: LoaderFlight | undefined
    let background = false
    if (routeLoader) {
      const isLoaderFn = typeof routeLoader === 'function'
      loader = isLoaderFn ? routeLoader : routeLoader.handler
      plannedCacheMatch = router._cache.get(match.id)
      let configured
      if (successful) {
        try {
          configured = routeOptions.shouldReload
          if (typeof configured === 'function') {
            configured = configured(
              loaderContext(match, route, controller, readParent()),
            )
          }
          const staleAge =
            preload || match.preload
              ? (routeOptions.preloadStaleTime ??
                router.options.defaultPreloadStaleTime ??
                30_000)
              : (routeOptions.staleTime ?? router.options.defaultStaleTime ?? 0)
          reload = !!(
            match.invalid ||
            configured ||
            (configured === undefined &&
              Date.now() - match.updatedAt >= staleAge &&
              // Stale data that is already shown stays until its URL is visited
              // again.
              (forceStaleReload || base[index]?.id !== match.id))
          )
        } catch (cause) {
          match.invalid = true
          releaseFlight(router, match)
          reloadFailure = fail(route, cause)
        }
      }
      // Normal navigation can adopt a running generation without starting a reload.
      if (
        !reloadFailure &&
        preloadable &&
        (reload || (!preload && configured === undefined)) &&
        !(
          process.env.NODE_ENV !== 'production' && router._tx?.[6 /* refresh */]
        )
      ) {
        const flight = router._flights?.get(match.id)
        if (flight !== match._flight) {
          donor = flight
        }
      }
      // Stale data stays on screen while its loader runs.
      background = !!(
        preloadable &&
        (reload || donor) &&
        'loaderData' in match &&
        successful &&
        !preload &&
        !sync &&
        ((isLoaderFn ? undefined : routeLoader.staleReloadMode) ??
          router.options.defaultStaleReloadMode) !== 'blocking'
      )
    } else {
      // Without a loader there is nothing to refresh.
      match.invalid = false
    }
    const blocking = preloadable && (reload || !!donor) && !background
    // Pending UI only follows matches that are not on screen yet.
    const notify = index >= retainedEnd ? onReady : undefined
    if (donor) {
      donor[2 /* leases */]++
    }
    if (blocking) {
      const acceptedFlight = match._flight
      match._flight = donor
      releaseOwnedFlight(router, match, acceptedFlight)?.abort()
      // A mounted success remains renderable while its loader revalidates. Every
      // non-retained blocking generation presents pending state.
      if (index >= retainedEnd) {
        match.status = 'pending'
      }
    }
    // Whichever finishes first, the page and its data must both be ready
    // before pending UI can move on to the next match.
    let waitingForBoth = false
    const ready = () => {
      if (waitingForBoth) {
        waitingForBoth = false
      } else {
        match.status = 'success'
        notify?.()
      }
    }
    const target = background
      ? { ...match, status: 'pending' as const, preload: false, _flight: donor }
      : match
    const accept = (result: LoaderOutcome) => {
      settleInto(target, result, preload)
      if (!background && result[0 /* kind */] === SUCCESS && !signal.aborted) {
        if (routeLoader) {
          cacheLoaderMatch(router, target, plannedCacheMatch)
        }
        if (waitingForBoth) {
          waitingForBoth = false
          match.status = 'pending'
        } else if (routeLoader) {
          notify?.()
        }
      }
      return result
    }
    // Component preparation may join a blocking flight or supersede the
    // navigation before its private refresh starts.
    const startLoader = () =>
      load(target, route, loader!, readParent()).then(accept)
    const outcome = reloadFailure
      ? Promise.resolve(reloadFailure)
      : blocking && loader
        ? startLoader()
        : undefined
    const lazy = loadOptions(route)
    if (
      lazy ||
      (routeOptions.component as PreloadableObj | undefined)?.preload ||
      (routeOptions.pendingComponent as PreloadableObj | undefined)?.preload
    ) {
      const pageReady = blocking && index >= retainedEnd ? ready : undefined
      waitingForBoth = !!pageReady
      const open = () => {
        // A spinner may become visible during the load, but its code is not
        // needed to commit the page or its fallback.
        const shown = lazy ? notify : undefined
        void preloadComponent(
          routeOptions.pendingComponent,
          shown && signal,
          shown,
        )
        return preloadComponent(routeOptions.component, signal, pageReady)
      }
      let page: Promise<void> | undefined
      if (lazy) {
        const imported = waitFor(lazy, signal)
        // The page is not prepared without its options.
        page = imported.then(open, () => {})
        // A failed options import is the load error of its route.
        tasks.push([
          index,
          imported.then(
            () => IMPORTED,
            (cause) => fail(route, cause),
          ),
        ])
      } else {
        page = open()
      }
      if (page) {
        pages.push([index, page])
      }
    }
    if (blocking && !outcome) {
      accept([SUCCESS, undefined])
    }
    if (background) {
      match.invalid = false
      parentCandidate = target
      refreshes.push([index, (parentLoad = startLoader()), target])
    } else if (outcome) {
      tasks.push([index, (parentLoad = outcome)])
    }
  }

  // Puts a failure on the match that displays it and waits for the code that
  // the visible matches need. Resolves with a redirect or cancellation.
  const place = async (
    lane: Array<WorkMatch>,
    failure: IndexedOutcome | undefined,
    planned?: WorkMatch,
  ): Promise<ControlOutcome | undefined> => {
    let end = lane.length
    if (failure) {
      if (failure[1 /* outcome */][0 /* kind */] >= REDIRECTED) {
        return failure[1 /* outcome */] as ControlOutcome
      }
      end = (failure[2 /* boundary */] ?? getBoundary(router, lane, failure))[1]
      const source = lane[failure[0 /* index */]]!
      if (!('loaderData' in source)) {
        // The next load must not render it without data.
        source.status = 'pending'
      }
      planned = installFailure(lane, failure)
    }
    if (planned) {
      onReady?.()
    }
    // The fallback and the pages above it load together.
    const fallback =
      planned && preloadComponent(fallbackComponent(router, planned))
    const waits = fallback ? [fallback] : []
    for (const [index, page] of pages) {
      if (index < end) {
        waits.push(page)
      }
    }
    if (waits.length) {
      await waitFor(Promise.all(waits), signal)
    }
    return
  }

  // Releases the loaders of a refresh that will not be published.
  const drop = () =>
    transferMatchResources(
      router,
      refreshes.splice(0).map((task) => task[2 /* candidate */]),
    )

  const refresh: Refresh = async () => {
    // Only the lane that is still on screen can be refreshed.
    const current = () => router._tx === tx && router._committed === matches
    const failure = current() ? await refreshed : undefined
    const control =
      failure && failure[1 /* outcome */][0 /* kind */] >= REDIRECTED
        ? failure[1 /* outcome */]
        : undefined
    if (control || !current()) {
      drop()
      if (control?.[0 /* kind */] === REDIRECTED && current()) {
        await followRedirect(router, tx!, control)
      }
      return
    }
    // The committed matches stay as they are: the refresh publishes copies.
    const next: Array<WorkMatch> = matches.map((match) => ({ ...match }))
    acquireMatchResources(next)
    for (const [index, , candidate] of refreshes) {
      const match = next[index]!
      if (candidate.status === 'pending') {
        // The redirect of a match that is not shown keeps the accepted data.
        releaseFlight(router, candidate)
        match.isFetching = false
        continue
      }
      releaseFlight(router, match)
      next[index] =
        !failure && isTerminalMatch(match)
          ? {
              ...candidate,
              status: match.status,
              error: match.error,
              _error: match._error,
              _notFound: match._notFound,
            }
          : candidate
    }
    try {
      if (failure) {
        await place(next, failure)
      }
    } catch (cause) {
      transferMatchResources(router, next)
      if (cause === signal) {
        return
      }
      throw cause
    }
    await projectLane(router, next, signal)
    if (!current()) {
      transferMatchResources(router, next)
      return
    }
    for (const match of next) {
      const cached = router._cache.get(match.id) as WorkMatch | undefined
      if (cached?._flight && cached._flight === match._flight) {
        router._cache.delete(match.id)
        releaseFlight(router, cached)
      }
    }
    publishMatches(router, next)
    if (failure) {
      reportError(router, next)
    }
    transferMatchResources(router, matches)
  }

  try {
    const start = resolvedPrefix ?? 0
    let planned = matches.find(hasOutlet)
    if (planned) {
      failed = true
      const files = importViews(router, matches, planned.index)
      if (files) {
        await waitFor(files, signal)
      }
      planned = placeMiss(router, matches, planned)
    }
    let end = planned ? planned.index + 1 : matches.length
    retainedEnd = planned?.index ?? end
    let failure: IndexedOutcome | undefined
    for (let index = 0; index < end; index++) {
      const match = matches[index]!
      if (index < retainedEnd) {
        const committed = base[index]
        const visible = presented[index]
        if (
          committed?.id !== match.id ||
          committed.status !== 'success' ||
          match.preload ||
          visible?.id !== match.id ||
          visible.status !== 'success'
        ) {
          retainedEnd = index
        } else if (hasOutlet(committed)) {
          retainedEnd = index + 1
        }
      }
      if (index < start) {
        continue
      }
      const route = getRoute(router, match)
      const parentContext =
        matches[index - 1]?.context ?? router.options.context ?? {}
      const previous = match.status
      match.abortController = controller
      try {
        const context = !match._ctx && route.options.context
        const common =
          context || route.options.beforeLoad
            ? hookContext(router, location, matches, match, controller, preload)
            : undefined
        if (context) {
          match._ctx =
            context({
              ...common!,
              deps: match.loaderDeps,
              context: parentContext,
            } satisfies RouteContextOptions<any, any, any, any, any>) || {}
        }
        match.context = { ...parentContext, ...match._ctx }
        if (signal.aborted) {
          return CANCELED_OUTCOME
        }
        const validation = match.paramsError ?? match.searchError
        if (validation !== undefined) {
          throw validation
        }
        const beforeLoad = route.options.beforeLoad
        if (!beforeLoad) {
          continue
        }
        if (index >= retainedEnd) {
          match.status = 'pending'
          onReady?.()
        }
        let result = beforeLoad({
          ...common!,
          search: match.search,
          context: match.context,
          ...router.options.additionalContext,
        })
        // A synchronous guard costs no turn.
        if (isPromise(result)) {
          setFetching(router, match, 'beforeLoad', controller)
          result = await waitFor(result, signal)
        }
        if (signal.aborted) {
          return CANCELED_OUTCOME
        }
        if (isRedirect(result) || isNotFound(result)) {
          throw result
        }
        match.context = { ...match.context, ...result }
      } catch (cause) {
        releaseFlight(router, match)
        failure = [index, fail(route, cause)]
        break
      } finally {
        // Without its guard a page is not shown, not even if it has data.
        match.status = failure ? 'pending' : previous
        if (match.isFetching) {
          setFetching(router, match, false, controller)
        }
      }
    }
    if (failure) {
      end = 0
      if (failure[1 /* outcome */][0 /* kind */] < REDIRECTED) {
        const source = failure[0 /* index */]
        const files = importViews(router, matches, source)
        if (files) {
          onReady?.()
          await waitFor(files, signal)
        }
        // Nothing below the match that displays a guard failure is loaded.
        end = Math.min(source, getBoundary(router, matches, failure)[0] + 1)
      }
    }
    // Claim predecessor flights before yielding on a synchronous branch.
    if (tx) {
      tx[7 /* planning */] = false
    }
    for (let index = start; index < end && !signal.aborted; index++) {
      plan(index)
    }
    const waits = tasks.length || pages.length
    if (waits || router._pending) {
      // A fallback that an earlier load shows follows this load.
      onReady?.()
    }
    // A synchronous successor can still claim an unused reservation during
    // this turn. Serial failures never delay planning the required prefix.
    if (tx && router._flights?.size) {
      await Promise.resolve()
      if (!signal.aborted) {
        const abort: Array<AbortController> = []
        for (const [id, flight] of router._flights) {
          if (!flight[2 /* leases */]) {
            router._flights.delete(id)
            abort.push(flight[1 /* controller */])
          }
        }
        for (const abortController of abort) {
          abortController.abort()
        }
      }
    }
    // A lane without loaders, imports or failures is ready as matched.
    if (waits || failure || planned) {
      const control = await place(
        matches,
        await settleTasks(tasks, failure),
        planned,
      )
      if (control) {
        drop()
        return control
      }
    }
  } catch (cause) {
    drop()
    if (cause === signal) {
      return CANCELED_OUTCOME
    }
    throw cause
  }
  if (signal.aborted) {
    drop()
    return CANCELED_OUTCOME
  }
  if (refreshes.length) {
    // Settles while the lane commits, so a finished refresh publishes at once.
    refreshed = settleTasks(
      refreshes,
      undefined,
      _getRenderedMatches(matches).length,
    )
  }
  await projectLane(router, matches, signal)
  return refreshes.length ? refresh : undefined
}

/**
 * Waits for `pendingMs`, then presents the complete lane. Rendering applies the
 * selected boundary cutoff while retaining every match's structural state.
 * A replacement load for the same match keeps the timer; choosing a different
 * match resets it. `pendingMinMs` starts after the fallback renders.
 * With `later`, it appears a task later at the earliest: a load that has failed
 * and can end in this turn shows no fallback.
 */
function offerPending(
  router: AnyRouter,
  tx: LoadTransaction,
  retainedEnd = 0,
  later?: unknown,
): void {
  if (router._tx !== tx) {
    return
  }
  const matches = tx[3 /* matches */]
  const presented = _getRenderedMatches(router.stores.published.get())
  let session = router._pending
  for (let index = 0; index < matches.length; index++) {
    const match = matches[index]!
    const success = !isTerminalMatch(match)
    const visible = presented[index]
    const presentedPending =
      visible?.id === match.id && visible.status === 'pending'
    if (success && !presentedPending) {
      continue
    }
    // A failure or an unknown URL waits for nothing itself.
    const placed = !success && match.status !== 'pending'
    if (
      index < retainedEnd ||
      // The pending UI that this load shows stays until the failure is shown.
      (placed && session?.[0 /* generation */] === tx && session[4 /* ack */])
    ) {
      return
    }
    const route = getRoute(router, match as WorkMatch)
    const delay =
      success || (match.invalid && !placed)
        ? 0
        : (route.options.pendingMs ?? router.options.defaultPendingMs)
    const component =
      route.options.pendingComponent ??
      (router.options as any).defaultPendingComponent
    if (!component || typeof delay !== 'number' || delay === Infinity) {
      if (session?.[4 /* ack */]) {
        session[0 /* generation */] = tx
        session[2 /* deadline */] = 0
        session[4 /* ack */] = true
      }
      return
    }
    const min =
      route.options.pendingMinMs ?? router.options.defaultPendingMinMs ?? 0
    let tookOver = false
    if (session?.[1 /* boundaryId */] === match.id) {
      tookOver = session[0 /* generation */] !== tx
      session[0 /* generation */] = tx
    } else {
      clearTimeout(session?.[3 /* revealTimer */])
      router._pending = session = undefined
    }
    if (!session) {
      // Hydration and redirects can preserve pending presentation without a session.
      // Do not delay it again; conservatively start pendingMinMs from now.
      router._pending = session = [
        tx,
        match.id,
        presentedPending ? Date.now() + min : tx[4 /* startedAt */] + delay,
        undefined,
        presentedPending || undefined,
        component,
      ]
    }
    if (
      session[4 /* ack */] &&
      !tookOver &&
      session[5 /* component */] === component
    ) {
      return
    }
    session[5 /* component */] = component
    if (!session[4 /* ack */]) {
      clearTimeout(session[3 /* revealTimer */])
      // Node.js warns about a negative delay.
      const remaining = Math.max(0, session[2 /* deadline */] - Date.now())
      if (remaining || later) {
        session[3 /* revealTimer */] = setTimeout(
          () => offerPending(router, tx, retainedEnd),
          remaining,
        )
        return
      }
      session[2 /* deadline */] = 0
    }
    // Adapters may defer the transition until after the guard or loader
    // starts. Snapshot at publication, retaining the exact offered identity.
    const offered: Array<WorkMatch> = []
    const ack = (session[4 /* ack */] = router
      .startTransition(() => {
        if (router._tx !== tx) {
          return
        }
        for (const candidate of matches) {
          offered.push({ ...candidate, _flight: undefined })
        }
        offered[index]!.status = 'pending'
        router._scroll.p = false
        router.stores.setMatches(offered)
      }, offered)
      .then((rendered) => {
        if (
          rendered &&
          router.stores.published.get() === offered &&
          router._pending === session &&
          session![4 /* ack */] === ack &&
          !session![2 /* deadline */]
        ) {
          session![2 /* deadline */] = Date.now() + min
        }
        return rendered
      }))
    return
  }
}

/**
 * Cancels pending UI timing unless the current successor can take over the
 * same boundary that remains painted.
 */
function finishPending(router: CoordinatorRouter, tx: LoadTransaction): void {
  const session = router._pending
  if (
    router._tx === tx ||
    !router._tx?.[3 /* matches */].some(
      (match) => match.id === session?.[1 /* boundaryId */],
    )
  ) {
    clearTimeout(session?.[3 /* revealTimer */])
    router._pending = undefined
  }
}

/** The time an acknowledged pending fallback must still stay visible. */
function pendingMinimum(
  router: CoordinatorRouter,
  tx: LoadTransaction,
): Promise<unknown> | undefined {
  const session = router._pending
  if (router._tx === tx && session) {
    clearTimeout(session[3 /* revealTimer */])
    const remaining = session[2 /* deadline */] - Date.now()
    if (
      session[4 /* ack */] &&
      remaining > 0 &&
      tx[3 /* matches */].some(
        (match) => match.id === session[1 /* boundaryId */],
      )
    ) {
      let timer: ReturnType<typeof setTimeout> | undefined
      return waitFor(
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, remaining)
        }),
        tx[0 /* controller */].signal,
      ).catch(() => clearTimeout(timer))
    }
  }
  return
}

function publishMatches(
  router: AnyRouter,
  matches: Array<AnyRouteMatch>,
): void {
  router._committed = matches
  router.stores.setMatches(matches)
}

export function commitMatches(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  matches: Array<AnyRouteMatch>,
  resolvedPrefix?: number,
): void {
  const previous = router._committed
  const previousEnd = router._lifecycleEnd
  const previousCached = router._cache
  const superseded = new Set<string>()
  let visible = true
  for (const match of matches) {
    match.preload = false
    if (resolvedPrefix) {
      match._assetEnd = undefined
    }
    if (visible || match.status === 'success') {
      superseded.add(match.id)
    }
    if (isTerminalMatch(match)) {
      visible = false
    }
  }
  const cached = new Map<string, AnyRouteMatch>()
  if (process.env.NODE_ENV === 'production' || !tx[6 /* refresh */]) {
    const now = Date.now()
    const keep = (match: WorkMatch) => {
      if (match.status !== 'success' || superseded.has(match.id)) {
        return
      }
      const route = getRoute(router, match)
      if (
        !route.options.loader ||
        now - match.updatedAt >=
          (match.preload
            ? (route.options.preloadGcTime ??
              router.options.defaultPreloadGcTime ??
              300_000)
            : (route.options.gcTime ?? router.options.defaultGcTime ?? 300_000))
      ) {
        return
      }
      let entry = match
      if (previousCached.get(match.id) !== match) {
        entry = { ...match, context: {} }
        entry._flight = undefined
        entry.isFetching = false
      }
      cached.set(match.id, entry)
    }
    // A newer cached generation wins over a same-ID departure.
    previous.forEach(keep)
    previousCached.forEach(keep)
  }
  // The lane becomes committed before publication can synchronously reenter.
  tx[3 /* matches */] = []
  router._cache = cached
  // Publish lifecycle membership with its branch before observers can reenter.
  const nextEnd = (router._lifecycleEnd = lifecycleEnd(matches))
  publishMatches(router, matches)
  reportError(router, matches)
  // Retained cache objects keep their leases; only departing owners need handoff.
  transferMatchResources(router, previous, cached, previousCached)
  if (process.env.NODE_ENV !== 'production') {
    const handoff = tx[6 /* refresh */]?.[0 /* handoff */]
    if (handoff && router._handoff === handoff) {
      handoff[1 /* finish */]()
    }
  }
  runRouteLifecycle(router, previous, matches, previousEnd, nextEnd, tx)
}

/**
 * Resolve once the router has settled on a transaction other than `owner`.
 * Each transaction's completion follows its current successor, so all waiters
 * share the same chain instead of polling every successor independently.
 */
async function awaitCurrent(
  router: CoordinatorRouter,
  owner?: LoadTransaction,
): Promise<void> {
  let current = router._tx
  while (current && current !== owner) {
    owner = current
    await current[5 /* done */]
    current = router._tx
  }
}

function followRedirect(
  router: AnyRouter,
  tx: LoadTransaction,
  [, redirect, location]: RedirectOutcome,
): Promise<void> {
  const options = redirect.options
  // A redirect that leaves the app was resolved to an href.
  if (!location) {
    return router.navigate({
      href: options.href,
      reloadDocument: true,
      replace: true,
      ignoreBlocker: true,
    } as any)
  }
  // The load that this commit starts takes over the redirect count.
  router._redirects = tx[1 /* redirects */] + 1
  return router.commitLocation({
    ...location,
    viewTransition: options.viewTransition,
    replace: true,
    resetScroll: options.resetScroll,
    hashScrollIntoView: options.hashScrollIntoView,
    ignoreBlocker: true,
  })
}

async function runClientTransaction(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  forceStaleReload: boolean,
  sync?: boolean,
  resolvedPrefix?: number,
): Promise<void> {
  const matches = tx[3 /* matches */]
  const result = await executeClientLane(
    router,
    tx[0 /* controller */],
    tx[1 /* redirects */],
    tx[2 /* location */],
    matches,
    tx,
    sync,
    forceStaleReload,
    resolvedPrefix,
  )

  // Only a redirect or a cancellation is a tuple.
  if (typeof result === 'object') {
    const follow = result[0 /* kind */] === REDIRECTED && router._tx === tx
    if (!follow || !result[2 /* location */]) {
      finishPending(router, tx)
    }
    transferMatchResources(router, tx[3 /* matches */])
    tx[3 /* matches */] = []
    if (!follow) {
      return
    }
    if (router._tx !== tx) {
      finishPending(router, tx)
      return
    }
    if (process.env.NODE_ENV !== 'production' && tx[6 /* refresh */]) {
      router._refreshNextLoad = true
    }
    await followRedirect(router, tx, result)
    return
  }
  const superseded = () => {
    if (router._tx !== tx) {
      finishPending(router, tx)
      transferMatchResources(router, matches)
      void result?.()
      return true
    }
    return
  }
  // Only an acknowledged fallback owns a minimum. Recheck at the commit
  // boundary because native view transitions can defer their update callback.
  let minimum = pendingMinimum(router, tx)
  if (minimum) {
    await minimum
  }
  if (superseded()) {
    return
  }
  const toLocation = tx[2 /* location */]
  const changeInfo = getLocationChangeInfo(
    toLocation,
    router.stores.resolvedLocation.get(),
  )
  await router.startViewTransition(async () => {
    minimum = pendingMinimum(router, tx)
    if (minimum) {
      await minimum
    }
    if (superseded()) {
      return
    }
    const commit = () => {
      finishPending(router, tx)
      commitMatches(router, tx, matches, resolvedPrefix)
      if (router._tx !== tx) {
        return
      }
      router.emit({ type: 'onLoad', ...changeInfo })
      if (router._tx === tx) {
        router.emit({ type: 'onBeforeRouteMount', ...changeInfo })
      }
    }
    const rendered = await router.startTransition(commit, matches)
    if (process.env.NODE_ENV !== 'production' && tx[6 /* refresh */]) {
      tx[6 /* refresh */] = undefined
    }
    // Publish background matches only after the foreground acknowledgement.
    // Otherwise fast work can replace the acknowledged generation
    // before the framework commits it and strand the navigation.
    result?.().catch(console.error)
    if (router._tx !== tx) {
      return
    }
    router.batch(() => {
      router.stores.resolvedLocation.set(toLocation)
      router.stores.status.set('idle')
      if (router._tx === tx) {
        router.emit({ type: 'onResolved', ...changeInfo })
      }
      if (rendered && router._tx === tx) {
        router.emit({ type: 'onRendered', ...changeInfo })
      }
    })
    if (router._tx !== tx) {
      return
    }
    router._commitPromise?.resolve()
    router._commitPromise = undefined
  })
}

export async function loadClientRoute(
  router: CoordinatorRouter,
  opts?: { sync?: boolean },
): Promise<void> {
  let rematerialize = false
  if (process.env.NODE_ENV !== 'production') {
    rematerialize = !!router._refreshNextLoad || !!router._tx?.[6 /* refresh */]
  }
  const previousOwner = router._tx
  const resolvedLocation = router.stores.resolvedLocation.get()
  const previousLocation = resolvedLocation ?? router.stores.location.get()
  const location = router.latestLocation
  // Only the load that a redirect starts continues its count.
  const redirects = router._redirects || 0
  router._redirects = 0
  const handoff = router._handoff
  const hydrationController = rematerialize
    ? undefined
    : handoff?.[0 /* claim */]()
  const preflight = new AbortController()
  const previousPreflight = router._preflight
  router._preflight = preflight
  if (!rematerialize && !hydrationController) {
    handoff?.[1 /* finish */]()
  }
  previousPreflight?.abort()
  // The preflight controller is not exposed to route hooks. Every replacement
  // aborts its predecessor, so a live signal is the sole authority here.
  if (!preflight.signal.aborted) {
    const changeInfo = getLocationChangeInfo(location, resolvedLocation)
    router.emit({ type: 'onBeforeNavigate', ...changeInfo })
    if (!preflight.signal.aborted) {
      router.emit({ type: 'onBeforeLoad', ...changeInfo })
    }
  }
  if (preflight.signal.aborted) {
    await awaitCurrent(router, previousOwner)
    return
  }
  const sameHref = previousLocation.href === location.href
  let controller = preflight
  const matches =
    process.env.NODE_ENV !== 'production' && rematerialize
      ? router.matchRoutes(location, {
          _controller: preflight,
          _rematerialize: true,
        })
      : router.matchRoutes(location, { _controller: preflight })
  acquireMatchResources(matches)
  const resolvedPrefix = hydrationController
    ? handoff![1 /* finish */](matches)
    : undefined
  if (resolvedPrefix !== undefined) {
    controller = hydrationController!
  } else {
    hydrationController?.abort()
  }
  if (preflight.signal.aborted) {
    transferMatchResources(router, matches)
    await awaitCurrent(router, previousOwner)
    return
  }
  router._preflight = undefined

  let settle: ((value: void | PromiseLike<void>) => void) | undefined
  const run = () =>
    runClientTransaction(router, tx, sameHref, opts?.sync, resolvedPrefix)
  const done = opts?.sync
    ? new Promise<void>((resolve) => (settle = resolve))
    : Promise.resolve().then(run)
  const tx: LoadTransaction = [
    controller,
    redirects,
    location,
    matches,
    Date.now(),
    done.then(() => awaitCurrent(router, tx)),
    undefined,
    resolvedPrefix !== matches.length,
  ]
  if (process.env.NODE_ENV !== 'production' && rematerialize) {
    tx[6 /* refresh */] = [handoff]
    router._refreshNextLoad = undefined
  }
  router._tx = tx
  if (previousOwner) {
    for (const match of router.stores.matches.get() as Array<WorkMatch>) {
      if (router._tx !== tx) {
        break
      }
      if (match.isFetching) {
        setFetching(router, match, false)
      }
    }
    previousOwner[0 /* controller */].abort()
    // The current transaction may adopt the loaders it shares with this one.
    transferMatchResources(router, previousOwner[3 /* matches */])
  }
  if (router._tx !== tx) {
    transferMatchResources(router, tx[3 /* matches */])
    tx[3 /* matches */] = []
    settle?.()
    await awaitCurrent(router, tx)
    return
  }
  router.batch(() => {
    router.stores.status.set('pending')
    router.stores.location.set(location)
  })
  // Hydration already shows the fallback of its first unresolved match.
  if (resolvedPrefix) {
    offerPending(router, tx)
  }
  // Let explicit synchronous loads publish ready pending work before paint.
  settle?.(run())
  await tx[5 /* done */]
}

export async function refreshClientRoute(
  router: CoordinatorRouter,
): Promise<void> {
  const pending = router._tx
  if (
    pending &&
    !pending[6 /* refresh */] &&
    router.stores.status.get() === 'pending'
  ) {
    await pending[5 /* done */]
    if (router._tx !== pending) {
      await awaitCurrent(router, pending)
    }
  }
  // Existing owners remain presented but cannot donate stale work.
  router._flights?.clear()
  router.clearCache()
  router._refreshNextLoad = true
  await loadClientRoute(router, { sync: true })
}

export async function preloadClientRoute<
  TRouteTree extends AnyRoute,
  TTrailingSlashOption extends TrailingSlashOption,
  TDefaultStructuralSharingOption extends boolean,
  TRouterHistory extends RouterHistory,
  TDehydrated extends Record<string, any> = Record<string, any>,
  TFrom extends RoutePaths<TRouteTree> | string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends RoutePaths<TRouteTree> | string = TFrom,
  TMaskTo extends string = '',
>(
  router: RouterCore<
    TRouteTree,
    TTrailingSlashOption,
    TDefaultStructuralSharingOption,
    TRouterHistory,
    TDehydrated
  >,
  opts: NavigateOptions<
    RouterCore<
      TRouteTree,
      TTrailingSlashOption,
      TDefaultStructuralSharingOption,
      TRouterHistory,
      TDehydrated
    >,
    TFrom,
    TTo,
    TMaskFrom,
    TMaskTo
  >,
): Promise<Array<AnyRouteMatch> | undefined> {
  if (
    process.env.NODE_ENV !== 'production' &&
    ((router as CoordinatorRouter)._refreshNextLoad ||
      router._tx?.[6 /* refresh */])
  ) {
    return
  }
  let location = router.buildLocation(
    opts as Parameters<typeof router.buildLocation>[0],
  )
  for (let redirects = 0; ; redirects++) {
    const controller = new AbortController()
    let matches: Array<AnyRouteMatch> | undefined
    let active: boolean | Map<AbortController, Array<AnyRouteMatch>> | undefined
    let result: ControlOutcome | Refresh | undefined
    try {
      try {
        matches = router.matchRoutes(location, {
          _controller: controller,
        })
        acquireMatchResources(matches)
        active = (router._preloads ??= new Map()).set(controller, matches)
        result = await executeClientLane(
          router,
          controller,
          redirects,
          location,
          matches,
        )
      } finally {
        if (active) {
          active = (
            active as Map<AbortController, Array<AnyRouteMatch>>
          ).delete(controller)
          transferMatchResources(router, matches!)
        }
        controller.abort()
      }
      // Only a redirect or a cancellation is a tuple.
      if (typeof result !== 'object') {
        return matches
      }
      // Only a materialized redirect has a third tuple item.
      if (
        !active ||
        result.length < 3 ||
        (process.env.NODE_ENV !== 'production' &&
          ((router as CoordinatorRouter)._refreshNextLoad ||
            router._tx?.[6 /* refresh */]))
      ) {
        return
      }
      location = result[2 /* location */]!
    } catch (cause) {
      if (!isNotFound(cause)) {
        console.error(cause)
      }
      return
    }
  }
}

// --- SSR hydration (client entry via @tanstack/router-core/ssr/client) ---

declare global {
  interface Window {
    [GLOBAL_TSR]?: TsrSsrGlobal
    [GLOBAL_SEROVAL]?: any
  }
}

export async function hydrate(router: AnyRouter): Promise<void> {
  if (process.env.NODE_ENV !== 'production' && !window.$_TSR) {
    throw new Error(
      'Invariant failed: Expected to find bootstrap data on window.$_TSR, but we did not. Please file an issue!',
    )
  }
  const tsr = window.$_TSR!

  const adapters = router.options.serializationAdapters
  if (adapters?.length) {
    tsr.t = new Map(
      adapters.map((adapter) => [adapter.key, adapter.fromSerializable]),
    )
    tsr.buffer.forEach((script) => script())
  }
  tsr.initialized = true

  const dehydratedRouter = tsr.router
  if (process.env.NODE_ENV !== 'production' && !dehydratedRouter) {
    throw new Error(
      'Invariant failed: Expected to find a dehydrated data on window.$_TSR.router, but we did not. Please file an issue!',
    )
  }
  router.ssr = { manifest: dehydratedRouter!.manifest }
  router.options.ssr = {
    nonce: (
      document.querySelector('meta[property="csp-nonce"]') as
        | HTMLMetaElement
        | undefined
    )?.content,
  }

  const dehydratedMatches = dehydratedRouter!.matches

  const controller = new AbortController()
  const previousPreflight = router._preflight
  router._preflight = controller
  previousPreflight?.abort()
  // Only a new slot owner supersedes hydration.
  const isCurrent = () => router._preflight === controller

  let location!: AnyRouter['latestLocation']
  let candidates!: Array<AnyRouteMatch>
  let handoffHistoryHref!: string
  let handoffHistoryState: unknown
  try {
    await waitFor(
      router.options.hydrate?.(dehydratedRouter!.dehydratedData),
      controller.signal,
    )
    if (!isCurrent()) {
      return
    }
    // Hydration trusts transported context and beforeLoad. The raw history
    // entry owns the handoff; route structure is verified after rematching.
    const historyLocation = router.history.location
    handoffHistoryHref = historyLocation.href
    handoffHistoryState = historyLocation.state
    router.updateLatestLocation()
    location = router.latestLocation
    router.stores.location.set(location)
    candidates = router.matchRoutes(location, {
      _controller: controller,
    })
    const miss = candidates.find((match) => match._notFound)
    if (miss) {
      await waitFor(
        importViews(router, candidates, miss.index),
        controller.signal,
      )
      placeMiss(router, candidates, miss)
    }
  } catch (cause) {
    if (isCurrent()) {
      router._preflight = undefined
    }
    controller.abort(cause)
    if (cause !== controller.signal) {
      throw cause
    }
  }
  if (!isCurrent()) {
    return
  }
  const committed: Array<AnyRouteMatch> = []
  let pendingBoundary: number | undefined
  let verifiedAssetEnd = 0
  const retryFrom = (index: number) => {
    // The failing route's identity is still verified, but no descendant is.
    verifiedAssetEnd = Math.min(verifiedAssetEnd, index + 1)
    transferMatchResources(router, committed.splice(index))
  }

  // A longer server lane is valid only when the local match already caps the
  // branch at a global not-found boundary. Otherwise no transported work is
  // safe to attach to the shorter client lane.
  const shared =
    dehydratedMatches.length > candidates.length
      ? candidates.findIndex((match) => match._notFound) + 1
      : dehydratedMatches.length
  let isTerminal = false
  for (let index = 0; index < shared; index++) {
    const candidate = candidates[index]!
    const dehydrated = dehydratedMatches[index]!
    if (dehydrated.i !== dehydrateSsrMatchId(candidate.id)) {
      pendingBoundary ??= index
      break
    }
    verifiedAssetEnd = index + 1
    const route = getRoute(router, candidate)
    if (
      'l' in dehydrated ||
      (dehydrated.s === 'success' && route.options.loader)
    ) {
      candidate.loaderData = dehydrated.l
    }
    candidate.status = dehydrated.s
    // A client build may not carry the route's `ssr` option. Later matches of
    // the route render like this one, so its page stays mounted.
    candidate.ssr = route.options.ssr = dehydrated.ssr
    candidate.updatedAt = dehydrated.u
    candidate.error = dehydrated.e
    // A document rendered for another URL does not know the client's miss.
    candidate._notFound =
      dehydrated.g || (candidate._notFound && candidate.status === 'success')
    candidate._error = dehydrated.x
    if (candidate.ssr === false || candidate.ssr === 'data-only') {
      pendingBoundary ??= index
    }
    if (candidate.ssr === false && candidate.status === 'success') {
      candidate.status = 'pending'
    }
    if (candidate.status === 'pending') {
      pendingBoundary ??= index
      break
    }

    committed.push(candidate)
    if (isTerminalMatch(candidate)) {
      isTerminal = true
      break
    }
  }
  if (
    !isTerminal &&
    committed.length === shared &&
    shared < candidates.length
  ) {
    pendingBoundary = shared
  }

  // Hooks observe structural membership. Only the accepted prefix gets its
  // route code prepared. A route file that cannot be imported fails hydration.
  try {
    await waitFor(
      Promise.all(
        committed.map((match) => {
          const route = getRoute(router, match)
          const prepare = () =>
            preloadPair(
              match.status === 'success' && route.options.component,
              isTerminalMatch(match) && fallbackComponent(router, match),
            )
          const lazy = loadOptions(route)
          return lazy ? lazy.then(prepare) : prepare()
        }),
      ),
      controller.signal,
    )
    if (pendingBoundary !== undefined && pendingBoundary < verifiedAssetEnd) {
      const pending = preparePending(
        router,
        getRoute(router, candidates[pendingBoundary]!),
      )
      if (pending) {
        await waitFor(pending, controller.signal)
      }
    }
  } catch (cause) {
    if (cause === controller.signal) {
      return
    }
    throw cause
  }
  if (!isCurrent()) {
    return
  }

  // The first pending match is already visible, so prepare its route context
  // without granting its beforeLoad or loader any hydration authority.
  const contextEnd = Math.max(
    pendingBoundary === committed.length
      ? committed.length + 1
      : committed.length,
    verifiedAssetEnd,
  )
  for (let index = 0; index < contextEnd; index++) {
    const match = candidates[index]!
    const route = getRoute(router, match)
    const parentContext =
      candidates[index - 1]?.context ?? router.options.context ?? {}
    let routeContext
    if (route.options.context) {
      try {
        routeContext = match._ctx =
          route.options.context({
            ...hookContext(
              router,
              location,
              candidates,
              match,
              controller,
              false,
            ),
            deps: match.loaderDeps,
            context: parentContext,
          }) || {}
      } catch {
        if (!isCurrent()) {
          return
        }
        // Only a match that shows its own failure can do without its context.
        if (match.status === 'success') {
          pendingBoundary = Math.min(pendingBoundary ?? index, index)
          retryFrom(index)
          break
        }
      }
      if (!isCurrent()) {
        return
      }
    }
    match.context = {
      ...parentContext,
      ...routeContext,
      ...(committed[index] && dehydratedMatches[index]!.b),
    }
  }

  await projectLane(router, candidates, controller.signal, 0, verifiedAssetEnd)
  if (!isCurrent()) {
    return
  }
  const needsClientLoad =
    pendingBoundary !== undefined || committed.length < shared
  const committedMatches =
    isTerminal && committed.length === shared ? candidates : committed
  let presented = needsClientLoad ? candidates : committedMatches
  let dataOnlyAssetEnd: number | undefined
  if (needsClientLoad && pendingBoundary !== undefined) {
    const boundary = presented[pendingBoundary]!
    // A verified descendant proves this data-only boundary was nonterminal.
    dataOnlyAssetEnd =
      boundary.ssr === 'data-only' && verifiedAssetEnd > pendingBoundary + 1
        ? verifiedAssetEnd
        : undefined
    presented = presented.slice()
    presented[pendingBoundary] = {
      ...boundary,
      status: 'pending',
      ssr: boundary.ssr === 'data-only' ? 'data-only' : false,
      _assetEnd: dataOnlyAssetEnd,
    }
  }

  const claim = () => {
    const historyLocation = router.history.location
    return needsClientLoad &&
      !router._tx &&
      historyLocation.href === handoffHistoryHref &&
      historyLocation.state === handoffHistoryState &&
      router._committed === committedMatches &&
      (committedMatches.length || pendingBoundary === 0) &&
      !controller.signal.aborted
      ? controller
      : undefined
  }
  const handoff: NonNullable<AnyRouter['_handoff']> = [
    claim,
    (matches) => {
      if (router._handoff !== handoff) {
        return
      }
      // `finish` is single-use. Consume the slot before validating or moving
      // resources so reentrant work cannot claim the same handoff.
      router._handoff = undefined
      const prefix = committedMatches.length
      if (
        !matches ||
        !claim() ||
        committedMatches.some((match, index) => match.id !== matches[index]?.id)
      ) {
        controller.abort()
        return
      }
      const clones = committedMatches.map((match) => ({ ...match }))
      const pending = candidates[prefix]
      const samePending = pending && pending.id === matches[prefix]?.id
      // Hydration stops at the first unresolved route. Only that match
      // beyond the committed prefix can contribute context or assets.
      if (dataOnlyAssetEnd !== undefined) {
        const end = samePending
          ? dataOnlyAssetEnd
          : Math.min(dataOnlyAssetEnd, prefix)
        if (end > pendingBoundary! + 1) {
          clones[pendingBoundary!]!._assetEnd = end
        }
      }
      if (samePending && pending._ctx) {
        matches[prefix]!._ctx = pending._ctx
      }
      transferMatchResources(router, matches.splice(0, prefix, ...clones))
      for (let index = prefix; index < matches.length; index++) {
        matches[index]!.abortController = controller
      }
      return prefix
    },
  ]
  router._committed = committedMatches
  router._lifecycleEnd = lifecycleEnd(committedMatches)
  router._handoff = handoff
  router._preflight = undefined
  router.batch(() => {
    router.stores.setMatches(presented)
    router.stores.status.set('idle')
    if (!needsClientLoad) {
      router.stores.resolvedLocation.set(router.stores.location.get())
    }
  })
  reportError(router, presented)
}
