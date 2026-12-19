// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isNotFound, isNotFoundMatch } from './not-found'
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
): Promise<void> | undefined {
  return (component as PreloadableObj | undefined)?.preload?.()
}

function preloadPair(page: unknown, fallback: unknown) {
  const first = preloadComponent(page)
  try {
    const second = preloadComponent(fallback)
    return first && second
      ? Promise.all([first, second]).then(() => {})
      : (first ?? second)
  } catch (cause) {
    void first?.catch(() => {})
    throw cause
  }
}

export function preparePending(router: AnyRouter, route: AnyRoute) {
  return preloadComponent(
    route.options.pendingComponent ??
      (router.options as any).defaultPendingComponent,
  )
}

export function loadRouteChunk(
  route: AnyRoute,
  // `false` waits only for lazy route options, before a boundary is selected.
  componentType?: 'errorComponent' | 'notFoundComponent' | false,
): Promise<void> | undefined {
  const loading = loadOptions(route)
  if (componentType === false) {
    return loading
  }
  const prepare = () =>
    componentType
      ? preloadComponent(route.options[componentType])
      : preloadPair(route.options.component, route.options.pendingComponent)
  return loading ? loading.then(prepare) : prepare()
}

// A rejected import is retryable by the next load, not by another phase of this one.
export type ChunkLane = { imports?: Map<AnyRoute, Promise<void>> }

export function loadOptions(
  route: AnyRoute,
  lane?: ChunkLane,
): Promise<void> | undefined {
  const original = lane?.imports?.get(route)
  if (original || !route.lazyFn || route._lazy === true) {
    return original
  }

  let promise = route._lazy
  if (!promise) {
    try {
      promise = route.lazyFn().then(
        (lazyRoute) => {
          // HMR clears the owner before an obsolete import can settle.
          if (
            process.env.NODE_ENV === 'production' ||
            route._lazy === promise
          ) {
            const { id: _id, ...options } = lazyRoute.options
            Object.assign(route.options, options)
            route._lazy = true
          }
        },
        (error) => {
          if (
            process.env.NODE_ENV === 'production' ||
            route._lazy === promise
          ) {
            route._lazy = undefined
          }
          throw error
        },
      )
      route._lazy = promise
    } catch (cause) {
      if (!lane) {
        throw cause
      }
      promise = Promise.reject(cause)
    }
  }
  if (lane) {
    ;(lane.imports ??= new Map()).set(route, promise)
  }
  return promise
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
  reportEnd?: number,
] &
  ChunkLane & { readonly [lanePhase]?: TPhase }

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

// The owner is part of the required prefix only when it renders its outlet.
export type Boundary = [
  index: number,
  requiredEnd: number,
  useDefault?: boolean,
]

type IndexedOutcome = [
  index: number,
  outcome: LoaderOutcome,
  boundary?: Boundary,
  ready?: Promise<void> | true,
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

type ChunkFailure = () => IndexedOutcome
type Chunks = [
  layout?: Promise<void>,
  normal?: Promise<unknown>,
  optionsFailure?: ChunkFailure,
]

type LoaderTask = [
  index: number,
  outcome: Promise<LoaderOutcome> | undefined,
  chunks?: Chunks | Promise<Chunks>,
  candidate?: WorkMatch,
]

type BackgroundLoaderTask = [
  index: number,
  outcome: Promise<LoaderOutcome>,
  chunks: Chunks | Promise<Chunks> | undefined,
  candidate: WorkMatch,
]

type ExecuteLaneOptions = [
  controller: AbortController,
  redirects: number,
  base: Array<AnyRouteMatch>,
  preload?: boolean,
  sync?: boolean,
  forceStaleReload?: boolean,
  resolvedPrefix?: number,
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

function normalize(
  value: unknown,
  rejected: boolean,
  routeId?: string,
): RawLoaderOutcome {
  if (isRedirect(value)) {
    return [REDIRECTED, value]
  }
  if (isNotFound(value)) {
    return [NOT_FOUND, value.routeId ? value : { ...value, routeId }]
  }
  if (!rejected) {
    return [SUCCESS, value]
  }
  if (isPromise(value)) {
    value = new Error('A Promise was thrown', { cause: value })
  }
  return [ERROR, value]
}

function normalizeError(route: AnyRoute, cause: unknown): RawLoaderOutcome {
  let outcome = normalize(cause, true, route.id)
  if (outcome[0 /* kind */] !== ERROR) {
    return outcome
  }
  try {
    route.options.onError?.(outcome[1 /* error */])
  } catch (onErrorCause) {
    outcome = normalize(onErrorCause, true, route.id)
  }
  return outcome
}

function normalizeLaneError(
  router: AnyRouter,
  lane: Lane<any>,
  route: AnyRoute,
  cause: unknown,
  options: ExecuteLaneOptions,
): LoaderOutcome {
  if (options[0 /* controller */].signal.aborted) {
    return CANCELED_OUTCOME
  }
  return materializeRedirect(
    router,
    lane,
    route,
    normalizeError(route, cause),
    options,
  )
}

function hookContext(
  router: AnyRouter,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  match: WorkMatch,
  controller: AbortController,
  preload: boolean,
) {
  return {
    params: match.params,
    location,
    navigate: (opts: any) =>
      router.navigate({ ...opts, _fromLocation: location }),
    buildLocation: router.buildLocation,
    cause: preload ? ('preload' as const) : match.cause,
    abortController: controller,
    preload,
    matches,
    routeId: match.routeId,
  }
}

function releaseOwnedFlight(
  router: AnyRouter,
  match: WorkMatch,
  flight?: LoaderFlight,
  next?: Array<AnyRouteMatch>,
): AbortController | undefined {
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
  return flight[1 /* controller */]
}

function releaseFlight(router: AnyRouter, match: WorkMatch): void {
  const flight = match._flight
  match._flight = undefined
  releaseOwnedFlight(router, match, flight)?.abort()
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
  previousCache?: Map<string, AnyRouteMatch>,
): void {
  const abort: Array<AbortController> = []
  const detach = (match: WorkMatch) => {
    const flight = match._flight
    if (flight && retained?.get(match.id) !== match && !next?.includes(match)) {
      match._flight = undefined
      const controller = releaseOwnedFlight(router, match, flight, next)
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
    navigate: (opts: any) =>
      router.navigate({
        ...opts,
        _fromLocation: location,
      }),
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

async function loadResource(
  router: AnyRouter,
  lane: ContextualizedLane,
  match: WorkMatch,
  route: AnyRoute,
  loader: RouteLoaderFn<any>,
  parentMatchPromise: Promise<WorkMatch> | undefined,
  options: ExecuteLaneOptions,
): Promise<LoaderOutcome> {
  const owner = options[0 /* controller */]
  const signal = owner.signal
  if (signal.aborted) {
    return CANCELED_OUTCOME
  }
  let flight = match._flight
  setFetching(router, match, 'loader', owner)
  try {
    if (!flight) {
      const controller = new AbortController()
      flight = [
        Promise.resolve()
          .then(() => {
            if (!flight![2] && controller.signal.aborted) {
              return
            }
            return loader(
              getLoaderContext(
                router,
                lane,
                match,
                route,
                controller,
                parentMatchPromise,
                !!options[3 /* preload */],
              ),
            )
          })
          .then(
            (value) => normalize(value, false, route.id),
            (cause) => normalize(cause, true, route.id),
          )
          .then((result): RawLoaderOutcome => {
            // The registry controls discovery; leases keep current consumers
            // sharing the same terminal outcome.
            if (
              result[0 /* kind */] !== SUCCESS &&
              router._flights?.get(match.id) === flight
            ) {
              router._flights!.delete(match.id)
              if (!flight![2 /* leases */]) {
                controller.abort()
              }
            }
            return result[0 /* kind */] === ERROR && flight![2 /* leases */]
              ? normalizeError(route, result[1 /* error */])
              : result
          }),
        controller,
        1,
      ]
      ;(router._flights ??= new Map()).set(match.id, flight)
    }
    match._flight = flight
    match.abortController = flight[1 /* controller */]
    return materializeRedirect(
      router,
      lane,
      route,
      await waitFor(flight[0 /* outcome */], signal),
      options,
    )
  } catch (cause) {
    if (cause !== signal || !signal.aborted) {
      throw cause
    }
    releaseFlight(router, match)
    return CANCELED_OUTCOME
  } finally {
    setFetching(router, match, false, owner)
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
  if (!hasOutlet(match)) {
    match.error = undefined
  }
  if (result[0 /* kind */] === SUCCESS) {
    match.loaderData = result[1 /* data */]
    match.invalid = false
    match.updatedAt = Date.now()
    match.preload = preload
  } else {
    match.invalid = true
  }
}

// A child can replace its parent with a targeted 404 after the parent's
// loader succeeded. Presence includes an accepted undefined result.
export function hasNotFoundData(match: AnyRouteMatch) {
  return match.status === 'notFound' && !match.invalid && 'loaderData' in match
}

function cacheCopy(match: WorkMatch) {
  const cached = { ...match, context: {} }
  if (isTerminalMatch(match)) {
    cached.status = 'success'
    clearFailure(cached)
  }
  return cached
}

export function clearFailure(match: AnyRouteMatch) {
  match._notFound = match._error = match._default = match.error = undefined
}

export function cacheLoaderMatch(
  router: CoordinatorRouter,
  match: SettledMatch,
  planned: AnyRouteMatch | undefined,
  preload = match.preload,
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
  const cached = cacheCopy(match)
  cached.preload = preload
  if (cached._flight) {
    cached._flight[2 /* leases */]++
  }
  router._cache.set(match.id, cached)
  if (current) {
    releaseFlight(router, current)
  }
}

function getParentSnapshot(
  match: WorkMatch,
  outcome?: LoaderOutcome,
): WorkMatch {
  if (outcome?.[0] === ERROR || outcome?.[0] === NOT_FOUND) {
    return {
      ...match,
      status: outcome[0 /* kind */] === ERROR ? 'error' : 'notFound',
      error: outcome[1 /* error */],
      _flight: undefined,
    }
  }
  if (match.status === 'pending' && (!outcome || outcome[0] === SUCCESS)) {
    return { ...match, status: 'success' }
  }
  return match
}

function isPresentedPending(match: AnyRouteMatch, visible?: AnyRouteMatch) {
  return visible?.id === match.id && visible.status === 'pending'
}

function createLoaderTask(
  router: AnyRouter,
  lane: ContextualizedLane,
  index: number,
  tasks: Array<LoaderTask>,
  parentTask: LoaderTask | undefined,
  options: ExecuteLaneOptions,
  retainedEnd: number,
  visible: AnyRouteMatch | undefined,
): LoaderTask | undefined {
  const match = lane[1 /* matches */][index]!
  const route = getRoute(router, match)
  const preload = !!options[3 /* preload */]
  const routeOptions = route.options
  const routeLoader = routeOptions.loader
  const successful = match.status === 'success'
  const plannedCacheMatch = routeLoader && router._cache.get(match.id)
  const signal = options[0].signal
  const parent = parentTask?.[3] ?? lane[1][index - 1]
  let semanticParent: Promise<WorkMatch> | undefined
  // Even a warm parent delivers asynchronously so observers cannot
  // supersede this lane before the child loader starts.
  const readParent = () =>
    parent &&
    (semanticParent ??= Promise.resolve(parentTask?.[1]).then((result) =>
      parentTask ? getParentSnapshot(parent, result) : parent,
    ))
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
            options[0 /* controller */],
            readParent(),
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
        // A speculative child can reuse its visible parent's data without
        // joining that parent's active background invalidation.
        const visible = preload && match.invalid && options[2][index]
        reload = !!(
          (match.invalid &&
            !(
              visible &&
              visible.id === match.id &&
              visible.abortController === router._tx?.[0] &&
              visible.isFetching === 'loader'
            )) ||
          configured ||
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
    releaseFlight(router, match)
    reloadFailure = normalizeLaneError(router, lane, route, cause, options)
  }
  const isLoaderFn = typeof routeLoader === 'function'
  const loader = isLoaderFn ? routeLoader : routeLoader?.handler
  const preloadable = !preload || routeOptions.preload !== false
  // Normal navigation can adopt a running generation without starting a reload.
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
  const background = !!(
    loaded &&
    routeLoader &&
    'loaderData' in match &&
    successful &&
    !preload &&
    !options[4 /* sync */] &&
    ((isLoaderFn ? undefined : routeLoader.staleReloadMode) ??
      router.options.defaultStaleReloadMode) !== 'blocking'
  )
  const blocking = loaded && !background && (!successful || !!routeLoader)
  const onReady = index >= retainedEnd ? options[7 /* onReady */] : undefined
  if (loaded && !routeLoader) {
    match.invalid = false
    match.updatedAt = Date.now()
  }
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
  function ready() {
    if (waitingForBoth) {
      waitingForBoth = false
    } else if (!signal.aborted) {
      match.status = 'success'
      onReady?.()
    }
  }
  const target = background
    ? { ...match, status: 'pending' as const, preload: false, _flight: donor }
    : match
  function accept(result: LoaderOutcome) {
    settleInto(target, result, preload)
    if (!background && result[0] === SUCCESS && !signal.aborted) {
      if (routeLoader) {
        cacheLoaderMatch(router, target, plannedCacheMatch)
      }
      if (waitingForBoth) {
        waitingForBoth = false
        match.status = 'pending'
      } else if (routeLoader) {
        onReady?.()
      }
    }
    return result
  }
  // Component preparation may join a blocking flight or supersede the
  // navigation before its private refresh starts.
  const startLoader = () =>
    loadResource(
      router,
      lane,
      target,
      route,
      loader,
      readParent(),
      options,
    ).then(accept)
  const outcome = reloadFailure
    ? Promise.resolve(reloadFailure)
    : blocking && loader
      ? startLoader()
      : undefined
  let chunks: Chunks | Promise<Chunks> | undefined
  const lazy = route.lazyFn && !signal.aborted && loadOptions(route, lane)
  if (
    lazy ||
    (route.options.component as PreloadableObj | undefined)?.preload ||
    (route.options.pendingComponent as PreloadableObj | undefined)?.preload
  ) {
    const pageReady = blocking && index >= retainedEnd ? ready : undefined
    waitingForBoth = !!pageReady
    const open = (optionsFailure?: ChunkFailure): Chunks => {
      let spinner: ChunkFailure | undefined
      const start = (pending: boolean) => {
        const reject = (cause: unknown) => {
          const failure = failed(cause)
          if (pending) {
            spinner = failure
          } else if (!spinner && index < (lane[4] ?? Infinity)) {
            failure()
          }
          return failure
        }
        try {
          const work =
            !signal.aborted &&
            preloadComponent(
              route.options[pending ? 'pendingComponent' : 'component'],
            )
          if (work) {
            return waitFor(work, signal).then(
              pending ? (lazy ? onReady : undefined) : pageReady,
              (cause) => {
                throw reject(cause)
              },
            )
          }
        } catch (cause) {
          return Promise.reject<void>(reject(cause))
        }
        return
      }
      const layout = start(false)
      if (!layout) {
        pageReady?.()
      }
      const pending = !optionsFailure && start(true)
      const normal = pending
        ? layout
          ? Promise.all([layout, pending])
          : pending
        : undefined
      void (normal ?? layout)?.catch((report) => {
        if (report === spinner && lane[4] === undefined) {
          // A live loader, including a refresh that can still redirect, may
          // depend on this notification. Failed work has left the registry.
          const active = (m: WorkMatch) =>
            m.isFetching === 'loader' &&
            m._flight &&
            m._flight === router._flights?.get(m.id)
          if (
            lane[1].some(active) ||
            lane[2]?.some((task) => active(task[3]))
          ) {
            spinner?.()
          }
        }
      })
      if (lazy && !pending && !optionsFailure && !signal.aborted) {
        onReady?.()
      }
      return [layout, normal, optionsFailure]
    }
    // Share one report between foreground and background on rejection only.
    function failed(cause: unknown) {
      let result: IndexedOutcome | undefined
      return () =>
        (result ??= [
          index,
          normalizeLaneError(router, lane, route, cause, options),
        ])
    }
    if (lazy) {
      chunks = waitFor(lazy, signal).then(
        () => open(),
        (cause) => open(failed(cause)),
      )
    } else {
      const prepared = open()
      if (prepared[0] || prepared[1]) {
        chunks = prepared
      }
    }
  }
  if (background) {
    const refresh: BackgroundLoaderTask = [index, startLoader(), chunks, target]
    ;(lane[2] ??= []).push(refresh)
    if (chunks) {
      tasks.push([index, undefined, chunks])
    }
    return refresh
  }
  if (blocking && !outcome && !signal.aborted) {
    accept([SUCCESS, undefined])
  }
  // A warm match can take over an existing spinner, but must not offer
  // pending UI for a descendant that hasn't been planned yet.
  if (
    blocking &&
    (match.status === 'pending' || isPresentedPending(match, visible))
  ) {
    onReady?.()
  }
  if (outcome || chunks) {
    const task: LoaderTask = [index, outcome, chunks]
    tasks.push(task)
    // A preload opt-out can have a chunk without accepting a data result.
    return outcome || blocking ? task : undefined
  }
  return
}

export async function getBoundary(
  router: AnyRouter,
  lane: ChunkLane,
  matches: Array<WorkMatch>,
  indexed: IndexedOutcome | undefined,
  signal?: AbortSignal,
  fallback = 0,
  required = -1,
): Promise<Boundary> {
  const source = indexed?.[0] ?? matches.length - 1
  const outcome = indexed?.[1]
  const target = outcome?.[0] === NOT_FOUND && outcome[1].routeId
  const start =
    target && target !== matches[source]!.routeId
      ? Math.max(
          0,
          matches.findIndex((match) => match.routeId === target),
        )
      : source
  const missing = outcome?.[0] !== ERROR
  let deferred = false
  let defaultIndex = start
  let index = start
  for (; index >= 0; index--) {
    const route = getRoute(router, matches[index]!)
    if (route.lazyFn && route._lazy !== true) {
      // Any known handler through a failed ancestor proves we need it.
      // Only wait for the skipped descendants if that proof fails.
      if (required >= 0 && required < source && index > required) {
        deferred = true
        continue
      }
      if (signal?.aborted) {
        throw signal
      }
      try {
        const loading = loadOptions(route, lane)!
        await (signal ? waitFor(loading, signal) : loading)
      } catch {
        // A required layout observes the same attempt during preparation.
        if (signal?.aborted) {
          throw signal
        }
      }
    }
    const component =
      route.options[missing ? 'notFoundComponent' : 'errorComponent']
    if (component) {
      break
    }
    if (deferred && index === required) {
      return getBoundary(router, lane, matches, indexed, signal)
    }
    if (index === defaultIndex && component === false) {
      defaultIndex--
    }
  }
  const useDefault = index < 0 ? defaultIndex >= 0 : undefined
  if (index < 0) {
    index = !indexed ? fallback : useDefault ? defaultIndex : start
  }
  const outlet = !indexed || (index < source && (!index || index < start))
  const boundary: Boundary = [index, outlet ? index + 1 : index, useDefault]
  // A skipped lazy route proves only a lower bound on the required prefix.
  if (indexed && !deferred) {
    indexed[2] = boundary
  }
  return boundary
}

export async function selectFailure(
  router: AnyRouter,
  lane: ChunkLane,
  matches: Array<WorkMatch>,
  tasks: ReadonlyArray<
    readonly [number, Promise<LoaderOutcome> | undefined, ...Array<unknown>]
  >,
  failure: IndexedOutcome,
  signal: AbortSignal | undefined,
  start: number,
  guard?: IndexedOutcome,
) {
  const initial = failure
  // A failed guard is the last outcome, without a loader task. Include it
  // when a required import retargets past it, but never replay earlier work.
  const end = tasks.length + (guard ? 1 : 0)
  for (let i = start; i < end; i++) {
    const [index, task] = tasks[i] ?? guard!
    // Presence, not truthiness, proves that the layout has accepted data.
    if (!task || index === failure[0] || 'loaderData' in matches[index]!) {
      continue
    }
    const outcome = await task
    if (outcome[0] !== ERROR && outcome[0] !== NOT_FOUND) {
      continue
    }
    if (index) {
      const boundary =
        failure[2] ??
        (await getBoundary(router, lane, matches, failure, signal, 0, index))
      if (index >= boundary[1]) {
        break
      }
    }
    // Retargeting can expose the original failure again, even after a retry.
    failure =
      index === initial[0] ? initial : tasks[i] ? [index, outcome] : guard!
  }
  const boundary =
    failure[2] ?? (await getBoundary(router, lane, matches, failure, signal))
  const owner = matches[boundary[0]]!
  // Determine which layouts are required before deciding whether the
  // winning handler has data to render its own layout.
  if (owner.invalid && !('loaderData' in owner)) {
    boundary[1] = boundary[0]
  }
  return failure
}

export function installFailure(
  matches: Array<AnyRouteMatch>,
  [, outcome, boundary]: IndexedOutcome,
) {
  const [index, end, useDefault] = boundary!
  const outlet = index < end
  // Keep the parent's own loader result intact for parentMatchPromise.
  const match = { ...matches[index]! }
  const missing = outcome[0] === NOT_FOUND
  match._default = useDefault
  match._notFound = outlet && missing
  match._error = outlet && !missing
  match.status = outlet ? 'success' : missing ? 'notFound' : 'error'
  match.error = missing ? { ...outcome[1], routeId: match.routeId } : outcome[1]
  matches[index] = match
  return match
}

export function fallbackComponent(
  router: AnyRouter,
  match: AnyRouteMatch,
  failure?: IndexedOutcome,
) {
  const error = failure
    ? failure[1][0] === ERROR
    : match._error || match.status === 'error'
  const useDefault = failure ? failure[2]![2] : match._default
  if (useDefault === undefined) {
    const component = getRoute(router, match).options[
      error ? 'errorComponent' : 'notFoundComponent'
    ]
    if (component != null) {
      return component
    }
  }
  return (
    useDefault !== false &&
    (router.options as any)[
      error ? 'defaultErrorComponent' : 'defaultNotFoundComponent'
    ]
  )
}

export function prepareFallback(
  router: AnyRouter,
  match: AnyRouteMatch,
  signal?: AbortSignal,
  failure?: IndexedOutcome,
): Promise<void> | true {
  // A broken fallback belongs to the renderer. A synchronous completion
  // also counts as prepared if a later failure re-exposes this boundary.
  try {
    return (
      (!signal?.aborted &&
        preloadComponent(fallbackComponent(router, match, failure))?.catch(
          () => {},
        )) ||
      true
    )
  } catch {
    return true
  }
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
  tasks: Array<LoaderTask>,
  failure?: IndexedOutcome,
  redirectTasks?: Array<BackgroundLoaderTask>,
  gate?: Promise<number>,
): Promise<IndexedOutcome | undefined> {
  const control = (index: number, outcome: LoaderOutcome) => {
    if (outcome[0] >= REDIRECTED) {
      throw [index, outcome]
    }
  }
  async function failed(index: number, outcome: LoaderOutcome) {
    if (gate && index >= (await gate)) {
      return
    }
    control(index, outcome)
    if (!failure) {
      failure = [index, outcome]
      // A started descendant refresh may still redirect the foreground.
      if (redirectTasks) {
        await Promise.all(
          redirectTasks.map(
            ([child, work]) =>
              child > index && work.then((result) => control(child, result)),
          ),
        )
      }
    }
  }
  try {
    await Promise.all(
      tasks.map(([index, work]) =>
        work?.then((outcome) =>
          outcome[0] === SUCCESS ? undefined : failed(index, outcome),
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
      outcome = failed ? [ERROR, cause] : normalizeError(route, cause)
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
  onReady?: () => void,
  guard?: IndexedOutcome,
  planned?: WorkMatch,
): Promise<ReducedLane | ControlOutcome> {
  const matches = lane[1 /* matches */]
  let failure = await settlement
  if (tasks[0]?.[3 /* candidate */]) {
    for (const task of tasks) {
      const index = task[0]
      const candidate = task[3 /* candidate */]!
      const match = matches[index]!
      // A control result disposes the batch without waiting for siblings.
      // Otherwise an ignored redirect must keep the accepted generation.
      if (
        candidate.status === 'pending' &&
        (!failure || failure[1][0] < REDIRECTED)
      ) {
        releaseFlight(router, candidate)
        match.isFetching = false
        continue
      }
      releaseFlight(router, match)
      matches[index] =
        !failure && isTerminalMatch(match)
          ? {
              ...candidate,
              status: match.status,
              error: match.error,
              _error: match._error,
              _notFound: match._notFound,
              _default: match._default,
            }
          : candidate
    }
    if (!failure) {
      return lane as ReducedLane
    }
    planned = matches.find(hasOutlet)
  }
  let redirectLimitExceeded = false
  let owner = planned?.index
  let readinessEnd = planned ? planned.index + 1 : matches.length

  // A required import can retarget a miss past the old boundary. Continue
  // through the already-started tasks without replaying guards or loaders.
  let cursor = 0
  while (true) {
    const incoming = failure
    if (failure) {
      const outcome = failure[1]
      if (outcome[0] === CANCELED || outcome[0] === REDIRECTED) {
        if (
          outcome[0] === CANCELED ||
          outcome[1].options.reloadDocument ||
          outcome[2]
        ) {
          discardBackground(router, lane)
          return outcome
        }
        redirectLimitExceeded = true
        failure = [0, [ERROR, new Error('Too many redirects')]]
      }
      failure = await selectFailure(
        router,
        lane,
        matches,
        tasks,
        failure,
        controller.signal,
        redirectLimitExceeded ? tasks.length : cursor,
        guard,
      )
      const boundary = failure[2]!
      owner = boundary[0]
      readinessEnd = boundary[1]
      lane[4] = readinessEnd
      // Retargeting can select the same failed guard again. Its original
      // fallback attempt belongs to this decision, even on rejection.
      failure[3] ??= prepareFallback(
        router,
        matches[owner]!,
        controller.signal,
        failure,
      )
    }

    let required: IndexedOutcome | undefined
    for (; cursor < tasks.length; cursor++) {
      const [index, , chunks] = tasks[cursor]!
      if (index >= readinessEnd) {
        break
      }
      if (!chunks) {
        continue
      }
      const [layout, joined, optionsFailure] = isPromise(chunks)
        ? await chunks
        : chunks
      if (optionsFailure && index !== owner) {
        const next = optionsFailure()
        if (next !== incoming) {
          required = next
          break
        }
      }
      // A pending import can retarget through its own still-loading layout.
      // Consume the normal join once, then only the layout if still required.
      const normal = !failure && !planned && joined
      const ready = normal || layout
      if (ready) {
        try {
          await ready
        } catch (cause) {
          if (index < (lane[4] ?? Infinity)) {
            const next = (cause as ChunkFailure)()
            if (next !== incoming) {
              required = next
              if (!normal) {
                cursor++
              }
              break
            }
          }
        }
      }
    }
    if (!required) {
      break
    }
    failure = required
  }

  if (failure) {
    if (planned) {
      clearFailure(planned)
    }
    installFailure(matches, failure)
    if (failure[3] !== true) {
      await waitFor(failure[3], controller.signal)
    }
    if (redirectLimitExceeded) {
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
    }
  } else if (planned) {
    onReady?.()
    const ready = prepareFallback(router, planned, controller.signal)
    if (ready !== true) {
      await waitFor(ready, controller.signal)
    }
    planned.status = 'success'
  }

  return lane as ReducedLane
}

export async function projectLane(
  router: AnyRouter,
  lane: ReducedLane,
  signal: AbortSignal,
  start = 0,
  end = lane[1 /* matches */].length,
): Promise<ProjectedLane> {
  const matches = lane[1 /* matches */]
  for (let index = start; index < end; index++) {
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
    if (isTerminalMatch(match)) {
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
  const matched = [location, matches as Array<WorkMatch>] as MatchedLane
  const controller = options[0]
  const signal = controller.signal
  const preload = !!options[3]
  let reduced: ReducedLane | ControlOutcome
  try {
    const presented = router.stores.published.get()
    if (options[6] === matches.length) {
      return matched as ProjectedLane
    }
    const start = options[6 /* resolvedPrefix */] ?? 0
    let planned = matches.find(hasOutlet)
    if (planned) {
      // A shell can leave the entire fuzzy match to the client. Transported
      // failures, unlike a URL miss, already have a selected handler.
      const urlMiss = planned._notFound && !isNotFound(planned.error)
      if (
        urlMiss &&
        planned.index >= start &&
        router.options.notFoundMode !== 'root'
      ) {
        const boundary = await getBoundary(
          router,
          matched,
          matched[1],
          undefined,
          signal,
          planned.index,
        )
        planned._notFound = undefined
        planned = matches[boundary[0]]!
        planned._notFound = true
        planned._default = boundary[2]
      }
      matched[4] = urlMiss ? planned.index : planned.index + 1
    }
    let end = planned ? planned.index + 1 : matches.length
    let retainedEnd = planned?.index ?? end
    let failure: IndexedOutcome | undefined
    if (tx) {
      tx[7 /* planning */] = true
    }
    for (let index = 0; index < end; index++) {
      const match = matches[index]!
      if (index < retainedEnd) {
        const committed = options[2][index]
        const visible = presented[index]
        if (
          committed?.id !== match.id ||
          committed.status !== 'success' ||
          match.preload ||
          visible?.id !== match.id ||
          visible.status !== 'success'
        ) {
          retainedEnd = index
        } else if (hasOutlet(committed) || hasOutlet(visible)) {
          retainedEnd = index + 1
        }
      }
      if (index < start) {
        continue
      }
      const route = getRoute(router, match)
      const parent = matches[index - 1]?.context ?? router.options.context ?? {}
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
              context: parent,
            } satisfies RouteContextOptions<any, any, any, any, any>) || {}
        }
        match.context = { ...parent, ...match._ctx }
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
          options[7]?.()
        }
        let value = beforeLoad({
          ...common!,
          search: match.search,
          context: match.context,
          ...router.options.additionalContext,
        })
        if (isPromise(value)) {
          setFetching(router, match, 'beforeLoad', controller)
          value = waitFor(value, signal)
        }
        // Even synchronous guard results yield to queued replacements.
        const result = await value
        if (signal.aborted) {
          return CANCELED_OUTCOME
        }
        if (isRedirect(result) || isNotFound(result)) {
          throw result
        }
        match.context = { ...match.context, ...result }
      } catch (cause) {
        releaseFlight(router, match)
        failure = [
          index,
          normalizeLaneError(router, matched, route, cause, options),
        ]
        break
      } finally {
        match.status = previous
        if (match.isFetching) {
          setFetching(router, match, false, controller)
        }
      }
    }
    if (failure) {
      options[4 /* sync */] = true
      end = failure[0 /* index */]
      if (failure[1 /* outcome */][0 /* kind */] === NOT_FOUND) {
        const boundary = await getBoundary(
          router,
          matched,
          matches as Array<WorkMatch>,
          failure,
          signal,
        )
        if (end < boundary[0]) {
          const source = matches[end]!
          const { options } = getRoute(router, source)
          // A retried guard may target a descendant without starting skipped work.
          if (
            source.cause === 'stay' &&
            !source.invalid &&
            !source.searchError &&
            (!options.context || source._ctx) &&
            !options.loader &&
            !(options.component as PreloadableObj | undefined)?.preload
          ) {
            source.status = 'success'
          }
        }
        end = Math.min(end, boundary[0] + 1)
      } else if (failure[1 /* outcome */][0 /* kind */] >= REDIRECTED) {
        end = 0
      }
    }
    // Claim predecessor flights before yielding on a synchronous branch.
    if (tx) {
      tx[7] = false
    }
    const lane = matched as ContextualizedLane
    const tasks: Array<LoaderTask> = []
    let parent: LoaderTask | undefined
    for (let i = start; i < end && !signal.aborted; i++) {
      parent = createLoaderTask(
        router,
        lane,
        i,
        tasks,
        parent,
        options,
        retainedEnd,
        presented[i],
      )
    }
    // A synchronous successor can still claim an unused reservation during
    // this turn. Serial failures never delay planning the required prefix.
    if (!preload && router._flights?.size) {
      await Promise.resolve()
      if (!signal.aborted) {
        const abort: Array<AbortController> = []
        for (const [id, flight] of router._flights) {
          if (!flight[2 /* leases */]) {
            router._flights.delete(id)
            abort.push(flight[1 /* controller */])
          }
        }
        for (const controller of abort) {
          controller.abort()
        }
      }
    }
    const reduction = reduceLane(
      router,
      lane,
      tasks,
      options[0 /* controller */],
      settleTasks(tasks, failure, matched[2 /* background */]),
      options[7 /* onReady */],
      failure,
      planned,
    )
    if (matched[2 /* background */]?.length) {
      matched[3 /* backgroundSettlement */] = settleTasks(
        matched[2 /* background */],
        undefined,
        undefined,
        reduction.then(
          (foreground) =>
            isControl(foreground) ? 0 : _getRenderedMatches(matches).length,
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
  // The redirect limit also aborts loaders, but still owns its root error.
  if (
    signal.aborted &&
    (tx ? router._tx !== tx : !router._preloads?.has(controller))
  ) {
    discardBackground(router, reduced)
    return CANCELED_OUTCOME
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
  for (let index = 0; index < matches.length; index++) {
    const match = matches[index]!
    const success = !isTerminalMatch(match)
    const presentedPending = isPresentedPending(match, presented[index])
    if (success && !presentedPending) {
      continue
    }
    const route = getRoute(router, match as WorkMatch)
    const delay =
      success || match.invalid
        ? 0
        : (route.options.pendingMs ?? router.options.defaultPendingMs)
    const component =
      route.options.pendingComponent ??
      (router.options as any).defaultPendingComponent
    if (!component || typeof delay !== 'number' || delay === Infinity) {
      if (session) {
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
    router._tx === tx ||
    !router._tx?.[3 /* matches */].some(
      (match) => match.id === session?.[1 /* boundaryId */],
    )
  ) {
    clearTimeout(session?.[3 /* revealTimer */])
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
  if (
    !session[4 /* ack */] ||
    remaining <= 0 ||
    !_getRenderedMatches(tx[3 /* matches */]).some(
      (match) => match.id === session[1 /* boundaryId */],
    )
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
      if (
        (match.status !== 'success' && !hasNotFoundData(match)) ||
        superseded.has(match.id)
      ) {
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
        entry = cacheCopy(match)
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
  // Retained cache objects keep their leases; only departing owners need handoff.
  transferMatchResources(router, previous, matches, cached, previousCached)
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
  foreground: ProjectedLane,
): Promise<void> {
  const base = foreground[1]
  const tasks = foreground[2]!
  const settlement = foreground[3]!
  const next = base.map((match) => ({ ...match }))
  acquireMatchResources(next)
  // The clones inherit the committed foreground's beforeLoad context.
  const lane = [tx[2 /* location */], next] as ContextualizedLane
  lane.imports = foreground.imports
  let reduced: ReducedLane | ControlOutcome
  try {
    reduced = await reduceLane(
      router,
      lane,
      tasks,
      tx[0 /* controller */],
      settlement,
    )
  } catch (cause) {
    transferMatchResources(router, next)
    if (cause === tx[0].signal && tx[0].signal.aborted) {
      return
    }
    throw cause
  }
  if (isControl(reduced)) {
    transferMatchResources(router, next)
    if (
      reduced[0 /* kind */] === REDIRECTED &&
      router._tx === tx &&
      router._committed === base
    ) {
      await followRedirect(router, tx, reduced)
    }
    return
  }
  if (!tx[0].signal.aborted) {
    await projectLane(router, reduced, tx[0 /* controller */].signal)
  }
  if (router._tx !== tx || router._committed !== base) {
    transferMatchResources(router, next)
    return
  }
  for (const match of next as Array<WorkMatch>) {
    const cached = router._cache.get(match.id) as WorkMatch | undefined
    if (cached?._flight && cached._flight === match._flight) {
      router._cache.delete(match.id)
      releaseFlight(router, cached)
    }
  }
  publishMatches(router, next)
  transferMatchResources(router, base, next)
}

async function runClientTransaction(
  router: CoordinatorRouter,
  tx: LoadTransaction,
  forceStaleReload: boolean,
  onReady?: () => void,
  sync?: boolean,
  resolvedPrefix?: number,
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
      resolvedPrefix,
      onReady,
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
  const changeInfo = getLocationChangeInfo(
    toLocation,
    router.stores.resolvedLocation.get(),
  )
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
    if (router._tx !== tx) {
      discardBackground(router, result)
      return
    }
    if (background?.length) {
      // Publish background matches only after the foreground acknowledgement.
      // Otherwise fast work can replace the acknowledged generation
      // before the framework commits it and strand the navigation.
      runBackground(router, tx, result).catch(console.error)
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
  const pendingLocation = router._pendingLocation as
    | (ParsedLocation & { _redirects?: number })
    | undefined
  const redirects =
    pendingLocation?.href === location.href
      ? (pendingLocation._redirects ?? 0)
      : 0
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
    runClientTransaction(
      router,
      tx,
      sameHref,
      () => offerPending(router, tx),
      opts?.sync,
      resolvedPrefix,
    )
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
    false,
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
    router.stores.status.set('pending')
    router.stores.location.set(location)
  })
  // An unresolved cold root has no UI to retain. Provisional not-found waits
  // for lazy routes to place the final boundary.
  if (
    resolvedPrefix ||
    (!router._committed.length &&
      matches[0]?.status !== 'success' &&
      !matches.some(hasOutlet))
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
        acquireMatchResources(matches)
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
    const removed = committed.splice(index)
    for (const match of removed) {
      if (
        getRoute(router, match).options.loader &&
        (match.status === 'success' ||
          (!match.invalid && 'loaderData' in match))
      ) {
        cacheLoaderMatch(
          router,
          // The server already settled this loader. Only the cache copy
          // becomes a preload; the original remains a hydration snapshot.
          match as SettledMatch,
          router._cache.get(match.id),
          true,
        )
      }
    }
    transferMatchResources(router, removed)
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
      (dehydrated.s === 'success' &&
        !dehydrated.g &&
        !dehydrated.v &&
        route.options.loader)
    ) {
      candidate.loaderData = dehydrated.l
    }
    candidate.status = dehydrated.s
    candidate.ssr = dehydrated.ssr
    candidate.updatedAt = dehydrated.u
    candidate.error = dehydrated.e
    candidate._notFound =
      dehydrated.g ||
      (candidate._notFound &&
        candidate.status === 'success' &&
        !dehydrated.x &&
        index + 1 === shared)
    candidate._error = dehydrated.x
    candidate._default = dehydrated.d
    candidate.invalid = !!dehydrated.v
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

  // Hooks observe structural membership. Only prepare chunks in the accepted prefix.
  const chunks = committed.map((match) => {
    const route = getRoute(router, match)
    const prepare = () =>
      preloadPair(
        match.status === 'success' && route.options.component,
        isTerminalMatch(match) && fallbackComponent(router, match),
      )
    try {
      const lazy = loadOptions(route)
      const work = lazy
        ? lazy.then(prepare, (cause) => {
            if (
              isTerminalMatch(match) &&
              (match._default !== undefined ||
                route.options[
                  isNotFoundMatch(match)
                    ? 'notFoundComponent'
                    : 'errorComponent'
                ])
            ) {
              return prepare()
            }
            throw cause
          })
        : prepare()
      return work?.catch(() => false as const)
    } catch {
      return false
    }
  })
  let chunkFailure = 0
  try {
    while (chunkFailure < chunks.length) {
      const work = chunks[chunkFailure]
      if (
        work === false ||
        (work && (await waitFor(work, controller.signal)) === false)
      ) {
        break
      }
      chunkFailure++
    }
    if (
      pendingBoundary !== undefined &&
      isCurrent() &&
      pendingBoundary < verifiedAssetEnd &&
      pendingBoundary <= chunkFailure
    ) {
      const route = getRoute(router, candidates[pendingBoundary]!)
      try {
        if (
          dehydratedMatches[pendingBoundary]!.p &&
          !route.options.pendingComponent
        ) {
          await waitFor(loadOptions(route), controller.signal)
        }
        const pending = preparePending(router, route)
        if (pending) {
          await waitFor(pending, controller.signal)
        }
      } catch {
        if (!isCurrent()) {
          return
        }
      }
    }
  } catch {
    return
  }
  if (!isCurrent()) {
    return
  }
  if (chunkFailure < committed.length) {
    retryFrom(chunkFailure)
  }

  // The first pending match is already visible, so prepare its route context
  // without granting its beforeLoad or loader any hydration authority.
  const contextEnd = Math.max(
    pendingBoundary === committed.length
      ? committed.length + 1
      : committed.length,
    // `chunks.length` keeps the pre-retry committed length, so a smaller
    // `chunkFailure` is the exclusive bound of the verified context prefix.
    chunkFailure < chunks.length ? chunkFailure : verifiedAssetEnd,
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
        if (
          match.status !== 'error' &&
          match.status !== 'notFound' &&
          !hasOutlet(match)
        ) {
          // Never present transported success without reconstructed context.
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

  await projectLane(
    router,
    [location, candidates] as any,
    controller.signal,
    0,
    verifiedAssetEnd,
  )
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
      const pending = candidates[prefix]
      const samePending = pending && pending.id === matches?.[prefix]?.id
      if (
        !matches ||
        !claim() ||
        (pending && hasOutlet(pending) && !samePending) ||
        committedMatches.some((match, index) => match.id !== matches[index]?.id)
      ) {
        controller.abort()
        return
      }
      const clones = committedMatches.map((match) => ({ ...match }))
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
      if (samePending) {
        if (
          prefix < verifiedAssetEnd &&
          pending.ssr === false &&
          hasOutlet(pending)
        ) {
          clones.push({ ...pending })
        } else if (pending._ctx) {
          matches[prefix]!._ctx = pending._ctx
        }
      }
      transferMatchResources(
        router,
        matches.splice(0, clones.length, ...clones),
      )
      for (let index = clones.length; index < matches.length; index++) {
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
}
