// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isNotFound } from './not-found'
import { isRedirect } from './redirect'
import {
  documentNavigation,
  getLocationChangeInfo,
  getShownLocation,
  matchLocation,
} from './router'
import { dehydrateSsrMatchId } from './ssr/ssr-match-id'
import { deepEqual, isPromise } from './utils'
import type { GLOBAL_SEROVAL, GLOBAL_TSR } from './ssr/constants'
import type { TsrSsrGlobal } from './ssr/types'
import type { ParsedLocation } from './location'
import type { NavigateOptions } from './link'
import type { AnyRouteMatch } from './Matches'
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
  return work.then(done, done)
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

/** Whether the outlet of a match shows a failure. */
function hasOutlet(match?: AnyRouteMatch) {
  return match?._notFound || match?._error
}

export function isTerminalMatch(match: AnyRouteMatch) {
  return match.status !== 'success' || hasOutlet(match)
}

/** Return the structural lane through the first terminal render boundary. */
export function _getRenderedMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  const last = matches.find(isTerminalMatch)
  return last ? matches.slice(0, last.index + 1) : matches
}

/**
 * Truthy when the transaction publishing `location` leaves `routeId` out of its
 * matches, so subscribers scoped to that route can skip the publication: the
 * route unmounts when the transaction commits, and a transaction that ends
 * otherwise is superseded or redirected by a newer publication. Only valid
 * synchronously inside the publication: the transaction's matches are emptied
 * at commit. Publications without a matching transaction (hydration) and scopes
 * without a route never depart.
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
  const last = matches.find(isTerminalMatch)
  // Below the pending UI of a hydrated page the document can already have the
  // assets of what the first client load shows. Hydration marks where they end.
  return last ? matches.slice(0, last._assetEnd ?? last.index + 1) : matches
}

export const SUCCESS = 0
/** Everything that a boundary displays, a `notFound()` included. */
export const ERROR = 1
export const REDIRECTED = 2

type RedirectOutcome = [
  kind: typeof REDIRECTED,
  redirect: AnyRedirect,
  // Present once the redirect is resolved against the lane that threw it, unless
  // it loads a document.
  location?: ParsedLocation,
]

type LoaderOutcome =
  | [kind: typeof SUCCESS, data: unknown]
  | [kind: typeof ERROR, error: unknown]
  | RedirectOutcome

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
  matchId: string,
]

type WorkMatch = AnyRouteMatch & {
  _flight?: LoaderFlight
}

/** Keeps a loader alive. */
export type LoaderUser = WorkMatch | Pick<WorkMatch, '_flight'>

export type LoadTransaction = [
  controller: AbortController,
  redirects: number,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  startedAt: number,
  /** Copies of stale matches that receive the data of a background loader. */
  refreshing: Array<AnyRouteMatch>,
  /** What else keeps loaders alive until this load has planned its own. */
  reserved: Array<LoaderUser>,
  /**
   * Dev-only HMR refresh mode: a load that replaces this one rematerializes
   * too, until this publication is acknowledged.
   */
  refresh?: boolean,
]

export type PendingSession = [
  matchId: string,
  /**
   * When to show the fallback. Once shown: until when it has to stay, or 0
   * while it has not rendered.
   */
  deadline: number,
  revealTimer?: ReturnType<typeof setTimeout>,
  // The load and the component that the shown fallback comes from.
  shownBy?: LoadTransaction,
  component?: unknown,
]

type CoordinatorRouter = AnyRouter & {
  /** Active speculative lanes retained for cancellation, invalidation, and cache clearing. */
  _preloads?: Map<AbortController, Array<AnyRouteMatch>>
  _refreshNextLoad?: boolean
}

/** A loader or route-file import that the lane waits for. */
type LoaderTask = [index: number, outcome: Promise<LoaderOutcome>]

/** Publishes the background refresh of a lane once that lane is committed. */
type Refresh = () => Promise<void>

export function getRoute(router: AnyRouter, match: WorkMatch): AnyRoute {
  return (router.routesById as Record<string, AnyRoute>)[match.routeId]!
}

// Redirects and not-founds count the same whether they are thrown or returned.
function normalize(value: unknown, rejected?: boolean): LoaderOutcome {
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

function retainLoaders(users: Array<LoaderUser>): void {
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

/** Ends a load and the loaders that only it still uses. */
function endLoad(router: AnyRouter, tx: LoadTransaction): void {
  abort(tx[0 /* controller */])
  releaseLoaders(router, [
    ...tx[3 /* matches */],
    ...tx[5 /* refreshing */],
    ...tx[6 /* reserved */],
  ])
}

/**
 * Shows the progress of a match, or of all matches, where a user can see it.
 * Matches that a user can already hold never change: copies replace them.
 */
function showFetching(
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

function setFetching(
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
 * Starts a loader that every load with the same match can join. The registry
 * controls who finds it; the leases of its matches keep it alive.
 */
function startLoader(
  router: AnyRouter,
  route: AnyRoute,
  matchId: string,
  run: (controller: AbortController) => unknown,
): LoaderFlight {
  const controller = new AbortController()
  const load = async (): Promise<LoaderOutcome> => {
    let outcome: LoaderOutcome
    try {
      await null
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
      if (outcome[0 /* kind */] === ERROR && flight[2 /* leases */]) {
        outcome = normalizeError(route, outcome[1 /* error */])
      }
    }
    return outcome
  }
  const flight: LoaderFlight = [load(), controller, 0, matchId]
  ;(router._flights ??= new Map()).set(matchId, flight)
  return flight
}

/** The status that a match has in another lane. */
function statusIn(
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
  miss._notFound = false
  matches[index]!._notFound = true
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
  return {
    ...match,
    status: outlet ? 'success' : missing ? 'notFound' : 'error',
    error: missing ? { ...error, routeId: match.routeId } : error,
    _notFound: outlet && missing,
    _error: outlet && !missing,
  }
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
 * Resolves with the failure that decides a batch of loaders: a redirect as soon
 * as it happens, otherwise the shallowest failed route.
 */
async function settleTasks(
  tasks: Array<LoaderTask>,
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
          if (outcome[0] === REDIRECTED) {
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
  end = matches.length,
): Promise<void> {
  for (let index = 0; index < end && !signal.aborted; index++) {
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
          ;[head, scripts] = await Promise.all([head, scripts])
        }
        match.meta = head?.meta
        match.links = head?.links
        match.headScripts = head?.scripts
        match.styles = head?.styles
        match.scripts = scripts
      } catch (cause) {
        if (!signal.aborted) {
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
 * Resolves with a redirect to follow, or with nothing once `matches` can be
 * committed. A navigation that shows stale data also gets the function that
 * finishes its background refresh.
 *
 * Nothing interrupts the lane when another load replaces it. That load releases
 * what this one held; the lane notices the abort after its current wait and ends
 * without calling any more user code.
 */
async function executeClientLane(
  router: AnyRouter,
  tx: LoadTransaction,
  // The transaction of a preload never becomes the current one.
  preload: boolean,
  sync?: boolean,
  forceStaleReload?: boolean,
  resolvedPrefix?: number,
): Promise<RedirectOutcome | Refresh | undefined> {
  const [controller, redirects, location] = tx
  const matches: Array<WorkMatch> = tx[3 /* matches */]
  const refreshing: Array<WorkMatch> = tx[5 /* refreshing */]
  if (resolvedPrefix !== undefined) {
    // Hydration left the pending UI of the first unresolved match on screen.
    offerPending(router, tx)
    if (resolvedPrefix === matches.length) {
      return
    }
  }
  const signal = controller.signal
  // The committed page. A match below a failure is not on it.
  const base = _getRenderedMatches(router._committed)
  // What is on screen.
  const presented = _getRenderedMatches(router.stores.published.get())
  const offer = (now?: boolean) => offerPending(router, tx, retainedEnd, now)
  const tasks: Array<LoaderTask> = []
  // The code of a page that is still loading, by match index.
  const pages: Array<Promise<void> | undefined> = []
  // Whether the first match that waits needs more than the code of its page. That
  // code can be there already and still come as a promise.
  let needsMore: boolean | undefined
  // Loaders that refresh stale data while the lane already shows it.
  const refreshes: Array<LoaderTask> = []
  // What the loader of the next planned match is handed as its parent.
  let parentLoad: Promise<LoaderOutcome> | undefined
  let parentTarget: WorkMatch | undefined

  // A redirect that cannot be followed is an error of its route.
  const resolve = (
    route: AnyRoute,
    outcome: LoaderOutcome,
    failed?: boolean,
  ): LoaderOutcome => {
    if (outcome[0 /* kind */] !== REDIRECTED || signal.aborted) {
      return outcome
    }
    const redirect = outcome[1 /* redirect */]
    const options: AnyRedirect['options'] & {
      _includeValidateSearch?: boolean
    } = redirect.options
    // A preload never follows a redirect that loads a document.
    if (preload && options.reloadDocument) {
      return outcome
    }
    // Its URL is built like that of a navigation from the location that threw.
    options._fromLocation = location
    options._includeValidateSearch = true
    try {
      if (options.href) {
        router.resolveRedirect(redirect)
      }
      if (!options.reloadDocument) {
        if (redirects >= 20) {
          throw new Error('Too many redirects')
        }
        const target = router.buildLocation(options)
        if (!getShownLocation(target).external) {
          return [REDIRECTED, redirect, target]
        }
        // An output rewrite moved the target to another origin.
      }
      router.resolveRedirect(redirect)
      return outcome
    } catch (cause) {
      return failed
        ? [ERROR, cause]
        : resolve(route, normalizeError(route, cause), true)
    }
  }

  const fail = (route: AnyRoute, cause: unknown): LoaderOutcome =>
    signal.aborted
      ? [ERROR, cause]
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

  // Decides how a match gets its data, then starts that work and the import
  // of its route code.
  const plan = (index: number): void => {
    const match = matches[index]!
    const route = getRoute(router, match)
    const routeOptions = route.options
    const routeLoader = routeOptions.loader
    const successful = match.status === 'success'
    const parent = parentTarget ?? matches[index - 1]
    const parentLoaded = parentLoad
    // Even a warm parent delivers asynchronously so observers cannot
    // supersede this lane before the child loader starts.
    const readParent = () =>
      parent && Promise.resolve(parentLoaded).then(() => parent)
    // A match that is new to the lane always loads.
    let reload = !successful
    let loader: RouteLoaderFn<any> | undefined
    let outcome: Promise<LoaderOutcome> | undefined
    let plannedCacheMatch: AnyRouteMatch | undefined
    // A loader that another lane already runs for this match.
    let donor: LoaderFlight | undefined
    let background = false
    if (routeLoader) {
      loader =
        typeof routeLoader === 'function' ? routeLoader : routeLoader.handler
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
            (match.invalid &&
              // A preload does not wait for data that the page refreshes.
              !router._tx?.[5 /* refreshing */].some(
                ({ id }) => id === match.id,
              )) ||
            configured ||
            (configured === undefined &&
              Date.now() - match.updatedAt >= staleAge &&
              // Stale data that is already shown stays until its URL is visited
              // again.
              (forceStaleReload || base[index]?.id !== match.id))
          )
        } catch (cause) {
          // Fails like the loader itself, even while one already runs.
          releaseLoaders(router, [match])
          match.invalid = true
          outcome = Promise.resolve(fail(route, cause))
        }
        // `shouldReload` can start another navigation.
        if (signal.aborted) {
          return
        }
      }
      // A navigation also joins a loader that already runs for data it would
      // not reload itself.
      if (
        (reload || (!preload && configured === undefined)) &&
        !(
          process.env.NODE_ENV !== 'production' && router._tx?.[7 /* refresh */]
        )
      ) {
        const flight = router._flights?.get(match.id)
        if (flight && flight !== match._flight) {
          donor = flight
          reload = true
        }
      }
      // Stale data stays on screen while its loader runs.
      background =
        reload &&
        successful &&
        !preload &&
        !sync &&
        ((routeLoader as { staleReloadMode?: string }).staleReloadMode ??
          router.options.defaultStaleReloadMode) !== 'blocking'
    } else {
      // Without a loader there is nothing to refresh.
      match.invalid = false
    }
    if (preload && routeOptions.preload === false) {
      reload = false
    }
    const blocking = reload && !background
    let target = match
    if (background) {
      // What is shown stays invalid until its refresh replaces it.
      target = { ...match, status: 'pending', _flight: undefined }
      refreshing.push(target)
    }
    // How much the page still waits for: its data and its code. Once all of it
    // is there, pending UI moves on to the next match that waits. Data that a
    // preload skips never arrives.
    let missing = successful || reload ? 0 : 1
    const arrived = () => {
      if (!--missing) {
        match.status = 'success'
        offer()
      }
    }
    if (loader && reload) {
      const flight =
        donor ??
        startLoader(router, route, match.id, (abortController) =>
          loader(loaderContext(target, route, abortController, readParent())),
        )
      flight[2 /* leases */]++
      if (target._flight) {
        tx[6 /* reserved */].push({ _flight: target._flight })
      }
      target._flight = flight
      target.abortController = flight[1 /* controller */]
      setFetching(router, tx, target, 'loader')
      if (blocking) {
        missing++
      }
      outcome = flight[0 /* outcome */].then((settled) => {
        const result = resolve(route, settled)
        setFetching(router, tx, target, false)
        target.preload = preload
        if (result[0 /* kind */] === SUCCESS) {
          target.loaderData = result[1 /* data */]
          target.invalid = false
          target.updatedAt = Date.now()
          const cached = router._cache.get(match.id)
          // The data can be used again even if this load never commits, unless
          // the cache changed since it was planned or the page has it already.
          if (
            blocking &&
            !signal.aborted &&
            cached === plannedCacheMatch &&
            (router._committed[index] as WorkMatch | undefined)?._flight !==
              flight
          ) {
            flight[2 /* leases */]++
            // The page of a loaded match can still be missing its code.
            router._cache.set(match.id, {
              ...target,
              status: 'success',
              context: {},
            })
            if (cached) {
              releaseLoaders(router, [cached])
            }
          }
          if (blocking) {
            arrived()
          } else {
            target.status = 'success'
          }
        } else {
          // Old data can stay on screen, but it has to load again.
          target.invalid = true
        }
        return result
      })
    }
    const lazy = loadOptions(route)
    const open = () => {
      // A spinner may become visible during the load, but its code is not
      // needed to commit the page or its fallback.
      void preloadComponent(routeOptions.pendingComponent, lazy && offer)
      const page = preloadPair(
        routeOptions.component,
        // What its outlet shows for an unknown URL.
        match._notFound && fallbackComponent(router, match),
      )
      if (page) {
        missing++
        pages[index] = page.then(arrived)
      }
    }
    if (lazy) {
      missing++
      tasks.push([
        index,
        lazy.then(
          () => {
            if (!signal.aborted) {
              open()
              arrived()
            }
            return [SUCCESS, undefined]
          },
          // A failed options import is the load error of its route.
          (cause) => fail(route, cause),
        ),
      ])
    } else {
      open()
    }
    if (outcome) {
      ;(background ? refreshes : tasks).push([index, outcome])
    }
    if (missing) {
      // What is on screen stays there.
      if (index >= retainedEnd) {
        match.status = 'pending'
        needsMore ??= missing > 1 || !pages[index]
      }
    } else if (blocking) {
      match.status = 'success'
    }
    parentLoad = outcome
    parentTarget = target
  }

  // Puts a failure on the match that displays it, once the code of its view and
  // of the pages above it is there.
  const place = async (
    lane: Array<WorkMatch>,
    failure: IndexedOutcome,
  ): Promise<void> => {
    const [index, end] =
      failure[2 /* boundary */] ?? getBoundary(router, lane, failure)
    const display = () => displayFailure(lane[index]!, failure)
    await Promise.all([
      ...pages.slice(0, end),
      preloadComponent(fallbackComponent(router, display())),
    ])
    // The route has to load again before it is shown, even with old data.
    lane[failure[0 /* index */]]!.status = 'pending'
    // Copied only now: `clearCache` can end the loaders of a preload meanwhile.
    lane[index] = display()
  }

  const refresh: Refresh = async () => {
    const failure = await settleTasks(
      refreshes,
      undefined,
      _getRenderedMatches(matches).length,
    )
    const outcome = failure?.[1 /* outcome */]
    if (signal.aborted) {
      return
    }
    if (outcome?.[0 /* kind */] === REDIRECTED) {
      return followRedirect(router, tx, outcome)
    }
    // The committed matches stay as they are: the refresh publishes copies.
    const next: Array<WorkMatch> = router._committed.map((match) => ({
      ...match,
    }))
    for (const candidate of refreshing) {
      const { status, error, _error, _notFound } = next[candidate.index]!
      // New data does not change which failure is shown.
      next[candidate.index] = { ...candidate, status, error, _error, _notFound }
    }
    if (failure) {
      await place(next, failure)
    }
    await projectLane(router, next, signal)
    if (!signal.aborted) {
      tx[5 /* refreshing */] = []
      publishMatches(router, next)
      if (failure) {
        reportError(router, next)
      }
      releaseLoaders(
        router,
        refreshing.flatMap(({ id, index }) => {
          // What the page has is not cached, not even by a preload.
          const cached = router._cache.get(id)
          return router._cache.delete(id)
            ? [matches[index]!, cached!]
            : matches[index]!
        }),
      )
    }
  }

  const start = resolvedPrefix ?? 0
  let planned = matches.find(hasOutlet)
  if (planned) {
    const files = importViews(router, matches, planned.index)
    if (files) {
      await files
    }
    planned = placeMiss(router, matches, planned)
  }
  let end = planned ? planned.index + 1 : matches.length
  // The matches before it stay on screen while the lane loads.
  let retainedEnd = planned?.index ?? end
  let failure: IndexedOutcome | undefined
  for (let index = 0; index < end && !signal.aborted; index++) {
    const match = matches[index]!
    if (index < retainedEnd) {
      if (
        statusIn(presented, match) !== 'success' ||
        // `invalidate` can ask for pending UI.
        (match.invalid && match.status === 'pending')
      ) {
        retainedEnd = index
      } else if (hasOutlet(base[index])) {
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
      const validation = match.paramsError ?? match.searchError
      if (validation !== undefined) {
        throw validation
      }
      const beforeLoad = route.options.beforeLoad
      // `context` can start another navigation.
      if (!beforeLoad || signal.aborted) {
        continue
      }
      let result = beforeLoad({
        ...common!,
        search: match.search,
        context: match.context,
        ...router.options.additionalContext,
      })
      // A synchronous guard costs no turn and needs no pending UI.
      if (isPromise(result)) {
        setFetching(router, tx, match, 'beforeLoad')
        if (index >= retainedEnd) {
          match.status = 'pending'
          offer(true)
        }
        result = await result
      }
      if (isRedirect(result) || isNotFound(result)) {
        throw result
      }
      match.context = { ...match.context, ...result }
    } catch (cause) {
      releaseLoaders(router, [match])
      failure = [index, fail(route, cause)]
      break
    } finally {
      // Without its guard a page is not shown, not even if it has data.
      match.status = failure ? 'pending' : previous
      if (match.isFetching) {
        setFetching(router, tx, match, false)
      }
    }
  }
  // A guard that fails after its page was left needs no view.
  if (failure && !signal.aborted) {
    const [source, outcome] = failure
    if (outcome[0 /* kind */] === REDIRECTED) {
      return outcome
    }
    const files = importViews(router, matches, source)
    if (files) {
      offer(true)
      await files
    }
    // Nothing below the match that displays a guard failure is loaded.
    end = Math.min(source, getBoundary(router, matches, failure)[0] + 1)
  }
  for (let index = start; index < end && !signal.aborted; index++) {
    plan(index)
  }
  const waits = tasks.length || pages.length || failure
  if (waits || router._pending) {
    // A fallback that an earlier load shows follows this load.
    offer(needsMore)
  }
  releaseLoaders(router, tx[6 /* reserved */])
  // A lane without loaders, imports or failures is ready as matched.
  if (waits) {
    failure = await settleTasks(tasks, failure)
    if (signal.aborted) {
      return
    }
    const outcome = failure?.[1 /* outcome */]
    if (outcome?.[0 /* kind */] === REDIRECTED) {
      return outcome
    }
    if (failure) {
      await place(matches, failure)
    } else if (pages.length) {
      await Promise.all(pages)
    }
  }
  await projectLane(router, matches, signal)
  return refreshes.length ? refresh : undefined
}

/**
 * Waits for `pendingMs`, then presents the complete lane. Rendering applies the
 * selected boundary cutoff while retaining every match's structural state.
 * A replacement load for the same match keeps the timer; choosing a different
 * match resets it. `pendingMinMs` starts after the fallback renders.
 *
 * Without `now`, a fallback appears a task later at the earliest: a load that
 * can end in this turn shows none.
 */
function offerPending(
  router: AnyRouter,
  tx: LoadTransaction,
  // The matches before it stay on screen.
  retainedEnd = 0,
  now?: boolean,
): void {
  if (router._tx !== tx) {
    return
  }
  const matches = tx[3 /* matches */]
  const presented = _getRenderedMatches(router.stores.published.get())
  const isPresented = (candidate: AnyRouteMatch) =>
    statusIn(presented, candidate) === 'pending'
  const match = _getRenderedMatches(matches).find(
    (candidate) => candidate.status === 'pending' || isPresented(candidate),
  )
  if (!match || match.index < retainedEnd) {
    return
  }
  const options = getRoute(router, match).options
  const component =
    options.pendingComponent ?? (router.options as any).defaultPendingComponent
  const committed = statusIn(router._committed, match)
  const delay =
    // It replaces a failure, or `invalidate` asked for it with `forcePending`.
    match.invalid && committed && committed !== 'success'
      ? 0
      : (options.pendingMs ?? router.options.defaultPendingMs)
  let session = router._pending
  if (!component || !(delay! < Infinity)) {
    if (session?.[3 /* shownBy */]) {
      // The fallback of a deeper match stays, but nothing waits for it.
      session[1 /* deadline */] = Date.now()
    }
    return
  }
  const min = options.pendingMinMs ?? router.options.defaultPendingMinMs ?? 0
  if (session?.[0 /* matchId */] !== match.id) {
    // Hydration and redirects can preserve pending presentation without a session.
    // Do not delay it again; conservatively start pendingMinMs from now.
    router._pending = session = isPresented(match)
      ? [match.id, Date.now() + min, undefined, tx, component]
      : [match.id, tx[4 /* startedAt */] + delay!]
  }
  if (!session[3 /* shownBy */]) {
    clearTimeout(session[2 /* revealTimer */])
    // Node.js warns about a negative delay.
    const remaining = Math.max(0, session[1 /* deadline */] - Date.now())
    if (!now || remaining) {
      session[2 /* revealTimer */] = setTimeout(
        () => offerPending(router, tx, retainedEnd, true),
        remaining,
      )
      return
    }
    session[1 /* deadline */] = 0
  } else if (
    session[3 /* shownBy */] === tx &&
    session[4 /* component */] === component
  ) {
    return
  }
  session[3 /* shownBy */] = tx
  session[4 /* component */] = component
  // Adapters may defer the transition until after the guard or loader
  // starts. Snapshot at publication, retaining the exact offered identity.
  const offered: Array<WorkMatch> = []
  void router
    .startTransition(() => {
      if (router._tx !== tx) {
        return
      }
      for (const candidate of matches) {
        offered.push({ ...candidate })
      }
      offered[match.index]!.status = 'pending'
      router._scroll.p = false
      router.stores.setMatches(offered)
    }, offered)
    .then((rendered) => {
      // A load that was replaced in the meantime offered nothing.
      if (rendered && offered.length && !session[1 /* deadline */]) {
        session[1 /* deadline */] = Date.now() + min
      }
    })
}

/** The time a rendered pending fallback must still stay visible. */
function pendingMinimum(
  router: CoordinatorRouter,
  tx: LoadTransaction,
): Promise<void> | undefined {
  const session = router._pending
  if (router._tx === tx && session) {
    clearTimeout(session[2 /* revealTimer */])
    const remaining = session[1 /* deadline */] - Date.now()
    if (
      session[3 /* shownBy */] &&
      remaining > 0 &&
      tx[3 /* matches */].some((match) => match.id === session[0 /* matchId */])
    ) {
      return new Promise((resolve) => setTimeout(resolve, remaining))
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
): void {
  const previous = router._committed
  const previousCached = router._cache
  const superseded = new Set<string>()
  for (const match of matches) {
    match.preload = false
    if (match._assetEnd) {
      match._assetEnd = undefined
    }
    // A failed route and the matches below it can be pending: this load has
    // nothing for them. Their cached data stays unless it has to load again.
    if (match.status !== 'pending' || match.invalid) {
      superseded.add(match.id)
    }
  }
  const cached = new Map<string, AnyRouteMatch>()
  // Committed matches are cached as copies without their loader.
  const departing = [...previous]
  if (process.env.NODE_ENV === 'production' || !tx[7 /* refresh */]) {
    const now = Date.now()
    const keep = (match: WorkMatch, isCached?: boolean) => {
      const { options } = getRoute(router, match)
      if (
        match.status === 'success' &&
        !superseded.has(match.id) &&
        options.loader &&
        now - match.updatedAt <
          (match.preload
            ? (options.preloadGcTime ??
              router.options.defaultPreloadGcTime ??
              300_000)
            : (options.gcTime ?? router.options.defaultGcTime ?? 300_000))
      ) {
        cached.set(
          match.id,
          isCached
            ? match
            : ({
                ...match,
                context: {},
                _flight: undefined,
              } as WorkMatch),
        )
      } else if (isCached) {
        departing.push(match)
      }
    }
    // A newer cached generation wins over a same-ID departure.
    previous.forEach((match) => keep(match))
    previousCached.forEach((match) => keep(match, true))
  } else {
    departing.push(...previousCached.values())
  }
  // The lane becomes committed before publication can synchronously reenter.
  tx[3 /* matches */] = []
  router._cache = cached
  const entered = router._entered ?? []
  const rendered = (router._entered = _getRenderedMatches(matches))
  publishMatches(router, matches)
  reportError(router, matches)
  releaseLoaders(router, departing)
  runRouteLifecycle(router, tx, previous, entered, rendered)
}

/**
 * Calls `onLeave`, then `onEnter` and `onStay`, from the root down. A hook can
 * start another load, which ends this one.
 */
export function runRouteLifecycle(
  router: AnyRouter,
  tx: LoadTransaction,
  // The entered matches with everything that changed since.
  previous: Array<AnyRouteMatch>,
  entered: Array<AnyRouteMatch>,
  rendered: Array<AnyRouteMatch>,
): void {
  const call = (
    hook: 'onEnter' | 'onStay' | 'onLeave',
    match: AnyRouteMatch,
  ) => {
    if (router._tx === tx) {
      try {
        getRoute(router, match).options[hook]?.(match)
      } catch (error) {
        // An uncaught error that stops neither the other hooks nor the load.
        queueMicrotask(() => {
          throw error
        })
      }
    }
  }
  for (const { index, routeId } of entered) {
    if (!rendered.some((match) => match.routeId === routeId)) {
      call('onLeave', previous[index]!)
    }
  }
  for (const match of rendered) {
    call(
      entered.some(({ routeId }) => routeId === match.routeId)
        ? 'onStay'
        : 'onEnter',
      match,
    )
  }
}

/**
 * Every commit and every load waits for this one promise. It resolves when a
 * load ends that no other load has replaced.
 */
export function settling(
  router: AnyRouter,
): NonNullable<AnyRouter['_settled']> {
  let resolve!: () => void
  return (router._settled ??= Object.assign(
    new Promise<void>((done) => {
      resolve = done
    }),
    { resolve },
  ))
}

function followRedirect(
  router: AnyRouter,
  tx: LoadTransaction,
  [, redirect, location]: RedirectOutcome,
): Promise<void> {
  const next = {
    ...redirect.options,
    ...location,
    replace: true,
    ignoreBlocker: true,
  }
  if (!location) {
    // No other load replaces this one.
    endLoad(router, tx)
    tx[3 /* matches */] = []
    return documentNavigation(router, next.href!, next)
  }
  // The load that this commit starts takes over the redirect count.
  router._redirects = tx[1 /* redirects */] + 1
  return router.commitLocation(next as typeof next & ParsedLocation)
}

async function runClientTransaction(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  changeInfo: ReturnType<typeof getLocationChangeInfo>,
  sync?: boolean,
  resolvedPrefix?: number,
): Promise<void> {
  const matches = tx[3 /* matches */]
  const result = await executeClientLane(
    router,
    tx,
    false,
    sync,
    // A visit of the URL that is already shown reloads its stale data.
    !changeInfo.hrefChanged,
    resolvedPrefix,
  )

  // Only a redirect is a tuple.
  if (typeof result === 'object') {
    if (router._tx === tx) {
      if (process.env.NODE_ENV !== 'production' && tx[7 /* refresh */]) {
        router._refreshNextLoad = true
      }
      await followRedirect(router, tx, result)
    }
    return
  }
  // A subscriber can start another load. The events of this one end there.
  const emit = (
    type: 'onLoad' | 'onBeforeRouteMount' | 'onResolved' | 'onRendered',
  ) => {
    if (router._tx === tx) {
      router.emit({ type, ...changeInfo })
    }
  }
  // Only an acknowledged fallback owns a minimum. Recheck at the commit
  // boundary because native view transitions can defer their update callback.
  let minimum = pendingMinimum(router, tx)
  if (minimum) {
    await minimum
  }
  if (router._tx !== tx) {
    return
  }
  await router.startViewTransition(async () => {
    minimum = pendingMinimum(router, tx)
    if (minimum) {
      await minimum
    }
    if (router._tx !== tx) {
      return
    }
    const rendered = await router.startTransition(() => {
      router._pending = undefined
      commitMatches(router, tx, matches)
      emit('onLoad')
      emit('onBeforeRouteMount')
    }, matches)
    if (process.env.NODE_ENV !== 'production') {
      tx[7 /* refresh */] = false
    }
    // Publish background matches only after the foreground acknowledgement.
    // Otherwise fast work can replace the acknowledged generation
    // before the framework commits it and strand the navigation.
    result?.().catch(console.error)
    if (router._tx !== tx) {
      return
    }
    router.batch(() => {
      router.stores.resolvedLocation.set(changeInfo.toLocation)
      router.stores.status.set('idle')
      emit('onResolved')
      if (rendered) {
        emit('onRendered')
      }
    })
  })
}

export async function loadClientRoute(
  router: CoordinatorRouter,
  opts?: { sync?: boolean },
): Promise<void> {
  let rematerialize = false
  if (process.env.NODE_ENV !== 'production') {
    rematerialize = !!router._refreshNextLoad || !!router._tx?.[7 /* refresh */]
  }
  // The same URL can lead to another page or make other links, because rewrites
  // and search middleware can read more than the URL, like who has signed in.
  const location = router.updateLatestLocation()
  // Only the load that a redirect starts continues its count.
  const redirects = router._redirects || 0
  router._redirects = 0
  const preflight = new AbortController()
  const previousPreflight = router._preflight
  router._preflight = preflight
  abort(previousPreflight)
  const changeInfo = getLocationChangeInfo(
    location,
    router.stores.resolvedLocation.get(),
  )
  // An abort listener or a subscriber can start another load, which aborts
  // this one.
  for (const type of ['onBeforeNavigate', 'onBeforeLoad'] as const) {
    if (!preflight.signal.aborted) {
      router.emit({ type, ...changeInfo })
    }
  }
  if (preflight.signal.aborted) {
    return router._settled
  }
  // The first load after a hydration continues the lane that it restored.
  const [controller, [matches, base], resolvedPrefix] = router._handoff?.() || [
    preflight,
    process.env.NODE_ENV !== 'production' && rematerialize
      ? matchLocation(router, location, preflight, false, true)
      : matchLocation(router, location, preflight),
  ]
  if (preflight.signal.aborted) {
    return router._settled
  }
  router._preflight = undefined
  // Links and relative navigations start from this page.
  router._base.set(location, base)

  const run = () =>
    runClientTransaction(router, tx, changeInfo, opts?.sync, resolvedPrefix)
  // Starts before the stores tell a framework to render the new location.
  const running = opts?.sync ? undefined : Promise.resolve().then(run)
  const tx: LoadTransaction = [
    controller,
    redirects,
    location,
    matches,
    Date.now(),
    [],
    // Until it is planned, it can join the loaders that run for its matches.
    matches.map(({ id }) => ({ _flight: router._flights?.get(id) })),
  ]
  retainLoaders([...matches, ...tx[6 /* reserved */]])
  const settled = settling(router)
  if (process.env.NODE_ENV !== 'production' && rematerialize) {
    tx[7 /* refresh */] = true
    router._refreshNextLoad = undefined
  }
  const previousOwner = router._tx
  router._tx = tx
  if (previousOwner) {
    // This load may still join the loaders that it shares with that one.
    endLoad(router, previousOwner)
  }
  // An abort listener can start another load.
  if (router._tx === tx) {
    router.batch(() => {
      showFetching(router, false)
      router.stores.status.set('pending')
      router.stores.location.set(location)
    })
  }
  try {
    // An explicit synchronous load publishes ready pending work before paint.
    // A load that was replaced can end late or never.
    await Promise.race([running ?? run(), settled])
  } finally {
    if (router._tx === tx) {
      router._settled = undefined
      settled.resolve()
    }
  }
  return settled
}

export async function refreshClientRoute(
  router: CoordinatorRouter,
): Promise<void> {
  const pending = router._tx
  if (
    pending &&
    !pending[7 /* refresh */] &&
    router.stores.status.get() === 'pending'
  ) {
    await router._settled
  }
  // Existing owners remain presented but cannot donate stale work.
  router._committed = [...router._committed]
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
      router._tx?.[7 /* refresh */])
  ) {
    return
  }
  let location = router.buildLocation(
    opts as Parameters<typeof router.buildLocation>[0],
  )
  for (let redirects = 0; ; redirects++) {
    const controller = new AbortController()
    const [matches] = matchLocation(router, location, controller)
    retainLoaders(matches)
    ;(router._preloads ??= new Map()).set(controller, matches)
    const result = await executeClientLane(
      router,
      [controller, redirects, location, matches, 0, [], []],
      true,
    )
    releaseLoaders(router, matches)
    // `invalidate` and `clearCache` cancel preloads.
    if (!router._preloads.delete(controller)) {
      return
    }
    abort(controller)
    // Only a redirect is a tuple.
    if (typeof result !== 'object') {
      return matches
    }
    // Only a redirect within the app has a location.
    if (
      !result[2 /* location */] ||
      (process.env.NODE_ENV !== 'production' &&
        ((router as CoordinatorRouter)._refreshNextLoad ||
          router._tx?.[7 /* refresh */]))
    ) {
      return
    }
    location = result[2 /* location */]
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
  // A load that starts now takes over and aborts this controller. The hydration
  // may still wait for a file of the page that the new load leaves.
  const controller = (router._preflight = new AbortController())
  await Promise.race([
    new Promise((resolve) =>
      controller.signal.addEventListener('abort', resolve),
    ),
    restoreLane(router, controller),
  ])
  if (controller.signal.aborted) {
    // The app must not render without a page.
    return router._settled
  }
}

/** Presents what the server rendered, unless another load takes over. */
async function restoreLane(
  router: AnyRouter,
  controller: AbortController,
): Promise<void> {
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
  const signal = controller.signal

  await router.options.hydrate?.(dehydratedRouter!.dehydratedData)
  if (signal.aborted) {
    return
  }
  const entry = router.history.location
  const location = router.updateLatestLocation()
  router.stores.location.set(location)
  const [candidates, base] = matchLocation(router, location, controller)
  router._base.set(location, base)

  const miss = candidates.find((match) => match._notFound)
  if (miss) {
    await importViews(router, candidates, miss.index)
    if (signal.aborted) {
      return
    }
    placeMiss(router, candidates, miss)
  }
  // How many matches the server finished, how many it knew, and how many of
  // them have assets in the document.
  let accepted = 0
  let verified = 0
  let assetEnd = 0
  // The match that shows its pending UI until the first client load is done.
  let boundary: number | undefined
  // Whether that load has work to do for the match after the accepted ones.
  let isOpen: boolean | undefined
  for (const match of candidates) {
    const { index } = match
    const route = getRoute(router, match)
    // A longer lane of the server belongs to another page, unless this one ends
    // at an unknown URL.
    const dehydrated =
      miss || dehydratedMatches.length <= candidates.length
        ? dehydratedMatches[index]
        : undefined
    isOpen = dehydrated?.i !== dehydrateSsrMatchId(match.id)
    if (isOpen) {
      if (boundary !== undefined) {
        // Not even its pending UI is visible yet.
        break
      }
    } else {
      assetEnd = ++verified
      match.loaderData = dehydrated!.l
      match.status = dehydrated!.s
      // A client build may not carry the route's `ssr` option. Later matches of
      // the route render like this one, so its page stays mounted.
      match.ssr = route.options.ssr = dehydrated!.ssr
      match.updatedAt = dehydrated!.u
      if (
        match.status === 'pending' ||
        (match.ssr === false && match.status === 'success')
      ) {
        // The document has the assets up to the first match with work to do.
        assetEnd = _getAssetMatches(candidates).length
        isOpen = true
      }
    }
    const parentContext =
      candidates[index - 1]?.context ?? router.options.context ?? {}
    if (route.options.context) {
      try {
        match._ctx =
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
        // Only a match that shows its own failure can do without its context.
        // Otherwise the first client load calls the hook again and reports the
        // failure.
        isOpen ||= match.status === 'success'
      }
      if (signal.aborted) {
        return
      }
    }
    // The pending UI of an open match can read its route context.
    match.context = {
      ...parentContext,
      ...match._ctx,
      ...(!isOpen && dehydrated!.b),
    }
    if (isOpen || match.ssr === false || match.ssr === 'data-only') {
      boundary ??= index
    }
    if (isOpen) {
      break
    }
    accepted++
    match.error = dehydrated!.e
    match._error = dehydrated!.x
    // A document that was rendered for another URL does not know that this one
    // matches nothing. A failure on the server hides that.
    match._notFound =
      dehydrated!.g || (match._notFound && match.status === 'success')
    if (isTerminalMatch(match)) {
      break
    }
  }

  // Only what the server finished gets its route code prepared, and the
  // boundary its pending UI. A route file that cannot be imported fails
  // hydration.
  await Promise.all(
    candidates.slice(0, verified).map((match, index) => {
      const route = getRoute(router, match)
      const prepare = () =>
        Promise.all([
          index === boundary && preparePending(router, route),
          index < accepted &&
            preloadPair(
              match.status === 'success' && route.options.component,
              isTerminalMatch(match) && fallbackComponent(router, match),
            ),
        ])
      const lazy = index < accepted && loadOptions(route)
      return lazy ? lazy.then(prepare) : prepare()
    }),
  )
  if (signal.aborted) {
    return
  }

  await projectLane(router, candidates, signal, verified)
  if (signal.aborted) {
    return
  }
  // Below a failure the matches are committed like those of a client load.
  const committed = isOpen ? candidates.slice(0, accepted) : candidates
  const presented = candidates.slice()
  // Without a boundary nothing is left to load.
  if (boundary !== undefined) {
    const match = candidates[boundary]!
    if (assetEnd > boundary + 1) {
      match._assetEnd = assetEnd
    }
    presented[boundary] = {
      ...match,
      status: 'pending',
      ssr: match.ssr === 'data-only' ? 'data-only' : false,
    }
    router._preflight = undefined
    router._handoff = () => {
      router._handoff = undefined
      if (
        // Neither the history entry nor the page that it leads to has changed.
        deepEqual(router.history.location, entry) &&
        router.latestLocation.href === location.href &&
        router._committed === committed &&
        !signal.aborted
      ) {
        return [
          controller,
          [candidates.map((match) => ({ ...match })), base],
          committed.length,
        ]
      }
      abort(controller)
      return
    }
  }
  router._committed = committed
  router._entered = candidates.slice(0, accepted)
  router.batch(() => {
    router.stores.setMatches(presented)
    router.stores.status.set('idle')
    if (boundary === undefined) {
      router.stores.resolvedLocation.set(location)
    }
  })
  reportError(router, presented)
}
