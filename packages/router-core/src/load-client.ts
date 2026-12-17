// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isServer } from '@tanstack/router-core/isServer'
import { FALLBACK_DEFAULT, FALLBACK_NONE, FALLBACK_ROUTE } from './Matches'
import { isNotFound } from './not-found'
import { isRedirect } from './redirect'
import {
  _getTerminalKind,
  getLocationChangeInfo,
  initialMatchStatus,
  lifecycleEnd,
  runRouteLifecycle,
} from './router'
import { dehydrateSsrMatchId } from './ssr/ssr-match-id'
import { isPromise } from './utils'
import type { GLOBAL_SEROVAL, GLOBAL_TSR } from './ssr/constants'
import type { TsrSsrGlobal } from './ssr/types'
import type { ParsedLocation } from './location'
import type { NavigateOptions } from './link'
import type { AnyRouteMatch, FallbackSource } from './Matches'
import type { NotFoundError } from './not-found'
import type {
  AnyRoute,
  LoaderFnContext,
  PreloadableObj,
  RouteContextOptions,
} from './route'
import type { AnyRedirect } from './redirect'
import type {
  AnyRouter,
  RouterCore,
  RouterEvents,
  TrailingSlashOption,
} from './router'
import type { RoutePaths } from './routeInfo'
import type { RouterHistory } from '@tanstack/history'

type RouteComponentType =
  | 'component'
  | 'pendingComponent'
  | 'errorComponent'
  | 'notFoundComponent'

export function replaceRouteChunk(
  route: AnyRoute,
  lazyFn: AnyRoute['lazyFn'],
): void {
  route.lazyFn = lazyFn ?? route.lazyFn
  route._lazy = undefined
}

export function preloadComponent(component: unknown) {
  return (component as PreloadableObj | undefined)?.preload?.()
}

export function _getPendingComponent(
  options: AnyRoute['options'] | undefined,
  router: AnyRouter,
): AnyRoute['options']['pendingComponent'] {
  return (
    options?.pendingComponent ??
    (router.options as FallbackDefaults).defaultPendingComponent
  )
}

function loadComponents(
  route: AnyRoute,
  type?: RouteComponentType,
  task?: LoaderTask,
  onPendingReady?: () => void,
): Promise<void> | undefined {
  const options = route.options
  let component
  let pending
  try {
    component = preloadComponent(type ? options[type] : options.component)
    if (task) {
      task.layout = component
    }
    if (type) {
      return component
    }
    pending = preloadComponent(options.pendingComponent)
    if (onPendingReady) {
      if (pending) {
        pending = pending.then(onPendingReady)
      } else {
        onPendingReady()
      }
    }
  } catch (cause) {
    if (task && !('layout' in task)) {
      // A synchronous layout failure belongs to the same original attempt.
      return (task.layout = Promise.reject(cause))
    }
    // Lazy options can settle after the waiting navigation was canceled.
    component?.catch(() => {})
    throw cause
  }
  if (component && pending) {
    return Promise.all([component, pending]).then(() => {})
  }
  return component ?? pending
}

function loadLazy(route: AnyRoute) {
  if (!route.lazyFn || route._lazy === true) {
    return
  }
  if (!route._lazy) {
    const promise = route.lazyFn().then(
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
    )
    route._lazy = promise
  }
  return route._lazy
}

export function loadRouteChunk(
  route: AnyRoute,
  // `false` waits only for lazy route options, before a boundary is selected.
  componentType?: RouteComponentType | false,
  onPendingReady?: () => void,
  task?: LoaderTask,
): Promise<void> | undefined {
  const lazy = loadLazy(route)
  if (componentType === false) {
    return lazy
  }
  if (!lazy) {
    return loadComponents(route, componentType, task)
  }
  if (task) {
    // A concurrent retry may replace route._lazy before boundary selection.
    task.lazy = lazy
  }
  return lazy.then(() =>
    loadComponents(route, componentType, task, onPendingReady),
  )
}

function isRenderBoundary(match: AnyRouteMatch) {
  return match.status !== 'success' || match._notFound || !!match._fallback
}

function renderedEnd(matches: Array<AnyRouteMatch>) {
  return matches.findIndex(isRenderBoundary) + 1 || matches.length
}

/** Return the structural lane through the first terminal render boundary. */
export function _getRenderedMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  const end = renderedEnd(matches)
  return end < matches.length ? matches.slice(0, end) : matches
}

/** The legacy not-found route can occur twice in the same branch. */
export function findFirstRouteMatch(
  matches: Array<AnyRouteMatch>,
  routeId: string | undefined,
): AnyRouteMatch | undefined {
  for (const match of matches) {
    if (match.routeId === routeId) {
      return match
    }
  }
  return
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
    !findFirstRouteMatch(tx[3 /* matches */], routeId)
  )
}

/** Return the lane whose document assets belong to the current presentation. */
export function _getAssetMatches(
  matches: Array<AnyRouteMatch>,
): Array<AnyRouteMatch> {
  let end = 0
  let limit = matches.length
  while (end < limit) {
    const match = matches[end++]!
    // Only a verified data-only layout can carry the cap. A new fallback
    // on that layout wins even if pending UI still covers it.
    if (match._assetEnd && !_getTerminalKind(match)) {
      limit = Math.min(limit, match._assetEnd)
    } else if (isRenderBoundary(match)) {
      break
    }
  }
  return end < matches.length ? matches.slice(0, end) : matches
}

declare const lanePhase: unique symbol

type LanePhase = 'matched' | 'contextualized' | 'reduced' | 'projected'

/**
 * Lane matches carry their lane's phase so functions can demand evidence of
 * pipeline position (e.g. `commitMatches` only accepts a projected lane's
 * matches). The brand is phantom — it never exists at runtime.
 */
type LaneMatches<TPhase extends LanePhase> = Array<WorkMatch> & {
  readonly [lanePhase]?: TPhase
}

type Lane<TPhase extends LanePhase> = [
  location: ParsedLocation,
  matches: LaneMatches<TPhase>,
  background?: Array<BackgroundLoaderTask>,
  backgroundSettlement?: Promise<IndexedOutcome | undefined>,
] & { readonly [lanePhase]?: TPhase }

type MatchedLane = Lane<'matched'>
type ContextualizedLane = Lane<'contextualized'>
type ReducedLane = Lane<'reduced'>
type ProjectedLane = Lane<'projected'>

const SUCCESS = 0
const ERROR = 1
const NOT_FOUND = 2
// Control outcomes stay contiguous so the hot path can test them together.
const REDIRECTED = 3
const CANCELED = 4
const CANCELED_OUTCOME: [kind: typeof CANCELED] = [CANCELED]

type RedirectOutcome = [
  kind: typeof REDIRECTED,
  redirect: AnyRedirect,
  location?: ParsedLocation,
]

type NonRedirectOutcome =
  | [kind: typeof SUCCESS, data: unknown]
  | [kind: typeof ERROR, error: unknown]
  | [kind: typeof NOT_FOUND, error: NotFoundError]
  | [kind: typeof CANCELED]

type RawLoaderOutcome =
  | NonRedirectOutcome
  | [kind: typeof REDIRECTED, redirect: AnyRedirect]

type LoaderOutcome = NonRedirectOutcome | RedirectOutcome

export type IndexedOutcome<T extends LoaderOutcome = LoaderOutcome> = [
  index: number,
  outcome: T,
  outlet?: boolean,
  handler?: FallbackSource,
]

export type LoaderFlight = [
  outcome: Promise<RawLoaderOutcome>,
  controller: AbortController,
  leases: number,
]

type WorkMatch = AnyRouteMatch & {
  _flight?: LoaderFlight
}

declare const matchPhase: unique symbol

/**
 * A match whose loader outcome has been applied by `settleInto`, which is the
 * sole granter of this brand (phantom, zero-runtime). Consumers that require
 * it — e.g. `cacheLoaderMatch` — can only be reached after settlement, so the
 * compiler enforces the loader→settle→cache ordering. Sources that arrive
 * already settled (dehydrated server data) must cast at a named boundary.
 */
type SettledMatch = WorkMatch & { readonly [matchPhase]: 'settled' }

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
  pendingEnd?: number,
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

type ChunkFailure = [cause: unknown, outcome?: LoaderOutcome]

type LoaderTask = [
  index: number,
  outcome: Promise<LoaderOutcome>,
  chunkFailure?: Promise<ChunkFailure | void>,
  candidate?: WorkMatch,
] & {
  lazy?: Promise<void>
  layout?: Promise<void>
  failure?: LoaderOutcome
}

type BackgroundLoaderTask = [
  index: number,
  outcome: Promise<LoaderOutcome>,
  chunkFailure: Promise<ChunkFailure | void>,
  candidate: WorkMatch,
]

export type HydrationContinuation = [
  prefix: number,
  recordedEnd: number,
  failure: IndexedOutcome | undefined,
  controller: AbortController,
]

type ExecuteLaneOptions = [
  controller: AbortController,
  redirects: number,
  base: Array<AnyRouteMatch>,
  preload?: boolean,
  sync?: boolean,
  forceStaleReload?: boolean,
  hydration?: HydrationContinuation,
  onReady?: () => void,
]

type ControlOutcome = RedirectOutcome | [kind: typeof CANCELED]

type LaneResult = ProjectedLane | ControlOutcome

function isControl(
  result: Lane<any> | ControlOutcome,
): result is ControlOutcome {
  return typeof result[0 /* location or kind */] === 'number'
}

export function waitFor<T>(
  value: T | PromiseLike<T>,
  signal: AbortSignal,
): Promise<T> {
  if (signal.aborted) {
    return Promise.race([Promise.reject(signal), value])
  }
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal)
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

function normalize(value: unknown, rejected?: boolean): RawLoaderOutcome {
  if (isRedirect(value)) {
    return [REDIRECTED, value]
  }
  if (isNotFound(value)) {
    return [NOT_FOUND, value]
  }
  if (!rejected) {
    return [SUCCESS, value]
  }
  if (isPromise(value)) {
    value = new Error('A Promise was thrown', { cause: value })
  }
  return [ERROR, value]
}

function notifyError(
  route: AnyRoute,
  outcome: RawLoaderOutcome,
): RawLoaderOutcome {
  if (outcome[0 /* kind */] === ERROR) {
    try {
      route.options.onError?.(outcome[1 /* error */])
    } catch (onErrorCause) {
      return normalize(onErrorCause, true)
    }
  }
  return outcome
}

function normalizeLaneError(
  router: AnyRouter,
  lane: Lane<any>,
  route: AnyRoute,
  cause: unknown,
  options: ExecuteLaneOptions,
  release?: WorkMatch,
): LoaderOutcome {
  if (release) {
    releaseFlight(router, release)
  }
  if (options[0 /* controller */].signal.aborted) {
    return CANCELED_OUTCOME
  }
  return materializeRedirect(
    router,
    lane,
    route,
    notifyError(route, normalize(cause, true)),
    options,
  )
}

function navigateFrom(router: AnyRouter, location: ParsedLocation) {
  return (opts: any) => router.navigate({ ...opts, _fromLocation: location })
}

function hookOptions(
  router: AnyRouter,
  [location, matches]: MatchedLane,
  match: AnyRouteMatch,
  controller: AbortController,
  preload: boolean,
) {
  return {
    params: match.params,
    location,
    navigate: navigateFrom(router, location),
    buildLocation: router.buildLocation,
    cause: preload ? ('preload' as const) : match.cause,
    abortController: controller,
    preload,
    matches,
    routeId: match.routeId,
  }
}

function releaseFlight(
  router: AnyRouter,
  match: WorkMatch,
  replacement?: LoaderFlight,
  abort?: Array<AbortController>,
  next?: Array<AnyRouteMatch>,
): void {
  const flight = match._flight
  match._flight = replacement
  if (!flight || --flight[2 /* leases */]) {
    return
  }
  if (router._flights?.get(match.id) === flight) {
    const current = router._tx
    if (
      current &&
      (next === current[3 /* matches */] || current[7 /* planning */]) &&
      !current[0 /* controller */].signal.aborted &&
      current[3 /* matches */].some(
        (candidate) => candidate !== match && candidate.id === match.id,
      )
    ) {
      // Reserve during direct handoff and until the successor consumes its
      // loader plan. A synchronous guard can also yield for cancellation.
      return
    }
    router._flights.delete(match.id)
  }
  // Detach the whole outgoing branch before any abort listener can reenter.
  if (abort) {
    abort.push(flight[1 /* controller */])
  } else {
    flight[1 /* controller */].abort()
  }
}

/**
 * Not passing in a `next` ownership recipient
 * is equivalent to discarding the match resources
 */
function transferMatchResources(
  router: AnyRouter,
  previous: Array<AnyRouteMatch>,
  next?: Array<AnyRouteMatch>,
  retained?: Map<string, AnyRouteMatch>,
): void {
  const abort: Array<AbortController> = []
  for (const match of previous as Array<WorkMatch>) {
    if (
      match._flight &&
      retained?.get(match.id) !== match &&
      !next?.includes(match)
    ) {
      releaseFlight(router, match, undefined, abort, next)
    }
  }
  for (const controller of abort) {
    controller.abort()
  }
}

function acquireMatch(match: WorkMatch): WorkMatch {
  const flight = match._flight
  if (flight) {
    flight[2 /* leases */]++
  }
  return match
}

// Keep the loader outcome visible to children, but move its lease to the
// presentation that will carry a fallback.
function takePresentation(match: WorkMatch): WorkMatch {
  const copy = { ...match }
  match._flight = undefined
  // The normal chunk can still be pending after a successful loader. Its
  // late completion must not offer pending UI for the detached parent.
  if ('loaderData' in match) {
    match.status = 'success'
  }
  return copy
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

function getLoaderContext(
  router: AnyRouter,
  lane: ContextualizedLane,
  match: WorkMatch,
  route: AnyRoute,
  controller: AbortController,
  parentMatchPromise: Promise<WorkMatch> | undefined,
  preload: boolean,
): LoaderFnContext {
  const location = lane[0 /* location */]
  return {
    params: match.params,
    location,
    navigate: navigateFrom(router, location),
    cause: preload ? ('preload' as const) : match.cause,
    abortController: controller,
    preload,
    deps: match.loaderDeps,
    parentMatchPromise: parentMatchPromise as any,
    context: match.context,
    route,
    ...router.options.additionalContext,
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
  match.error = undefined
  if (result[0 /* kind */] === SUCCESS) {
    match.loaderData = result[1 /* data */]
    match.invalid = false
    match.updatedAt = Date.now()
    match.preload = preload
  } else {
    match.invalid = true
  }
}

export function cacheLoaderMatch(
  router: CoordinatorRouter,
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
  const cached = {
    ...match,
    _notFound: undefined,
    context: {},
  } as WorkMatch
  router._cache.set(match.id, acquireMatch(cached))
  if (current) {
    releaseFlight(router, current)
  }
}

function createLoaderTask(
  router: AnyRouter,
  lane: ContextualizedLane,
  index: number,
  tasks: Array<LoaderTask>,
  semanticParent: Promise<WorkMatch> | undefined,
  options: ExecuteLaneOptions,
  retainedEnd: number,
  outlet: boolean | undefined,
): Promise<WorkMatch> {
  const match = lane[1 /* matches */][index]!
  const route = getRoute(router, match)
  const routeOptions = route.options
  const controller = options[0 /* controller */]
  const signal = controller.signal
  const retained = index < retainedEnd
  const preload = !!options[3 /* preload */]
  const plannedCacheMatch = router._cache.get(match.id)
  const successful = match.status === 'success'
  let configured
  let reload = !successful
  let reloadFailure: LoaderOutcome | undefined
  try {
    if (successful) {
      configured = routeOptions.shouldReload
      if (typeof configured === 'function') {
        configured = configured(
          getLoaderContext(
            router,
            lane,
            match,
            route,
            controller,
            semanticParent,
            preload,
          ),
        )
      }
      if (signal.aborted) {
        reloadFailure = CANCELED_OUTCOME
      } else {
        const staleAge =
          preload || match.preload
            ? (routeOptions.preloadStaleTime ??
              router.options.defaultPreloadStaleTime ??
              30_000)
            : (routeOptions.staleTime ?? router.options.defaultStaleTime ?? 0)
        reload = !!(
          match.invalid ||
          configured ||
          (routeOptions.loader &&
            !('loaderData' in match) &&
            !match._notFound) ||
          (configured === undefined &&
            Date.now() - match.updatedAt >= staleAge &&
            (options[5 /* forceStaleReload */] ||
              match.cause === 'enter' ||
              options[2 /* base */].some(
                (candidate) =>
                  candidate.routeId === match.routeId &&
                  candidate.id !== match.id,
              )))
        )
      }
    }
  } catch (cause) {
    match.invalid = true
    reloadFailure = normalizeLaneError(
      router,
      lane,
      route,
      cause,
      options,
      match,
    )
  }
  const routeLoader = routeOptions.loader
  const isLoaderFn = typeof routeLoader === 'function'
  const loader = isLoaderFn ? routeLoader : routeLoader?.handler
  const preloadable = !preload || routeOptions.preload !== false
  // Normal cache policy also accepts a running generation when this lane
  // wouldn't have started another loader.
  const flight =
    !reloadFailure &&
    preloadable &&
    routeLoader &&
    (reload || (!preload && configured === undefined)) &&
    !(process.env.NODE_ENV !== 'production' && router._tx?.[6 /* refresh */])
      ? router._flights?.get(match.id)
      : undefined
  const donor = flight === match._flight ? undefined : flight
  const loaded = preloadable && (reload || !!donor)
  const background =
    loaded &&
    routeLoader &&
    successful &&
    !preload &&
    !options[4 /* sync */] &&
    // An invalid layout without an accepted result must retry in the foreground.
    'loaderData' in match &&
    ((isLoaderFn ? undefined : routeLoader.staleReloadMode) ??
      router.options.defaultStaleReloadMode) !== 'blocking'
  const blocking = loaded && !background && (!successful || !!routeLoader)
  const onReady = retained ? undefined : options[7 /* onReady */]
  if (loaded && !routeLoader) {
    match.invalid = false
    match.updatedAt = Date.now()
  }
  if (donor) {
    donor[2 /* leases */]++
  }
  if (blocking) {
    releaseFlight(router, match, donor)
    // A mounted success remains renderable while its loader revalidates. Every
    // non-retained blocking generation presents pending state.
    if (!retained) {
      match.status = 'pending'
    }
    onReady?.()
  }
  async function load(target: WorkMatch): Promise<LoaderOutcome> {
    if (signal.aborted) {
      return CANCELED_OUTCOME
    }
    if (!loader) {
      return [SUCCESS, undefined]
    }
    let resource = target._flight
    setFetching(router, target, 'loader', controller)
    try {
      if (!resource) {
        const owner = new AbortController()
        resource = [
          Promise.resolve()
            .then(() =>
              loader(
                getLoaderContext(
                  router,
                  lane,
                  target,
                  route,
                  owner,
                  semanticParent,
                  preload,
                ),
              ),
            )
            .then(normalize, (cause) => normalize(cause, true))
            .then((result): RawLoaderOutcome => {
              if (result[0 /* kind */] === SUCCESS) {
                return result
              }
              // Retire the flight before onError can reenter the router.
              if (router._flights?.get(target.id) === resource) {
                router._flights!.delete(target.id)
                if (!resource![2 /* leases */]) {
                  owner.abort()
                }
              }
              return resource![2 /* leases */]
                ? notifyError(route, result)
                : result
            }),
          owner,
          1,
        ]
        ;(router._flights ??= new Map()).set(target.id, resource)
      }
      target._flight = resource
      target.abortController = resource[1 /* controller */]
      return materializeRedirect(
        router,
        lane,
        route,
        await waitFor(resource[0 /* outcome */], signal),
        options,
      )
    } catch (cause) {
      if (cause !== signal || !signal.aborted) {
        throw cause
      }
      releaseFlight(router, target)
      return CANCELED_OUTCOME
    } finally {
      setFetching(router, target, false, controller)
    }
  }
  const outcome = blocking
    ? load(match).then((result) => {
        settleInto(match, result, preload)
        if (result[0 /* kind */] === SUCCESS) {
          if (routeLoader && !signal.aborted) {
            cacheLoaderMatch(router, match, plannedCacheMatch)
          }
          // Data is available to descendants before the component is ready.
          if (!retained) {
            match.status = 'pending'
          }
        }
        return result
      })
    : Promise.resolve<LoaderOutcome>(
        reloadFailure ?? [SUCCESS, match.loaderData],
      )

  // Observe both imports immediately, even when only the layout will be used.
  const task: LoaderTask = [index, outcome]
  const chunkFailure = (async (): Promise<ChunkFailure | void> => {
    if (outlet === false || signal.aborted) {
      return
    }
    if (
      outlet &&
      (options[6 /* hydration */]?.[1 /* recordedEnd */] === index + 1 ||
        (match._notFound && router.options.notFoundMode === 'root'))
    ) {
      try {
        const lazy = loadLazy(route)
        if (lazy) {
          await (task.lazy = waitFor(lazy, signal))
        }
      } catch {
        // Discovery alone cannot override a known outlet or fire onError.
      }
      if (task.lazy && !signal.aborted) {
        onReady?.()
      }
      if (signal.aborted) {
        return
      }
    }
    try {
      const chunk = outlet
        ? loadComponents(route, 'component', task)
        : loadRouteChunk(route, undefined, onReady, task)
      if (chunk) {
        await waitFor(chunk, signal)
      }
    } catch (cause) {
      const failure: ChunkFailure = [cause]
      if (!outlet && task.layout && !signal.aborted) {
        // Notify a failed layout even while its loader is blocked. A pending
        // import can reject first, so don't assume it was the layout.
        void waitFor(task.layout, signal).catch((error) => {
          const end = lifecycleEnd(lane[1 /* matches */])
          if (Object.is(error, cause) && (!end || index + 1 < end)) {
            failure[1] ??= normalizeLaneError(
              router,
              lane,
              route,
              cause,
              options,
            )
          }
        })
      }
      return failure
    }
    // Readiness requires both the component chunk and loader data.
    if (
      !outlet &&
      blocking &&
      (await outcome)[0 /* kind */] === SUCCESS &&
      match.status === 'pending' &&
      !signal.aborted
    ) {
      match.status = 'success'
      onReady?.()
    }
  })()
  task[2 /* chunkFailure */] = chunkFailure
  tasks.push(task)
  let parent = match
  let parentOutcome = outcome
  if (background) {
    parent = {
      ...match,
      status: 'pending',
      preload: false,
      _flight: donor,
    }
    match.invalid = false
    parentOutcome = load(parent).then((result) => {
      settleInto(parent, result, false)
      return result
    })
    ;(lane[2 /* background */] ??= []).push([
      index,
      parentOutcome,
      chunkFailure,
      parent,
    ])
  }
  // Descendants observe loader outcomes, not pending component imports.
  return parentOutcome.then((result): WorkMatch => {
    const kind = result[0 /* kind */]
    const success = kind === SUCCESS
    if (success ? blocking && parent.status === 'pending' : kind < REDIRECTED) {
      return {
        ...parent,
        status: success ? 'success' : kind === ERROR ? 'error' : 'notFound',
        error: success ? undefined : result[1 /* error */],
        _flight: undefined,
      }
    }
    return parent
  })
}

export async function getLoadBoundary(
  router: AnyRouter,
  matches: Array<AnyRouteMatch>,
  indexed: IndexedOutcome | undefined,
  signal: AbortSignal | undefined,
  limit = matches.length - 1,
  tasks?: Array<LoaderTask> | false,
  lazyErrors?: Map<AnyRoute, unknown>,
): Promise<number> {
  // A fuzzy miss searches the whole path but defaults to its eager owner.
  // A thrown miss starts and defaults at its target within the original cap.
  const outcome = indexed?.[1 /* outcome */]
  const error = outcome?.[0] === ERROR
  const routeId = outcome?.[0 /* kind */] === NOT_FOUND && outcome[1].routeId
  const source = indexed?.[0 /* index */] ?? matches.length - 1
  const target = routeId
    ? (findFirstRouteMatch(matches, routeId)?.index ?? 0)
    : source
  let boundary = Math.min(target, limit)
  // A miss uses the default unless a route handles it. An error must first
  // find an eligible default, and an explicit ancestor still takes priority.
  let handler: FallbackSource = error ? FALLBACK_NONE : FALLBACK_DEFAULT
  for (let i = indexed ? boundary : target; i >= 0; i--) {
    const route = getRoute(router, matches[i]!)
    try {
      const task = tasks && tasks.length && tasks[i - tasks[0]![0]]
      const loading = task
        ? task.lazy
        : tasks !== false &&
          !signal?.aborted &&
          !((isServer ?? router.isServer) && lazyErrors?.has(route)) &&
          loadLazy(route)
      if (loading) {
        await (signal ? waitFor(loading, signal) : loading)
      }
    } catch (cause) {
      // A failed lazy import can still have an eager boundary.
      if (isServer ?? router.isServer) {
        lazyErrors?.set(route, cause)
      }
    }
    if (signal?.aborted) {
      throw signal
    }
    const component = _getLoadFallback(route, !error)
    if (component) {
      boundary = i
      handler = FALLBACK_ROUTE
      break
    }
    if (
      handler === FALLBACK_NONE &&
      component !== false &&
      (i === boundary ||
        (router.options as { defaultErrorComponent?: unknown })
          .defaultErrorComponent)
    ) {
      boundary = i
      handler = FALLBACK_DEFAULT
    }
  }
  if (indexed) {
    indexed[2 /* outlet */] =
      boundary < source && (boundary < target || !boundary)
    indexed[3 /* handler */] = handler
    if (error) {
      const provisional = matches.find((match) => match._notFound)
      if (provisional) {
        provisional._notFound = undefined
      }
    }
  } else if (boundary !== limit) {
    matches[limit]!._notFound = undefined
    matches[boundary]!._notFound = true
  }
  return boundary
}

export function applyFailure(match: AnyRouteMatch, failure: IndexedOutcome) {
  const [, [kind, cause], outlet] = failure
  const notFound = kind === NOT_FOUND
  match._fallback = failure[3]
  match._notFound = (outlet && notFound) || undefined
  match.status = outlet ? 'success' : notFound ? 'notFound' : 'error'
  match.error = notFound ? { ...cause, routeId: match.routeId } : cause
}

type LoadFallback<TNotFound extends boolean> =
  AnyRoute['options'][TNotFound extends true
    ? 'notFoundComponent'
    : 'errorComponent']

/** Probe locally during discovery. After selection, resolve the recorded source against live options. */
export function _getLoadFallback<TNotFound extends boolean>(
  route: AnyRoute,
  notFound: TNotFound,
): LoadFallback<TNotFound>
export function _getLoadFallback<TNotFound extends boolean>(
  route: AnyRoute,
  notFound: TNotFound,
  match: Pick<AnyRouteMatch, '_fallback'>,
  router: AnyRouter,
): LoadFallback<TNotFound>
export function _getLoadFallback(
  route: AnyRoute,
  notFound: boolean,
  match?: Pick<AnyRouteMatch, '_fallback'>,
  router?: AnyRouter,
) {
  const defaults = router?.options as FallbackDefaults | undefined
  const handler = match?._fallback
  if (handler === FALLBACK_NONE) {
    return undefined
  }
  const local = handler === FALLBACK_DEFAULT ? undefined : route.options
  return notFound
    ? (local?.notFoundComponent ?? defaults?.defaultNotFoundComponent)
    : (local?.errorComponent ?? defaults?.defaultErrorComponent)
}

type FallbackDefaults = {
  defaultErrorComponent?: AnyRoute['options']['errorComponent']
  defaultNotFoundComponent?: AnyRoute['options']['notFoundComponent']
  defaultPendingComponent?: AnyRoute['options']['pendingComponent']
}

export async function loadBoundaryChunk(
  router: AnyRouter,
  match: AnyRouteMatch,
  active: () => boolean,
  task?: LoaderTask | false,
  hydrate?: boolean,
) {
  const route = getRoute(router, match)
  // A known owner doesn't need discovery before its guards run.
  if (
    hydrate ||
    (match._notFound &&
      !match._fallback &&
      router.options.notFoundMode === 'root')
  ) {
    try {
      const lazy = task ? task.lazy : active() && loadLazy(route)
      if (lazy) {
        await lazy
      }
    } catch (cause) {
      if (
        hydrate &&
        !task &&
        (((match._notFound || match.status === 'success') &&
          !route.options.component) ||
          (match._fallback === FALLBACK_ROUTE &&
            !_getLoadFallback(route, _getTerminalKind(match) === 404)))
      ) {
        throw cause
      }
    }
  }
  if (!active()) {
    return
  }
  const component = _getLoadFallback(
    route,
    _getTerminalKind(match) === 404,
    match,
    router,
  )
  // A URL miss can still be pending until its layout is ready.
  if (task !== false && (match._notFound || match.status === 'success')) {
    const preload = async (component: unknown) =>
      active() && preloadComponent(component)
    const layout =
      task && 'layout' in task ? task.layout : preload(route.options.component)
    // A task that returned void already prepared the layout.
    if (layout) {
      const chunks = [layout, preload(component)]
      return hydrate && !task ? Promise.all(chunks) : Promise.allSettled(chunks)
    }
  }
  return active() && preloadComponent(component)
}

function discardBackground(router: AnyRouter, lane: Lane<any>): void {
  if (lane[2 /* background */]) {
    transferMatchResources(
      router,
      lane[2 /* background */].map((task) => task[3 /* candidate */]),
    )
    lane[2 /* background */] = undefined
  }
}

async function settleTasks(
  matches: Array<AnyRouteMatch>,
  tasks: Array<LoaderTask>,
  failure?: IndexedOutcome,
  redirectTasks?: Array<BackgroundLoaderTask>,
  gate?: Promise<number>,
): Promise<IndexedOutcome | undefined> {
  async function fail(task: LoaderTask, outcome: LoaderOutcome) {
    const taskIndex = task[0 /* index */]
    if (gate && taskIndex >= (await gate)) {
      return
    }
    if (outcome[0 /* kind */] >= REDIRECTED) {
      throw [taskIndex, outcome] satisfies IndexedOutcome
    }
    // A failure without accepted data can block a deeper fallback.
    if (!('loaderData' in matches[taskIndex]!)) {
      task.failure = outcome
      if (taskIndex === 0 && failure?.[1][0] === ERROR) {
        failure = [taskIndex, outcome]
      }
    }
    if (!failure) {
      failure = [taskIndex, outcome]
      // A descendant already refreshing in the background can redirect.
      if (redirectTasks) {
        await Promise.all(
          redirectTasks.map(
            ([index, result]) =>
              index > taskIndex &&
              result.then((next) => {
                if (next[0 /* kind */] === REDIRECTED) {
                  throw [index, next] satisfies IndexedOutcome
                }
              }),
          ),
        )
      }
    }
  }
  try {
    await Promise.all(
      tasks.map((task) =>
        task[1 /* outcome */].then((outcome) =>
          outcome[0 /* kind */] === SUCCESS ? undefined : fail(task, outcome),
        ),
      ),
    )
  } catch (cause) {
    return cause as IndexedOutcome
  }
  return failure
}

function materializeRedirect(
  router: AnyRouter,
  lane: Lane<any>,
  route: AnyRoute,
  outcome: RawLoaderOutcome,
  options: ExecuteLaneOptions,
  failed?: true,
): LoaderOutcome {
  while (outcome[0 /* kind */] === REDIRECTED) {
    const redirect = outcome[1 /* redirect */]
    const redirectOptions = redirect.options
    try {
      if (redirectOptions.href || redirect.headers.has('Location')) {
        router.resolveRedirect(redirect)
        if (redirectOptions.reloadDocument) {
          return outcome
        }
      }
      if (
        redirectOptions.reloadDocument
          ? options[3 /* preload */]
          : options[1 /* redirects */] >= 20
      ) {
        return outcome
      }
      const location = router.buildLocation({
        ...redirectOptions,
        _fromLocation: lane[0 /* location */],
        _includeValidateSearch: true,
      })
      const publicLocation = location.maskedLocation ?? location
      if (publicLocation.external) {
        // Loader outcomes can be shared by lanes with different search/params.
        // Keep the resolved destination local to this lane.
        const resolved = redirect.clone() as AnyRedirect
        resolved.options = { ...redirectOptions }
        resolved.headers.set('Location', publicLocation.publicHref)
        router.resolveRedirect(resolved)
        // A two-item outcome marks a terminal redirect for preloads.
        return options[3 /* preload */]
          ? [REDIRECTED, resolved]
          : [REDIRECTED, resolved, publicLocation]
      }
      return [REDIRECTED, redirect, location]
    } catch (cause) {
      outcome = failed
        ? [ERROR, cause]
        : notifyError(route, normalize(cause, true))
      failed = true
    }
  }
  return outcome
}

async function reduceLane(
  router: AnyRouter,
  lane: ContextualizedLane,
  tasks: Array<LoaderTask>,
  controller: AbortController,
  settlement: Promise<IndexedOutcome | undefined>,
  boundary: number,
  foreground?: ExecuteLaneOptions,
): Promise<ReducedLane | ControlOutcome> {
  const matches = lane[1 /* matches */]
  const signal = controller.signal
  const hydration = foreground?.[6 /* hydration */]
  let failure = (await settlement) ?? hydration?.[2 /* failure */]
  // Background refreshes start from the rendered branch. Its components
  // (including any existing fallback) are already ready.
  if (!foreground && !failure) {
    return lane as ReducedLane
  }
  const limit = boundary
  if (failure) {
    const [, outcome, outlet] = failure
    // Guards and hydration have already placed their failures, even when
    // the selected route replaces its layout (outlet === false).
    if (outcome[0 /* kind */] >= REDIRECTED) {
      boundary = 0
    } else if (outlet === undefined) {
      boundary = await getLoadBoundary(
        router,
        matches,
        failure,
        signal,
        limit,
        foreground && tasks,
      )
    }
    // Only the initial failure can reappear as the prefix expands. Later
    // blockers are consumed in route order, so their discovery runs once.
    const first = failure
    const firstBoundary = boundary
    for (const task of tasks) {
      const index = task[0 /* index */]
      if (index >= boundary + (failure[2 /* outlet */] ? 1 : 0)) {
        break
      }
      if (task.failure === first[1 /* outcome */]) {
        failure = first
        boundary = firstBoundary
      } else if (task.failure) {
        failure = [index, task.failure]
        boundary = await getLoadBoundary(
          router,
          matches,
          failure,
          signal,
          limit,
          tasks,
        )
      }
    }
  }

  let layoutChunk: LoaderTask | false | undefined
  for (const task of tasks) {
    const index = task[0 /* index */]
    if (!foreground || index > boundary) {
      break
    }
    if (index === boundary) {
      layoutChunk = task
      if (failure?.[1][0] !== ERROR || !failure[2]) {
        break
      }
      // Discovery can fail even when the selected layout is eager.
      if (
        !('layout' in task) &&
        failure !== hydration?.[2 /* failure */] &&
        !signal.aborted
      ) {
        loadComponents(getRoute(router, matches[index]!), 'component', task)
      }
    }
    const match = matches[index]!
    let error: ChunkFailure | void = undefined
    try {
      if (
        boundary < matches.length &&
        index < boundary &&
        task.lazy &&
        !('layout' in task)
      ) {
        await waitFor(task.lazy, signal)
      }
      if (boundary < matches.length && 'layout' in task) {
        if (task.layout) {
          await waitFor(task.layout, signal)
        }
        if ('loaderData' in match) {
          match.status = 'success'
        }
      } else {
        error = await task[2 /* chunkFailure */]
      }
    } catch (cause) {
      const original = await task[2 /* chunkFailure */]
      error = original && Object.is(original[0], cause) ? original : [cause]
    }
    if (error) {
      const outcome = (error[1] ??= normalizeLaneError(
        router,
        lane,
        getRoute(router, match),
        error[0],
        foreground,
      ))
      failure = [index, outcome]
      boundary =
        outcome[0] >= REDIRECTED
          ? index
          : await getLoadBoundary(
              router,
              matches,
              failure,
              signal,
              limit,
              tasks,
            )
      if (boundary <= index) {
        layoutChunk = false
      }
      break
    }
  }

  const control = failure?.[1 /* outcome */]
  if (control && control[0 /* kind */] >= REDIRECTED) {
    if (
      control[0 /* kind */] !== REDIRECTED ||
      control[1 /* redirect */].options.reloadDocument ||
      control[2 /* location */]
    ) {
      discardBackground(router, lane)
      return control as ControlOutcome
    }
    boundary = 0
    failure = [0, [ERROR, new Error('Too many redirects')]]
  }

  if (boundary < matches.length) {
    let match = matches[boundary]!
    if (failure) {
      // The handler can own another route's failure or its own failed chunk
      // without its loader failing. Keep either out of the loader result.
      if (boundary !== failure[0 /* index */] || layoutChunk === false) {
        match = matches[boundary] = takePresentation(match)
      }
      applyFailure(match, failure)
    } else {
      foreground?.[7 /* onReady */]?.()
    }
    try {
      await waitFor(
        loadBoundaryChunk(
          router,
          match,
          () => !signal.aborted,
          foreground ? layoutChunk : false,
          hydration?.[1 /* recordedEnd */] === boundary + 1 &&
            hydration[2 /* failure */] === failure,
        ),
        signal,
      )
    } catch {
      // A boundary preload failure does not replace the selected outcome.
    }
    if (signal.aborted) {
      discardBackground(router, lane)
      return CANCELED_OUTCOME
    }
    if (!failure) {
      match.status = 'success'
    } else if (control?.[0 /* kind */] === REDIRECTED) {
      controller.abort()
      await Promise.all([
        ...tasks.map((task) => task[1 /* outcome */]),
        ...tasks.map((task) => task[2 /* chunkFailure */]),
        ...(lane[2 /* background */] ?? []).map(
          (task) => task[1 /* outcome */],
        ),
      ])
      discardBackground(router, lane)
      transferMatchResources(router, matches)
      applyFailure(match, failure)
    }
  }

  return lane as ReducedLane
}

export async function projectLane(
  router: AnyRouter,
  lane: ReducedLane,
  signal: AbortSignal,
  end = lane[1 /* matches */].length,
): Promise<ProjectedLane> {
  const matches = lane[1 /* matches */]
  for (let index = 0; index < end; index++) {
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
        const [head, scripts] = await waitFor(
          Promise.all([
            routeOptions.head?.(context),
            routeOptions.scripts?.(context),
          ]),
          signal,
        )
        match.meta = head?.meta
        match.links = head?.links
        match.headScripts = head?.scripts
        match.styles = head?.styles
        match.scripts = scripts
      } catch (cause) {
        if (cause === signal && signal.aborted) {
          break
        }
        console.error(cause)
      }
    }
    if (isRenderBoundary(match)) {
      break
    }
  }
  return lane as ProjectedLane
}

async function executeClientLane(
  router: AnyRouter,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  options: ExecuteLaneOptions,
  tx?: LoadTransaction,
): Promise<LaneResult> {
  const hydration = options[6 /* hydration */]
  const start = hydration?.[0 /* prefix */] ?? 0
  if (start === matches.length) {
    // Hydration already selected the boundary, loaded its chunks and ran head.
    return [location, matches]
  }
  const matched = [location, matches as Array<WorkMatch>] as MatchedLane
  const controller = options[0 /* controller */]
  const signal = controller.signal
  const preload = !!options[3 /* preload */]
  let reduced: ReducedLane | ControlOutcome
  try {
    const presented = router.stores.published.get()
    const recordedEnd = hydration?.[1 /* recordedEnd */]
    let end: number
    let plannedBoundary: number
    if (recordedEnd) {
      plannedBoundary = recordedEnd - 1
      // A pending outlet still needs its loader. A replacement does not.
      end =
        hydration[2 /* failure */]?.[2 /* outlet */] === false
          ? plannedBoundary
          : recordedEnd
    } else {
      plannedBoundary = matches.findIndex((match) => match._notFound)
      if (plannedBoundary < 0) {
        plannedBoundary = end = matches.length
      } else {
        if (router.options.notFoundMode !== 'root') {
          plannedBoundary = await getLoadBoundary(
            router,
            matches,
            undefined,
            signal,
            plannedBoundary,
          )
        }
        end = plannedBoundary + 1
      }
    }
    // A partial handoff commits only the prefix, which both phases skip.
    let retainedEnd = start
    while (retainedEnd < plannedBoundary) {
      const match = matches[retainedEnd]!
      const committed = options[2 /* base */][retainedEnd]
      const visible = presented[retainedEnd]
      if (
        committed?.id !== match.id ||
        committed.status !== 'success' ||
        match.preload ||
        visible?.id !== match.id ||
        visible.status !== 'success'
      ) {
        break
      }
      retainedEnd++
      if (isRenderBoundary(committed) || isRenderBoundary(visible)) {
        break
      }
    }
    if (tx) {
      tx[7 /* planning */] = true
    }
    let failure: IndexedOutcome | undefined
    // Keep serial hooks and planning in the same turn: a synchronous lane
    // must claim its predecessor's flights before the first yield.
    for (let index = start; index < end; index++) {
      const match = matches[index]!
      const route = getRoute(router, match)
      const routeOptions = route.options
      const previousStatus = match.status
      const parentContext =
        matches[index - 1]?.context ?? router.options.context ?? {}
      match.abortController = controller
      let guard = false
      let outcome: LoaderOutcome
      try {
        const common = hookOptions(router, matched, match, controller, preload)
        const routeContext = (match._ctx ||= routeOptions.context
          ? routeOptions.context({
              ...common,
              deps: match.loaderDeps,
              context: parentContext,
            } satisfies RouteContextOptions<any, any, any, any, any>) || {}
          : undefined)
        match.context = { ...parentContext, ...routeContext }
        if (signal.aborted) {
          throw signal
        }
        const validationError = match.paramsError ?? match.searchError
        if (validationError !== undefined) {
          throw validationError
        }
        const beforeLoad = routeOptions.beforeLoad
        if (!beforeLoad) {
          continue
        }
        guard = true
        if (index >= retainedEnd) {
          match.status = 'pending'
          options[7 /* onReady */]?.()
        }
        let value = beforeLoad({
          ...common,
          search: match.search,
          context: match.context,
          ...router.options.additionalContext,
        })
        if (isPromise(value)) {
          setFetching(router, match, 'beforeLoad', controller)
          value = waitFor(value, signal)
        }
        // A queued replacement can supersede even a synchronous guard.
        const result = await value
        if (signal.aborted) {
          throw signal
        }
        outcome = materializeRedirect(
          router,
          matched,
          route,
          normalize(result, false),
          options,
        )
        if (outcome[0 /* kind */] === SUCCESS) {
          match.context = { ...match.context, ...result }
          continue
        }
        releaseFlight(router, match)
      } catch (cause) {
        if (signal.aborted) {
          throw signal
        }
        outcome = normalizeLaneError(
          router,
          matched,
          route,
          cause,
          options,
          match,
        )
      } finally {
        if (guard) {
          match.status = previousStatus
          if (match.isFetching) {
            setFetching(router, match, false, controller)
          }
        }
      }

      failure = [index, outcome]
      options[4 /* sync */] = true
      end = index
      if (tx) {
        // A queued reveal can run during lazy boundary selection. The failed
        // guard can still show pending UI, but its skipped children cannot.
        tx[8 /* pendingEnd */] = end + 1
      }
      if (outcome[0 /* kind */] === NOT_FOUND) {
        plannedBoundary = await getLoadBoundary(
          router,
          matches,
          failure,
          signal,
        )
        // Only a retried guard has both a settled prior match and current context.
        if (guard && index < plannedBoundary && previousStatus === 'pending') {
          const prior = options[2 /* base */][end]
          if (prior?.id === match.id && prior.status !== 'pending') {
            match.status = initialMatchStatus(route, true)
          }
        }
        // Only static intermediaries can inherit the guard's current context.
        for (let i = end + 1; i < plannedBoundary; i++) {
          const skipped = matches[i]!
          const route = getRoute(router, skipped)
          if (
            route.options.context ||
            (skipped.paramsError ?? skipped.searchError) !== undefined ||
            initialMatchStatus(route) === 'pending'
          ) {
            break
          }
          skipped.context = { ...match.context }
          skipped.status = 'success'
        }
        end = Math.min(end, plannedBoundary + 1)
      } else if (outcome[0 /* kind */] >= REDIRECTED) {
        end = 0
      }
      break
    }

    if (tx) {
      tx[7 /* planning */] = false
    }
    if (!failure && hydration?.[2 /* failure */]?.[2 /* outlet */] === false) {
      // A recorded replacement skips its hooks, not its parent's new context.
      const match = matches[end]!
      match.context = {
        ...(matches[end - 1]?.context ?? router.options.context),
        ...match._ctx,
      }
    }
    const lane = matched as ContextualizedLane
    const tasks: Array<LoaderTask> = []
    let semanticParent = start
      ? Promise.resolve(matches[start - 1]!)
      : undefined
    for (let index = start; index < end && !signal.aborted; index++) {
      semanticParent = createLoaderTask(
        router,
        lane,
        index,
        tasks,
        semanticParent,
        options,
        retainedEnd,
        index === plannedBoundary
          ? (failure?.[2 /* outlet */] ?? true)
          : undefined,
      )
    }
    if (!failure) {
      // Successful plans claim flights synchronously, then allow another
      // same-turn navigation to claim any reservations before the sweep.
      await Promise.resolve()
    }
    if (!signal.aborted && !preload) {
      const abort: Array<AbortController> = []
      for (const [id, flight] of router._flights ?? []) {
        if (!flight[2 /* leases */]) {
          router._flights!.delete(id)
          abort.push(flight[1 /* controller */])
        }
      }
      for (const controller of abort) {
        controller.abort()
      }
    }
    const background = matched[2 /* background */]
    const reduction = reduceLane(
      router,
      lane,
      tasks,
      controller,
      settleTasks(matches, tasks, failure, background),
      plannedBoundary,
      options,
    )
    if (background) {
      matched[3 /* backgroundSettlement */] = settleTasks(
        matches,
        background,
        undefined,
        undefined,
        reduction.then(
          (foreground) => (isControl(foreground) ? 0 : renderedEnd(matches)),
          () => 0,
        ),
      )
    }
    reduced = await reduction
  } catch (cause) {
    discardBackground(router, matched)
    if (cause === signal && signal.aborted) {
      return CANCELED_OUTCOME
    }
    throw cause
  }
  if (isControl(reduced)) {
    return reduced
  }
  return projectLane(router, reduced, signal)
}

/**
 * Waits for `pendingMs`, then presents the complete lane. Rendering applies the
 * selected boundary cutoff while retaining every match's structural state.
 * A replacement load for the same match keeps the timer; choosing a different
 * match resets it. `pendingMinMs` starts after the fallback renders.
 */
function offerPending(router: CoordinatorRouter, tx: LoadTransaction): void {
  if (router._tx !== tx) {
    return
  }
  const matches = tx[3 /* matches */]
  const presented = router.stores.published.get()
  let session = router._pending
  const end = tx[8 /* pendingEnd */]
  for (let index = 0; index < matches.length && index !== end; index++) {
    const match = matches[index]!
    const success = !isRenderBoundary(match)
    const presentedPending =
      presented[index]?.id === match.id &&
      presented[index]?.status === 'pending'
    if (success && !presentedPending) {
      continue
    }
    const options = getRoute(router, match).options
    const delay =
      success || match.invalid
        ? 0
        : (options.pendingMs ?? router.options.defaultPendingMs)
    const component = _getPendingComponent(options, router)
    if (!component || typeof delay !== 'number' || delay === Infinity) {
      if (session) {
        session[0 /* generation */] = tx
        session[2 /* deadline */] = 0
        session[4 /* ack */] = true
      }
      return
    }
    const min = options.pendingMinMs ?? router.options.defaultPendingMinMs ?? 0
    if (session?.[1 /* boundaryId */] === match.id) {
      if (
        session[4 /* ack */] &&
        session[0 /* generation */] === tx &&
        session[5 /* component */] === component
      ) {
        return
      }
      session[0 /* generation */] = tx
      session[5 /* component */] = component
    } else {
      clearTimeout(session?.[3 /* revealTimer */])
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
      if (presentedPending) {
        return
      }
    }
    if (!session[4 /* ack */]) {
      clearTimeout(session[3 /* revealTimer */])
      const remaining = session[2 /* deadline */] - Date.now()
      if (remaining > 0) {
        session[3 /* revealTimer */] = setTimeout(
          () => offerPending(router, tx),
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
    session &&
    (router._tx === tx ||
      !router._tx?.[3 /* matches */].some(
        (match) => match.id === session[1 /* boundaryId */],
      ))
  ) {
    clearTimeout(session[3 /* revealTimer */])
    router._pending = undefined
  }
}

async function awaitPendingMinimum(
  router: CoordinatorRouter,
  tx: LoadTransaction,
): Promise<void> {
  const session = router._pending
  if (!session) {
    return
  }
  clearTimeout(session[3 /* revealTimer */])
  const remaining = session[2 /* deadline */] - Date.now()
  const id = session[1 /* boundaryId */]
  if (
    !session[4 /* ack */] ||
    remaining <= 0 ||
    tx[3 /* matches */].find(
      (match) => match.id === id || isRenderBoundary(match),
    )?.id !== id
  ) {
    return
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await waitFor(
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, remaining)
      }),
      tx[0 /* controller */].signal,
    )
  } catch {}
  clearTimeout(timer)
}

function publishMatches(
  router: CoordinatorRouter,
  matches: Array<AnyRouteMatch>,
): void {
  router._committed = matches
  router.stores.setMatches(matches)
}

export function commitMatches(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  matches: LaneMatches<'projected'>,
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
    // An unsettled descendant behind a fallback must not evict a newer preload.
    if (visible || match.status === 'success') {
      superseded.add(match.id)
    }
    visible &&= !isRenderBoundary(match)
  }
  const cached = new Map<string, AnyRouteMatch>()
  if (process.env.NODE_ENV === 'production' || !tx[6 /* refresh */]) {
    const now = Date.now()
    for (const match of [...previous, ...previousCached.values()]) {
      if (match.status !== 'success' || superseded.has(match.id)) {
        continue
      }
      const work = match as WorkMatch
      const options = getRoute(router, work).options
      if (
        !options.loader ||
        now - match.updatedAt >=
          ((match.preload
            ? (options.preloadGcTime ?? router.options.defaultPreloadGcTime)
            : (options.gcTime ?? router.options.defaultGcTime)) ?? 300_000)
      ) {
        continue
      }
      cached.set(
        match.id,
        previousCached.get(match.id) === match
          ? match
          : ({
              ...match,
              _flight: undefined,
              isFetching: false,
              context: {},
            } as WorkMatch),
      )
    }
  }
  // The lane becomes committed before publication can synchronously reenter.
  tx[3 /* matches */] = []
  router._cache = cached
  // Publish lifecycle membership with its branch before observers can reenter.
  const nextEnd = (router._lifecycleEnd = lifecycleEnd(matches))
  publishMatches(router, matches)
  // Retained cache objects keep their leases; only departing owners need handoff.
  transferMatchResources(
    router,
    [...previousCached.values(), ...previous],
    matches,
    cached,
  )
  if (process.env.NODE_ENV !== 'production') {
    tx[6 /* refresh */]?.[0 /* handoff */]?.()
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
  router: CoordinatorRouter,
  tx: LoadTransaction,
  outcome: RedirectOutcome,
): Promise<void> {
  const options = outcome[1 /* redirect */].options
  const location = outcome[2 /* location */]
  if (!location) {
    return router.navigate({
      ...options,
      replace: true,
      ignoreBlocker: true,
    } as any)
  }
  if (options.reloadDocument) {
    return router.navigate({
      href: (location.maskedLocation ?? location).publicHref,
      reloadDocument: true,
      replace: true,
      ignoreBlocker: true,
    } as any)
  }
  ;(location as ParsedLocation & { _redirects?: number })._redirects =
    tx[1 /* redirects */] + 1
  router._pendingLocation = location
  const committed = router.commitLocation({
    ...location,
    viewTransition: options.viewTransition,
    replace: true,
    resetScroll: options.resetScroll,
    hashScrollIntoView: options.hashScrollIntoView,
    ignoreBlocker: true,
  })
  queueMicrotask(() => {
    if (router._pendingLocation === location) {
      router._pendingLocation = undefined
    }
  })
  return committed
}

async function runBackground(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  base: Array<AnyRouteMatch>,
  tasks: Array<BackgroundLoaderTask>,
  settlement: Promise<IndexedOutcome | undefined>,
): Promise<void> {
  const next = base.map((match) => acquireMatch({ ...match }))
  const end = router._lifecycleEnd
  for (const [index, , , candidate] of tasks) {
    const match = next[index]!
    let presentation = candidate
    // A candidate already marked by URL matching owns its own refreshed
    // payload. Only carry over a boundary selected later by the foreground.
    if (index + 1 === end && !(match._notFound && candidate._notFound)) {
      await settlement
      // A redirect can settle the batch while this loader still owns late writes.
      if (candidate.status === 'success') {
        presentation = takePresentation(candidate)
      }
      presentation.status = match.status
      presentation._notFound = match._notFound
      presentation._fallback = match._fallback
      presentation.error = match.error
    }
    releaseFlight(router, match)
    next[index] = presentation
  }
  // The clones inherit beforeLoad context from the committed foreground lane.
  const lane = [tx[2 /* location */], next] as ContextualizedLane
  // The two branches own distinct matches. Switch the retiring branch before
  // publication, since a subscriber can synchronously start a new navigation.
  let retiring = next
  let reduced: ReducedLane | ControlOutcome
  try {
    reduced = await reduceLane(
      router,
      lane,
      tasks,
      tx[0 /* controller */],
      settlement,
      end ? end - 1 : next.length,
    )
    if (!isControl(reduced)) {
      await projectLane(router, reduced, tx[0 /* controller */].signal)
      if (router._tx !== tx || router._committed !== base) {
        return
      }
      for (const match of next) {
        const cached = router._cache.get(match.id) as WorkMatch | undefined
        if (cached?._flight && cached._flight === match._flight) {
          router._cache.delete(match.id)
          releaseFlight(router, cached)
        }
      }
      retiring = base
      publishMatches(router, next)
      return
    }
  } finally {
    transferMatchResources(router, retiring)
  }
  if (
    reduced[0 /* kind */] === REDIRECTED &&
    router._tx === tx &&
    router._committed === base
  ) {
    await followRedirect(router, tx, reduced)
  }
}

async function runClientTransaction(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  forceStaleReload: boolean,
  emit: (type: keyof RouterEvents, owner: LoadTransaction) => void,
  sync?: boolean,
  hydration?: HydrationContinuation,
): Promise<void> {
  const result = await executeClientLane(
    router,
    tx[2 /* location */],
    tx[3 /* matches */],
    [
      tx[0 /* controller */],
      tx[1 /* redirects */],
      router._committed,
      undefined,
      sync,
      forceStaleReload,
      hydration,
      () => offerPending(router, tx),
    ],
    tx,
  )

  if (isControl(result)) {
    const follow = result[0 /* kind */] === REDIRECTED && router._tx === tx
    if (!follow || result[1 /* redirect */].options.reloadDocument) {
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
  const matches = result[1 /* matches */]
  if (router._tx === tx) {
    // Only an acknowledged fallback owns a minimum. Recheck at the commit
    // boundary because native view transitions can defer their update callback.
    await awaitPendingMinimum(router, tx)
  }
  if (router._tx !== tx) {
    finishPending(router, tx)
    transferMatchResources(router, matches)
    discardBackground(router, result)
    return
  }
  const toLocation = tx[2 /* location */]
  const background = result[2 /* background */]
  await router.startViewTransition(async () => {
    if (router._tx === tx) {
      await awaitPendingMinimum(router, tx)
    }
    if (router._tx !== tx) {
      finishPending(router, tx)
      transferMatchResources(router, matches)
      discardBackground(router, result)
      return
    }
    const commit = () => {
      finishPending(router, tx)
      commitMatches(router, tx, matches, hydration?.[0 /* prefix */])
      emit('onLoad', tx)
      emit('onBeforeRouteMount', tx)
    }
    const rendered = await router.startTransition(commit, matches)
    if (process.env.NODE_ENV !== 'production' && tx[6 /* refresh */]) {
      tx[6 /* refresh */] = undefined
    }
    if (router._tx !== tx) {
      discardBackground(router, result)
      return
    }
    if (background) {
      // Publish background matches only after the foreground acknowledgement.
      // Otherwise fast work can replace the acknowledged generation
      // before the framework commits it and strand the navigation.
      runBackground(
        router,
        tx,
        matches,
        background,
        result[3 /* backgroundSettlement */]!,
      ).catch(console.error)
    }
    router.batch(() => {
      router.stores.resolvedLocation.set(toLocation)
      router.stores.status.set('idle')
      emit('onResolved', tx)
      if (rendered) {
        emit('onRendered', tx)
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
  const { stores } = router
  const resolvedLocation = stores.resolvedLocation.get()
  const previousLocation = resolvedLocation ?? stores.location.get()
  const location = router.latestLocation
  const pendingLocation = router._pendingLocation as
    | (ParsedLocation & { _redirects?: number })
    | undefined
  const redirects =
    pendingLocation?.href === location.href
      ? (pendingLocation._redirects ?? 0)
      : 0
  const handoff = router._handoff
  const adopt = rematerialize ? undefined : handoff
  const previousPreflight = router._preflight
  const preflight = (router._preflight = new AbortController())
  const { signal } = preflight
  adopt?.()
  previousPreflight?.abort()
  // Listeners can synchronously navigate. Check the owner of this phase before
  // each event, using the private preflight signal until the transaction exists.
  const changeInfo = getLocationChangeInfo(location, resolvedLocation)
  const emit = (type: keyof RouterEvents, owner?: LoadTransaction) => {
    if (owner ? router._tx === owner : !signal.aborted) {
      router.emit({ type, ...changeInfo })
    }
  }
  emit('onBeforeNavigate')
  emit('onBeforeLoad')
  if (signal.aborted) {
    await awaitCurrent(router, previousOwner)
    return
  }
  const sameHref = previousLocation.href === location.href
  const matches =
    process.env.NODE_ENV !== 'production' && rematerialize
      ? router.matchRoutes(location, {
          _controller: preflight,
          _rematerialize: true,
        })
      : router.matchRoutes(location, { _controller: preflight })
  matches.forEach(acquireMatch)
  const hydration = adopt?.(matches)
  if (signal.aborted) {
    transferMatchResources(router, matches)
    await awaitCurrent(router, previousOwner)
    return
  }
  router._preflight = undefined

  let settle: ((value: void | PromiseLike<void>) => void) | undefined
  const run = () =>
    runClientTransaction(router, tx, sameHref, emit, opts?.sync, hydration)
  const done = opts?.sync
    ? new Promise<void>((resolve) => (settle = resolve))
    : Promise.resolve().then(run)
  const tx: LoadTransaction = [
    hydration?.[3 /* controller */] ?? preflight,
    redirects,
    location,
    matches,
    Date.now(),
    done.then(() => awaitCurrent(router, tx)),
    undefined,
    false,
  ]
  if (process.env.NODE_ENV !== 'production' && rematerialize) {
    tx[6 /* refresh */] = [handoff]
    router._refreshNextLoad = undefined
  }
  router._tx = tx
  if (previousOwner) {
    for (const match of stores.matches.get() as Array<WorkMatch>) {
      if (router._tx !== tx) {
        break
      }
      if (match.isFetching) {
        setFetching(router, match, false)
      }
    }
    previousOwner[0 /* controller */].abort()
    // An abort listener may have installed another same-ID successor.
    transferMatchResources(
      router,
      previousOwner[3 /* matches */],
      router._tx[3 /* matches */],
    )
  }
  if (router._tx !== tx) {
    transferMatchResources(router, tx[3 /* matches */])
    tx[3 /* matches */] = []
    settle?.()
    await awaitCurrent(router, tx)
    return
  }
  router.batch(() => {
    stores.status.set('pending')
    stores.location.set(location)
  })
  // An unresolved cold root has no UI to retain. Provisional not-found waits
  // for lazy routes to place the final boundary.
  if (
    hydration ||
    (!router._committed.length &&
      matches[0]?.status !== 'success' &&
      !matches.some((match) => match._notFound))
  ) {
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
    const base = router._committed
    const controller = new AbortController()
    let matches: Array<AnyRouteMatch> | undefined
    let active: boolean | Map<AbortController, Array<AnyRouteMatch>> | undefined
    let result: LaneResult
    try {
      try {
        matches = router.matchRoutes(location, {
          _controller: controller,
        })
        matches.forEach(acquireMatch)
        active = (router._preloads ??= new Map()).set(controller, matches)
        result = await executeClientLane(router, location, matches, [
          controller,
          redirects,
          base,
          true,
        ])
      } finally {
        if (active) {
          active = (
            active as Map<AbortController, Array<AnyRouteMatch>>
          ).delete(controller)
          transferMatchResources(router, matches!)
        }
        controller.abort()
      }
      if (!isControl(result)) {
        return result[1 /* matches */]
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
  const { stores } = router

  const previousPreflight = router._preflight
  const controller = (router._preflight = new AbortController())
  previousPreflight?.abort()
  const { signal } = controller
  // Use the same cancellation exit as waitFor, but only a new slot owner
  // supersedes synchronous work.
  const isCurrent = () => router._preflight === controller
  const checkCurrent = () => {
    if (!isCurrent()) {
      throw signal
    }
  }

  let location: AnyRouter['latestLocation']
  let presented: Array<AnyRouteMatch>
  let needsClientLoad: boolean
  try {
    const hydration = router.options.hydrate?.(dehydratedRouter!.dehydratedData)
    if (isPromise(hydration)) {
      await waitFor(hydration, signal)
    }
    checkCurrent()
    // Hydration trusts transported context and beforeLoad. The raw history
    // entry owns the handoff; route structure is verified after rematching.
    const { href: handoffHistoryHref, state: handoffHistoryState } =
      router.history.location
    router.updateLatestLocation()
    location = router.latestLocation
    stores.location.set(location)
    const candidates = router.matchRoutes(location, {
      _controller: controller,
    })
    checkCurrent()
    const count = candidates.length
    const wireCount = dehydratedMatches.length
    // A longer payload can only describe a shorter local lane through its
    // existing URL miss. Otherwise no transported work belongs to this URL.
    const shared = wireCount > count ? lifecycleEnd(candidates) : wireCount
    let verified = 0
    while (
      verified < shared &&
      dehydratedMatches[verified]!.i ===
        dehydrateSsrMatchId(candidates[verified]!.id)
    ) {
      verified++
    }
    const last = dehydratedMatches[verified - 1]
    // A successful or pending layout can still own a child failure in its outlet.
    const pendingLayout = last?.s === 'pending'
    const outlet = pendingLayout || last?.s === 'success'
    let recordedEnd = last && (last.g || last.f || !outlet) ? verified : 0
    // Only an identity-checked server boundary displaces a provisional URL miss.
    if (recordedEnd || pendingLayout) {
      const eager = candidates[lifecycleEnd(candidates) - 1]
      if (eager) {
        eager._notFound = false
      }
    }

    let prefix = 0
    let boundary: AnyRouteMatch | undefined
    const retryFrom = (index: number) => {
      checkCurrent()
      // The failing route's identity is still verified, but no descendant is.
      if (index < verified) {
        verified = index + 1
      }
      recordedEnd = 0
      // A fresh hydration lane has transported results, not client loader flights.
      for (let i = index; i < prefix; i++) {
        const match = candidates[i]!
        if (
          !match.invalid &&
          'loaderData' in match &&
          getRoute(router, match).options.loader
        ) {
          cacheLoaderMatch(
            router,
            // Only an accepted loader result can survive a failed import.
            {
              ...match,
              status: 'success',
              error: undefined,
              preload: true,
            } as SettledMatch,
            router._cache.get(match.id),
          )
        }
      }
      if (index < prefix) {
        prefix = index
      }
    }

    // Adopt the contiguous resolved prefix. An ssr:false layout may hide an
    // already settled guard result, but never grants it projection authority.
    let terminal: boolean | undefined
    const chunks: Array<Promise<boolean> | false | undefined> = []
    for (; prefix < verified; prefix++) {
      const match = candidates[prefix]!
      const dehydrated = dehydratedMatches[prefix]!
      const { ssr, e: error, s } = dehydrated
      const status = (match.status =
        ssr === false && s === 'success' ? 'pending' : s)
      const pending = status === 'pending'
      const route = getRoute(router, match)
      const options = route.options
      match.invalid = !!dehydrated.invalid
      if (
        'l' in dehydrated ||
        (status === 'success' &&
          !match.invalid &&
          error === undefined &&
          options.loader)
      ) {
        match.loaderData = dehydrated.l
      }
      match.ssr = options.ssr = ssr
      match.updatedAt = dehydrated.u
      match.error = error
      match._notFound ||= dehydrated.g
      // A server-rendered URL miss uses the route's live fallback. A miss
      // found only on the client has no server outlet to hydrate.
      match._fallback =
        dehydrated.f ?? (dehydrated.g ? FALLBACK_ROUTE : undefined)
      terminal = isRenderBoundary(match)
      const dataOnly = ssr === 'data-only'
      if (pending || dataOnly || ssr === false) {
        boundary ??= match
      }
      // Observe imports immediately, but retire failed matches in route order.
      try {
        const ready = pending
          ? dehydrated.p && !options.pendingComponent && loadLazy(route)
          : terminal
            ? loadBoundaryChunk(router, match, isCurrent, undefined, true)
            : loadRouteChunk(route, dataOnly ? 'component' : undefined)
        if (ready) {
          chunks[prefix] = ready.then(
            () => true,
            () => false,
          )
        }
      } catch {
        chunks[prefix] = false
      }
      if (terminal) {
        // Pending owns its assets but still needs to run its client hooks.
        verified = prefix + 1
        if (pending) {
          break
        }
      }
    }
    if (!terminal) {
      boundary ??= candidates[prefix]
    }
    let contextEnd = recordedEnd && !last!.g ? recordedEnd : verified
    for (let index = 0; index < chunks.length; index++) {
      const ready = chunks[index]
      if (ready === false || (ready && !(await waitFor(ready, signal)))) {
        contextEnd = index
        retryFrom(index)
        break
      }
    }
    checkCurrent()
    if (contextEnd === boundary?.index) {
      contextEnd++
    }
    const lane = [location, candidates] satisfies MatchedLane
    let parentContext = router.options.context ?? {}
    for (let index = 0; index < contextEnd; index++) {
      const match = candidates[index]!
      const options = getRoute(router, match).options
      let routeContext
      if (options.context) {
        try {
          // There is no beforeLoad call in hydration, so the hook owns this input.
          const args = hookOptions(
            router,
            lane,
            match,
            controller,
            false,
          ) as RouteContextOptions<any, any, any, any, any>
          args.deps = match.loaderDeps
          args.context = parentContext
          routeContext = match._ctx = options.context(args) || {}
        } catch {
          // A recorded child behind a pending layout hasn't been adopted yet.
          if (
            !match._notFound &&
            (index + 1 !== recordedEnd || (outlet && index < prefix))
          ) {
            // Never present transported success without reconstructed context.
            if (!boundary || index < boundary.index) {
              boundary = match
            }
            retryFrom(index)
            break
          }
        }
        checkCurrent()
      }
      parentContext = match.context = {
        ...parentContext,
        ...routeContext,
        ...(index < prefix && dehydratedMatches[index]!.b),
      }
    }

    await projectLane(router, lane, signal, verified)
    checkCurrent()
    if (
      terminal &&
      prefix === shared &&
      (recordedEnd ||
        wireCount >= count ||
        router.options.notFoundMode === 'root')
    ) {
      prefix = count
    }
    const partial = prefix < count
    const committed = partial ? candidates.slice(0, prefix) : candidates
    needsClientLoad = partial || !!boundary
    presented = candidates
    let dataOnlyAssetEnd: number | undefined
    if (boundary) {
      const { ssr, index } = boundary
      const dataOnly = ssr === 'data-only'
      // A shell omits its first client-only match. A full-SSR reconstruction
      // failure, in contrast, did not render a pending fallback on the server.
      if (
        ((dataOnly || ssr === false) && index < verified) ||
        index === wireCount
      ) {
        try {
          const chunk = preloadComponent(
            _getPendingComponent(getRoute(router, boundary).options, router),
          )
          if (chunk) {
            await waitFor(chunk, signal)
          }
        } catch {
          // Pending UI does not own the accepted data or terminal result.
        }
        checkCurrent()
      }
      // A verified descendant proves this data-only boundary was nonterminal.
      if (dataOnly && verified > index + 1) {
        dataOnlyAssetEnd = verified
      }
      presented = candidates.slice()
      presented[index] = {
        ...boundary,
        status: 'pending',
        ssr: dataOnly ? ssr : false,
        _assetEnd: dataOnlyAssetEnd,
      }
    }

    const handoff: NonNullable<AnyRouter['_handoff']> = (matches) => {
      if (router._handoff !== handoff) {
        return
      }
      const historyLocation = router.history.location
      let same = 0
      if (
        needsClientLoad &&
        !router._tx &&
        router.latestLocation.href === location.href &&
        historyLocation.href === handoffHistoryHref &&
        historyLocation.state === handoffHistoryState &&
        router._committed === committed &&
        verified &&
        !signal.aborted
      ) {
        // Probe before navigation events. A live handoff stays available until
        // a planner presents its freshly matched lane.
        if (!matches) {
          return
        }
        if (matches.length === count) {
          while (same < count && candidates[same]!.id === matches[same]!.id) {
            same++
          }
        }
      }
      router._handoff = undefined
      if (!matches || !same || same < prefix || same < recordedEnd) {
        controller.abort()
        return
      }
      const recorded = recordedEnd - 1
      // Legacy outlet misses have a payload but no recorded handler.
      let failure: IndexedOutcome | undefined
      if (recorded >= prefix && last && (!last.g || last.e)) {
        const cause = last.e
        failure = [
          recorded,
          isNotFound(cause) ? [NOT_FOUND, cause] : [ERROR, cause],
          outlet,
          last.f,
        ]
      }
      for (let index = 0; index < count; index++) {
        const match = matches[index]!
        const hydrated = candidates[index]!
        if (index < prefix) {
          // Rematching may have borrowed a preload newer than the document.
          releaseFlight(router, match)
          matches[index] = { ...hydrated }
        } else {
          match.abortController = controller
          if (index < same) {
            match._ctx = hydrated._ctx ?? match._ctx
          }
        }
        if (partial) {
          matches[index]!._notFound = recordedEnd
            ? !failure && recorded === index && last?.g
            : match._notFound
        }
      }
      if (dataOnlyAssetEnd) {
        matches[boundary!.index]!._assetEnd = Math.min(same, dataOnlyAssetEnd)
      }
      return [prefix, recordedEnd, failure, controller]
    }
    router._committed = committed
    router._lifecycleEnd = lifecycleEnd(committed)
    router._handoff = handoff
    router._preflight = undefined
  } catch (cause) {
    if (isCurrent()) {
      router._preflight = undefined
      controller.abort(cause)
    }
    if (cause !== signal) {
      throw cause
    }
    return
  }
  router.batch(() => {
    stores.setMatches(presented)
    stores.status.set('idle')
    if (!needsClientLoad) {
      stores.resolvedLocation.set(location)
    }
  })
}
