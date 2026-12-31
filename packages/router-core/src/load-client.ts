// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { parseHref } from '@tanstack/history'
import { isSpaMode } from '@tanstack/router-core/isSpaMode'
import {
  _getAssetMatches,
  _getRenderedMatches,
  displayFailure,
  fallbackComponent,
  getBoundary,
  isTerminalMatch,
  placeMiss,
  reportError,
  statusIn,
} from './failure-placement'
import {
  abort,
  prepareLoader,
  releaseLoaders,
  retainLoaders,
  setFetching,
  showFetching,
} from './loader-flights'
import { isNotFound } from './not-found'
import { offerPending, pendingMinimum } from './pending-ui'
import { isRedirect } from './redirect'
import {
  importViews,
  loadOptions,
  preloadComponent,
  preloadPair,
  preparePending,
} from './route-chunks'
import {
  ERROR,
  REDIRECTED,
  SUCCESS,
  baseContext,
  getRoute,
  hookContext,
  normalizeError,
} from './route-hooks'
import {
  documentNavigation,
  getLocationChangeInfo,
  getShownLocation,
  matchLocation,
} from './router'
import { getShellMatches, leaveShell } from './spa-shell'
import { dehydrateSsrMatchId } from './ssr/ssr-match-id'
import { deepEqual, isPromise } from './utils'
import type { AnyRouteMatch } from './Matches'
import type { IndexedOutcome } from './failure-placement'
import type { NavigateOptions } from './link'
import type { LoaderFlight, LoaderUser, WorkMatch } from './loader-flights'
import type { ParsedLocation } from './location'
import type { AnyRedirect } from './redirect'
import type {
  AnyRoute,
  LoaderFnContext,
  RouteContextOptions,
  RouteLoaderFn,
} from './route'
import type { LoaderOutcome, RedirectOutcome } from './route-hooks'
import type { RoutePaths } from './routeInfo'
import type { AnyRouter, RouterCore, TrailingSlashOption } from './router'
import type { GLOBAL_SEROVAL, GLOBAL_TSR } from './ssr/constants'
import type { TsrSsrGlobal } from './ssr/types'
import type { RouterHistory } from '@tanstack/history'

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
]

type CoordinatorRouter = AnyRouter & {
  /** Active speculative lanes retained for cancellation, invalidation, and cache clearing. */
  _preloads?: Map<AbortController, Array<AnyRouteMatch>>
}

/** A loader or route-file import that the lane waits for. */
type LoaderTask = [index: number, outcome: Promise<LoaderOutcome>]

/** Publishes the background refresh of a lane once that lane is committed. */
type Refresh = () => Promise<void>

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
  const offer = () => offerPending(router, tx, retainedEnd)
  const tasks: Array<LoaderTask> = []
  // The loaders of this lane. They start once all of them are planned: a loader
  // can start another load.
  const starts: Array<() => void> = []
  // Whether something can replace this load before they start: a guard queues a
  // navigation, or the caller goes on.
  let replaceable = sync || preload
  // The code of a page that is still loading, by match index.
  const pages: Array<Promise<void> | undefined> = []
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
  })

  // Decides how a match gets its data, prepares its loader and imports its route
  // code.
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
      if (reload || (!preload && configured === undefined)) {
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
    let target = match
    if (background) {
      // What is shown stays invalid until its refresh replaces it.
      target = { ...match, status: 'pending', _flight: undefined }
      refreshing.push(target)
    }
    // How much the page still waits for: its data and its code. Data that a
    // preload skips never arrives.
    let missing = successful || reload ? 0 : 1
    const arrived = () => {
      if (!--missing) {
        match.status = 'success'
      }
      // Pending UI moves on to the first match that still waits. A route file
      // can also bring the pending component.
      offer()
    }
    if (loader && reload) {
      const flight =
        donor ??
        prepareLoader(
          router,
          route,
          match.id,
          (abortController) =>
            loader(loaderContext(target, route, abortController, readParent())),
          starts,
        )
      flight[2 /* leases */]++
      tx[6 /* reserved */].push({ _flight: target._flight })
      target._flight = flight
      target.abortController = flight[1 /* controller */]
      setFetching(router, tx, target, 'loader')
      if (!background) {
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
          const cached: WorkMatch | undefined = router._cache.get(match.id)
          const shown: WorkMatch | undefined = router._committed[index]
          // The data can be used again even if this load never commits, unless
          // the cache changed since it was planned or a visit has used the data
          // already. Then the page has it, or the cache after the visit.
          if (
            !background &&
            !signal.aborted &&
            cached === plannedCacheMatch &&
            cached?._flight !== flight &&
            shown?._flight !== flight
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
          if (background) {
            target.status = 'success'
          } else {
            arrived()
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
      const page = preloadPair(
        routeOptions.component,
        // What its outlet shows for an unknown URL.
        match._outlet && fallbackComponent(router, match),
      )
      // The code of the page goes first. A spinner may become visible during
      // the load, but nothing waits for its code.
      void preloadComponent(routeOptions.pendingComponent)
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
      }
    } else {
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
      const { status, error, _outlet } = next[candidate.index]!
      // New data does not change which failure is shown.
      next[candidate.index] = { ...candidate, status, error, _outlet }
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
  let planned = matches.find((match) => match._outlet)
  if (planned) {
    const files = importViews(router, matches, planned.index)
    if (files) {
      await files
    }
    planned = placeMiss(router, matches, planned)
  }
  let end = planned ? planned.index + 1 : matches.length
  // The matches before it are on screen and stay there while the lane loads.
  const presented = _getRenderedMatches(router.stores.published.get())
  const leaving = matches.find(
    (match) =>
      statusIn(presented, match) !== 'success' ||
      // `invalidate` can ask for pending UI.
      (match.invalid && match.status === 'pending'),
  )
  const retainedEnd = leaving?.index ?? end
  let failure: IndexedOutcome | undefined
  for (let index = start; index < end && !signal.aborted; index++) {
    const match = matches[index]!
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
      replaceable = true
      let result = beforeLoad({
        ...common!,
        search: match.search,
        context: match.context,
      })
      // A synchronous guard costs no turn and needs no pending UI.
      if (isPromise(result)) {
        setFetching(router, tx, match, 'beforeLoad')
        if (index >= retainedEnd) {
          match.status = 'pending'
          offer()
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
      offer()
      await files
    }
    // Nothing below the match that displays a guard failure is loaded.
    end = Math.min(source, getBoundary(router, matches, failure)[0] + 1)
  }
  for (let index = start; index < end && !signal.aborted; index++) {
    plan(index)
  }
  // At once is before the framework renders the new location.
  const run = () => starts.forEach((start) => start())
  if (replaceable) {
    queueMicrotask(run)
  } else {
    run()
  }
  const waits = tasks.length || pages.length || failure
  if (waits || router._pending) {
    // A fallback that an earlier load shows follows this load.
    offer()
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
  const departing: Array<AnyRouteMatch> = []
  const now = Date.now()
  // The cache takes over the loader of a match, because deferred data can still
  // be on its way.
  const keep = (match: AnyRouteMatch, _: unknown, owner: unknown) => {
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
      superseded.add(match.id)
      cached.set(
        match.id,
        // A committed match can still be on screen.
        owner === previous ? { ...match, context: {} } : match,
      )
    } else {
      departing.push(match)
    }
  }
  // A newer cached generation wins over a same-ID departure.
  previousCached.forEach(keep)
  previous.forEach(keep)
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
      router._scroll.a = undefined
      commitMatches(router, tx, matches)
      emit('onLoad')
      emit('onBeforeRouteMount')
    }, matches)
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
  // The first load after a hydration continues the lane that it restored.
  const [controller, [matches, base], resolvedPrefix] = router._handoff?.() || [
    preflight,
    matchLocation(router, location, preflight),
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
  // No load can use what the old code made: a match is only used again by its
  // id, and only its successful state is cached. The page stays on screen.
  router._committed = router._committed.map((match) => ({
    ...match,
    id: '',
    status: 'pending',
  }))
  router._flights?.clear()
  router.clearCache()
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
    if (!result[2 /* location */]) {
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
  const { href } = dehydratedRouter!
  router._document = href
    ? router.parseLocation(parseHref(href, undefined))
    : // The server does not know what a mask hides.
      (location.maskedLocation ?? location)
  router.stores.location.set(location)
  const matched = matchLocation(router, location, controller)
  const [candidates, base] =
    isSpaMode && dehydratedMatches.length < 2
      ? getShellMatches(router, matched, controller)
      : matched
  router._base.set(location, base)

  const miss = candidates.find((match) => match._outlet)
  if (miss) {
    await importViews(router, candidates, miss.index)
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
  let context = router.options.context ?? {}
  for (const match of candidates) {
    if (signal.aborted) {
      return
    }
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
            context,
          }) || {}
      } catch {
        // Only a match that shows its own failure can do without its context.
        // Otherwise the first client load calls the hook again and reports the
        // failure.
        isOpen ||= match.status === 'success'
      }
    }
    // The pending UI of an open match can read its route context.
    context = match.context = {
      ...context,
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
    // A document that was rendered for another URL does not know that this one
    // matches nothing. A failure on the server hides that.
    match._outlet =
      dehydrated!.o || (match.status === 'success' ? match._outlet : undefined)
    if (isTerminalMatch(match)) {
      break
    }
  }

  // Only what the server finished gets its route code prepared, and the
  // boundary its pending UI. A route file that cannot be imported fails
  // hydration. The boundary of a shell is a match that the server did not send.
  await Promise.all(
    candidates.slice(0, isSpaMode ? Infinity : verified).map((match, index) => {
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
    if (isSpaMode) {
      router._shell = presented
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
        return isSpaMode && candidates !== matched[0 /* matches */]
          ? leaveShell(router, controller)
          : [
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
  router.stores.setMatches(presented)
  if (boundary === undefined) {
    router.stores.resolvedLocation.set(location)
  }
  reportError(router, presented)
}
