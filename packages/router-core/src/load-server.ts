// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isNotFound } from './not-found'
import { isRedirect, redirect } from './redirect'
import { rootRouteId } from './root'
import {
  getBoundary,
  installFailure,
  isTerminalMatch,
  loadOptions,
  preloadComponent,
  prepareFallback,
  preparePending,
  selectFailure,
} from './load-client'
import { waitForReason } from './await-signal'
import { getLocationChangeInfo, lifecycleEnd } from './router'
import { isPromise } from './utils'
import type { Boundary, ChunkLane } from './load-client'
import type { ParsedLocation } from './location'
import type { AnyRouteMatch } from './Matches'
import type { NotFoundError } from './not-found'
import type {
  AnyRoute,
  BeforeLoadContextOptions,
  LoaderFnContext,
  PreloadableObj,
  RouteContextOptions,
  SsrContextOptions,
} from './route'
import type { AnyRedirect } from './redirect'
import type { AnyRouter, SSROption } from './router'

declare const serverLanePhase: unique symbol

type ServerLane<TPhase extends 'matched' | 'contextualized'> = ChunkLane & {
  readonly [serverLanePhase]: TPhase
  location: ParsedLocation
  matches: Array<AnyRouteMatch>
}

type MatchedLane = ServerLane<'matched'>

type IndexedOutcome = [
  index: number,
  outcome: LoaderOutcome,
  boundary?: Boundary,
  ready?: Promise<void> | true,
]

type ContextualizedLane = ServerLane<'contextualized'> & {
  end: number
  failure?: IndexedOutcome
}

const SUCCESS = 0
const ERROR = 1
const NOT_FOUND = 2
const REDIRECTED = 3
const SKIPPED = 4

export const MATCH_SETTLED_ABORT_REASON = Object.freeze({
  name: 'AbortError',
  message: 'TanStack Router aborted this server match because it settled.',
})

const REDIRECT_ABORT_REASON = Object.freeze({
  name: 'AbortError',
  message: 'TanStack Router aborted this server match because of a redirect.',
})

type LoaderOutcome =
  | [typeof SUCCESS, data: unknown]
  | [typeof ERROR, error: unknown]
  | [typeof NOT_FOUND, error: NotFoundError]
  | [typeof REDIRECTED, redirect: AnyRedirect]
  | [typeof SKIPPED]

type LoaderTask = [
  index: number,
  outcome: Promise<LoaderOutcome>,
  match: AnyRouteMatch,
]

export type ServerLoadResult =
  | {
      type: 'render'
      status: 200 | 404 | 500
      matches: Array<AnyRouteMatch>
    }
  | { type: 'redirect'; redirect: AnyRedirect }

function getRoute(router: AnyRouter, match: AnyRouteMatch): AnyRoute {
  return router.routesById[match.routeId]
}

function normalize(value: unknown, rejected: boolean): LoaderOutcome {
  if (isRedirect(value)) {
    return [REDIRECTED, value]
  }
  if (isNotFound(value)) {
    return [NOT_FOUND, value]
  }
  if (rejected && isPromise(value)) {
    value = new Error('A Promise was thrown', { cause: value })
  }
  return rejected ? [ERROR, value] : [SUCCESS, value]
}

function normalizeError(
  router: AnyRouter,
  lane: { location: ParsedLocation },
  route: AnyRoute,
  cause: unknown,
  signal?: AbortSignal,
  notify = true,
): LoaderOutcome {
  signal?.throwIfAborted()
  let outcome = normalize(cause, true)
  if (outcome[0] !== ERROR) {
    return materializeRedirect(router, lane, route, outcome, signal, notify)
  }
  try {
    route.options.onError?.(outcome[1])
  } catch (onErrorCause) {
    outcome = normalize(onErrorCause, true)
  }
  signal?.throwIfAborted()
  return materializeRedirect(router, lane, route, outcome, signal, notify)
}

function materializeRedirect(
  router: AnyRouter,
  lane: { location: ParsedLocation },
  route: AnyRoute,
  outcome: LoaderOutcome,
  signal?: AbortSignal,
  notify = true,
): LoaderOutcome {
  if (outcome[0] !== REDIRECTED) {
    return outcome
  }
  signal?.throwIfAborted()
  try {
    // Resolution mutates the headers and options. A shared redirect must
    // never retain this request's location, even when it came from a loader.
    const source = outcome[1]
    const response = source.clone() as AnyRedirect
    response.options = { ...source.options, _fromLocation: lane.location }
    router.resolveRedirect(response)
    signal?.throwIfAborted()
    return [REDIRECTED, response]
  } catch (cause) {
    signal?.throwIfAborted()
    return notify
      ? normalizeError(router, lane, route, cause, signal, false)
      : [ERROR, cause]
  }
}

function maybe<TValue>(
  value: TValue,
  cause: unknown,
): { status: 'success'; value: TValue } | { status: 'error'; error: unknown } {
  if (cause !== undefined) {
    return { status: 'error', error: cause }
  }
  return { status: 'success', value }
}

function navigateFrom(router: AnyRouter, location: ParsedLocation) {
  return (options: any) =>
    router.navigate({
      ...options,
      _fromLocation: location,
    })
}

function waitFor<T>(value: Promise<T>, signal?: AbortSignal): Promise<T> {
  return signal ? waitForReason(value, signal) : value
}

function getSsrMatch(match: AnyRouteMatch) {
  return {
    index: match.index,
    pathname: match.pathname,
    fullPath: match.fullPath,
    staticData: match.staticData,
    id: match.id,
    routeId: match.routeId,
    search: maybe(match.search, match.searchError),
    params: maybe(match.params, match.paramsError),
    ssr: match.ssr,
  }
}

function inheritSsr(value: SSROption, parentSsr: SSROption | undefined) {
  return value === true && parentSsr === 'data-only' ? 'data-only' : value
}

function resolveSsr(
  router: AnyRouter,
  lane: MatchedLane,
  index: number,
  route: AnyRoute,
): SSROption | Promise<SSROption> {
  const parentSsr = lane.matches[index - 1]?.ssr

  if (router.isShell()) {
    return route.id === rootRouteId
  }
  if (parentSsr === false) {
    return false
  }

  // Reading or calling the override can fail. The error boundary needs the
  // inherited policy in either case.
  const match = lane.matches[index]!
  const inheritedDefault = inheritSsr(
    router.options.defaultSsr ?? true,
    parentSsr,
  )
  match.ssr = inheritedDefault
  const option = route.options.ssr
  if (option === undefined) {
    return inheritedDefault
  }
  if (typeof option !== 'function') {
    return inheritSsr(option, parentSsr)
  }

  const context: SsrContextOptions<any, any, any> = {
    search: maybe(match.search, match.searchError),
    params: maybe(match.params, match.paramsError),
    location: lane.location,
    matches: lane.matches.map(getSsrMatch),
  }
  try {
    return Promise.resolve(option(context)).then((value) =>
      value == null ? inheritedDefault : inheritSsr(value, parentSsr),
    )
  } catch (cause) {
    // Functional failures keep their asynchronous cancellation checkpoint.
    return Promise.reject(cause)
  }
}

function stampNotFound(
  match: AnyRouteMatch,
  outcome: LoaderOutcome,
): LoaderOutcome {
  if (outcome[0] === NOT_FOUND && !outcome[1].routeId) {
    return [NOT_FOUND, { ...outcome[1], routeId: match.routeId }]
  }
  return outcome
}

async function contextualize(
  router: AnyRouter,
  lane: MatchedLane,
  signal?: AbortSignal,
): Promise<ContextualizedLane> {
  const globalBoundary = lane.matches.findIndex((match) => match._notFound)
  let end = globalBoundary < 0 ? lane.matches.length : globalBoundary + 1
  let failure: IndexedOutcome | undefined
  let parentContext: Record<string, unknown> = { ...router.options.context }

  for (let index = 0; index < end; index++) {
    const match = lane.matches[index]!
    const route = getRoute(router, match)
    try {
      const ssr = resolveSsr(router, lane, index, route)
      // Functional policies are assimilated into a native Promise above.
      match.ssr = ssr instanceof Promise ? await ssr : ssr
    } catch (cause) {
      signal?.throwIfAborted()
      failure = [
        index,
        stampNotFound(
          match,
          normalizeError(router, lane, route, cause, signal),
        ),
      ]
      end = index
    }
    signal?.throwIfAborted()
    if (failure?.[1][0] === REDIRECTED) {
      break
    }

    // Only a root without a context hook still owns the initial snapshot.
    let context = parentContext
    try {
      if (route.options.context) {
        const routeContextOptions: RouteContextOptions<
          any,
          any,
          any,
          any,
          any
        > = {
          deps: match.loaderDeps,
          params: match.params,
          context: parentContext,
          location: lane.location,
          navigate: navigateFrom(router, lane.location),
          buildLocation: router.buildLocation,
          cause: match.cause,
          abortController: match.abortController,
          preload: false,
          matches: lane.matches,
          routeId: route.id,
        }
        const routeContext = route.options.context(routeContextOptions)
        context = { ...parentContext, ...routeContext }
      } else if (index > 0) {
        context = { ...parentContext }
      }
      match.context = context
    } catch (cause) {
      signal?.throwIfAborted()
      if (!failure) {
        failure = [
          index,
          stampNotFound(
            match,
            normalizeError(router, lane, route, cause, signal),
          ),
        ]
      }
      end = index
      break
    }
    signal?.throwIfAborted()
    if (failure) {
      break
    }
    const validationError = match.paramsError ?? match.searchError
    if (validationError !== undefined) {
      failure = [
        index,
        stampNotFound(
          match,
          normalizeError(router, lane, route, validationError, signal),
        ),
      ]
      end = index
      break
    }
    signal?.throwIfAborted()

    if (match.ssr === false || !route.options.beforeLoad) {
      parentContext = context
      continue
    }

    const abortController = match.abortController
    const options: BeforeLoadContextOptions<
      any,
      any,
      any,
      any,
      any,
      any,
      any,
      any,
      any
    > = {
      search: match.search,
      abortController,
      params: match.params,
      preload: false,
      context,
      location: lane.location,
      navigate: navigateFrom(router, lane.location),
      buildLocation: router.buildLocation,
      cause: match.cause,
      matches: lane.matches,
      routeId: route.id,
      ...router.options.additionalContext,
    }

    try {
      const beforeLoadContext = await route.options.beforeLoad(options)
      signal?.throwIfAborted()
      const outcome = stampNotFound(
        match,
        materializeRedirect(
          router,
          lane,
          route,
          normalize(beforeLoadContext, false),
          signal,
        ),
      )
      if (outcome[0] !== SUCCESS) {
        failure = [index, outcome]
        end = index
        break
      }
      match.__beforeLoadContext = beforeLoadContext
      match.context = {
        ...context,
        ...beforeLoadContext,
      }
      parentContext = match.context
    } catch (cause) {
      signal?.throwIfAborted()
      failure = [
        index,
        stampNotFound(
          match,
          normalizeError(router, lane, route, cause, signal),
        ),
      ]
      end = index
      break
    }
  }

  return {
    location: lane.location,
    matches: lane.matches,
    imports: lane.imports,
    end,
    failure,
  } as ContextualizedLane
}

function getLoaderContext(
  router: AnyRouter,
  lane: ContextualizedLane,
  match: AnyRouteMatch,
  route: AnyRoute,
  parentMatchPromise: Promise<AnyRouteMatch> | undefined,
): LoaderFnContext {
  return {
    params: match.params,
    deps: match.loaderDeps,
    preload: false,
    parentMatchPromise,
    abortController: match.abortController,
    context: match.context,
    location: lane.location,
    navigate: navigateFrom(router, lane.location),
    cause: match.cause,
    route,
    ...router.options.additionalContext,
  }
}

function createLoaderTask(
  router: AnyRouter,
  lane: ContextualizedLane,
  index: number,
  tasks: Array<LoaderTask>,
  signal?: AbortSignal,
): LoaderTask {
  const match = lane.matches[index]!
  const route = getRoute(router, match)
  let outcome: Promise<LoaderOutcome>

  if (match.ssr === false) {
    if (match.preload) {
      match.status = 'pending'
    }
    outcome = Promise.resolve<LoaderOutcome>([SKIPPED])
  } else {
    const routeLoader = route.options.loader
    const loader =
      typeof routeLoader === 'function' ? routeLoader : routeLoader?.handler
    if (!loader) {
      outcome = Promise.resolve<LoaderOutcome>([SUCCESS, undefined])
    } else {
      // Only a running child needs a snapshot. Subscribe before queuing its
      // loader so a loaderless parent's promise is already settled at entry.
      const parent = tasks[index - 1]
      const parentMatchPromise = parent && createParentMatchPromise(parent)
      outcome = Promise.resolve()
        .then(() =>
          loader(
            getLoaderContext(router, lane, match, route, parentMatchPromise),
          ),
        )
        .then(
          (result) => normalize(result, false),
          (cause) => normalize(cause, true),
        )
        .then((result): LoaderOutcome => {
          if (
            signal?.aborted ||
            match.abortController.signal.reason === REDIRECT_ABORT_REASON
          ) {
            return [SKIPPED]
          }
          if (result[0] === ERROR) {
            result = normalizeError(router, lane, route, result[1], signal)
          } else {
            result = materializeRedirect(router, lane, route, result, signal)
          }
          return stampNotFound(match, result)
        })
    }
  }

  return [index, outcome, match]
}

function createParentMatchPromise([, outcome, match]: LoaderTask) {
  return outcome.then((result) => {
    const snapshot = { ...match }
    if (result[0] === SUCCESS) {
      snapshot.loaderData = result[1]
      snapshot.status = 'success'
      snapshot.error = undefined
      snapshot.invalid = false
      snapshot.isFetching = false
    } else if (result[0] === ERROR) {
      snapshot.status = 'error'
      snapshot.error = result[1]
    } else if (result[0] === NOT_FOUND) {
      snapshot.status = 'notFound'
      snapshot.error = result[1]
    }
    return snapshot
  })
}

function abortMatches(
  matches: Array<AnyRouteMatch>,
  start = 0,
  reason: unknown = MATCH_SETTLED_ABORT_REASON,
): void {
  for (let index = start; index < matches.length; index++) {
    matches[index]!.abortController.abort(reason)
  }
}

type ChunkFailure = {
  failure: IndexedOutcome
  layout?: () => ServerChunk
}
type ServerChunk = ChunkFailure | Promise<ChunkFailure | undefined> | undefined

function loadNormalChunks(
  router: AnyRouter,
  lane: ContextualizedLane,
  chunks: Array<ServerChunk | (() => ServerChunk)>,
  start: number,
  end: number,
  signal?: AbortSignal,
  selection?: Boundary,
) {
  for (let index = start; index < end; index++) {
    const match = lane.matches[index]!
    if (match.ssr !== true || match.status !== 'success') {
      continue
    }
    signal?.throwIfAborted()
    const route = getRoute(router, match)
    const layoutOnly = !!selection || !!match._notFound
    const options =
      index !== selection?.[0] && route.lazyFn && loadOptions(route, lane)
    if (
      !options &&
      !(route.options.component as PreloadableObj | undefined)?.preload &&
      (layoutOnly ||
        !(route.options.pendingComponent as PreloadableObj | undefined)
          ?.preload)
    ) {
      continue
    }
    const failed = (cause: unknown): ChunkFailure => ({
      failure: [
        index,
        stampNotFound(
          match,
          normalizeError(router, lane, route, cause, signal),
        ),
      ],
    })
    const prepare = (layoutOnly = true): ServerChunk => {
      signal?.throwIfAborted()
      try {
        const component = preloadComponent(route.options.component)
        if (
          layoutOnly ||
          !(route.options.pendingComponent as PreloadableObj | undefined)
            ?.preload
        ) {
          return component?.then(() => undefined, failed)
        }
        if (!component) {
          return preloadComponent(route.options.pendingComponent)?.then(
            () => undefined,
            failed,
          )
        }
        // Keep the same component available if the pending import fails
        // first and its onError targets a descendant.
        const pending = async () => {
          try {
            await preloadComponent(route.options.pendingComponent)
          } catch (cause) {
            throw () => ({
              ...failed(cause),
              layout: () => component.then(() => undefined, failed),
            })
          }
        }
        return Promise.all([
          component.catch((cause) => {
            throw () => failed(cause)
          }),
          pending(),
        ]).then(
          () => undefined,
          (report: () => ChunkFailure) => report(),
        )
      } catch (cause) {
        return failed(cause)
      }
    }
    // If onError targets a descendant, this route's component is
    // still required. Leave it unstarted until the new cutoff is known.
    const chunk = options
      ? options.then(
          () => prepare(layoutOnly),
          (cause) => ({ ...failed(cause), layout: prepare }),
        )
      : prepare(layoutOnly)
    if (chunk) {
      if (isPromise(chunk)) {
        // Route-order reduction can return before later chunks settle.
        void chunk.catch(() => {})
      }
      chunks[index] = chunk
    }
  }
}

export function isProjectionBoundary(match: AnyRouteMatch) {
  return match.ssr === false || isTerminalMatch(match)
}

async function executeServerLane(
  router: AnyRouter,
  matched: MatchedLane,
  opts?: ServerLoadOptions,
): Promise<ServerLoadResult> {
  const signal = opts?._signal
  const serverSsr = router.serverSsr

  const plannedGlobalBoundary = matched.matches.findIndex(
    (match) => match._notFound,
  )
  if (router.options.notFoundMode !== 'root' && plannedGlobalBoundary >= 0) {
    const boundary = await getBoundary(
      router,
      matched,
      matched.matches,
      undefined,
      signal,
      plannedGlobalBoundary,
    )
    matched.matches[plannedGlobalBoundary]!._notFound = undefined
    matched.matches[boundary[0]]!._notFound = true
    matched.matches[boundary[0]]!._default = boundary[2]
  }
  const lane = await contextualize(router, matched, signal)
  signal?.throwIfAborted()

  let loaderEnd = lane.end
  if (lane.failure?.[1][0] === REDIRECTED) {
    loaderEnd = 0
  } else if (lane.failure?.[1][0] === NOT_FOUND) {
    const boundary = await getBoundary(
      router,
      lane,
      lane.matches,
      lane.failure,
      signal,
    )
    loaderEnd = Math.min(loaderEnd, boundary[0] + 1)
  }

  const tasks: Array<LoaderTask> = []
  for (let index = 0; index < loaderEnd; index++) {
    const task = createLoaderTask(router, lane, index, tasks, signal)
    tasks.push(task)
  }

  let loaderFailure: IndexedOutcome | undefined
  let control = lane.failure?.[1][0] === REDIRECTED ? lane.failure : undefined
  try {
    await Promise.all(
      tasks.map(([index, task, match]) =>
        task.then((outcome) => {
          if (outcome[0] === SUCCESS) {
            match.loaderData = outcome[1]
            match.status = 'success'
            match.error = undefined
            match.invalid = false
            match.isFetching = false
            match.updatedAt = Date.now()
          } else if (outcome[0] === REDIRECTED) {
            control = [index, outcome]
            throw control
          } else {
            // A selective-SSR skip must stay pending for hydration. Every
            // settled server attempt is otherwise renderable unless
            // reduction selects it as the lane's terminal failure.
            if (match.ssr !== false) {
              match.status = 'success'
              match.error = undefined
              match.invalid = true
              match.isFetching = false
            }
            if (!loaderFailure && outcome[0] !== SKIPPED) {
              loaderFailure = [index, outcome]
            }
          }
        }),
      ),
    )
  } catch (cause) {
    if (!Array.isArray(cause)) {
      throw cause
    }
    control = cause as IndexedOutcome
  }
  signal?.throwIfAborted()

  if (control?.[1][0] === REDIRECTED) {
    abortMatches(lane.matches, 0, REDIRECT_ABORT_REASON)
    return { type: 'redirect', redirect: control[1][1] }
  }

  let failure = lane.failure ?? loaderFailure
  const plannedBoundary = lane.matches.findIndex((match) => match._notFound)
  let selected: Awaited<ReturnType<typeof selectFailure>> | undefined
  let selection: Boundary | undefined
  // Start each visible layout once, in parallel. A retargeted miss can
  // extend the required prefix, but cannot restart a guard or a loader.
  const chunks: Array<ServerChunk | (() => ServerChunk)> = []
  let started = 0
  let cursor = 0
  while (true) {
    if (failure) {
      if (failure[1][0] === REDIRECTED) {
        abortMatches(lane.matches, 0, REDIRECT_ABORT_REASON)
        return { type: 'redirect', redirect: failure[1][1] }
      }
      selected = await selectFailure(
        router,
        lane,
        lane.matches,
        tasks,
        failure,
        signal,
        cursor,
        lane.failure,
      )
      selection = selected[2]!
      const owner = lane.matches[selection[0]]!
      if (owner.ssr === true) {
        selected[3] ??= prepareFallback(router, owner, signal, selected)
      }
    }
    const end = selection
      ? selection[1]
      : plannedBoundary < 0
        ? lane.matches.length
        : plannedBoundary + 1
    if (end > started) {
      loadNormalChunks(router, lane, chunks, started, end, signal, selection)
      started = end
    }
    failure = undefined
    while (cursor < end && cursor < chunks.length) {
      const entry = chunks[cursor]
      const chunk = typeof entry === 'function' ? entry() : entry
      const result = isPromise(chunk) ? await chunk : chunk
      if (result?.layout) {
        chunks[cursor] = result.layout
      } else {
        cursor++
      }
      if (result) {
        failure = result.failure
        break
      }
    }
    signal?.throwIfAborted()
    if (!failure) {
      break
    }
  }

  let boundary = plannedBoundary
  if (selected) {
    if (plannedBoundary >= 0) {
      lane.matches[plannedBoundary]!._notFound = undefined
    }
    boundary = installFailure(lane.matches, selected).index
  }
  if (boundary >= 0) {
    abortMatches(lane.matches, boundary + 1)
    const match = lane.matches[boundary]!
    if (match.ssr === true) {
      const ready = selected
        ? selected[3]
        : prepareFallback(router, match, signal)
      if (ready !== true) {
        await ready
      }
      signal?.throwIfAborted()
    }
  }

  signal?.throwIfAborted()
  const pending = opts?._document?._resolveStreaming?.(lane.matches)
  if (pending) {
    await pending
    signal?.throwIfAborted()
    if (router.serverSsr !== serverSsr) {
      throw MATCH_SETTLED_ABORT_REASON
    }
  }

  for (const match of lane.matches) {
    const route = getRoute(router, match)
    const routeOptions = route.options
    if (
      match.ssr !== true &&
      (match.index === 0 || lane.matches[match.index - 1]!.ssr === true)
    ) {
      try {
        const chunk = preparePending(router, route)
        if (chunk) {
          await chunk
        }
      } catch {
        // Pending UI is optional and cannot replace a settled outcome.
      }
      signal?.throwIfAborted()
    }
    if (routeOptions.head || routeOptions.scripts || routeOptions.headers) {
      signal?.throwIfAborted()
      const context = {
        ssr: router.options.ssr,
        matches: lane.matches,
        match,
        params: match.params,
        loaderData: match.loaderData,
      }
      try {
        let head = routeOptions.head?.(context)
        // Observe already-started promises even if a hook aborted the request.
        let scripts = signal?.aborted
          ? undefined
          : routeOptions.scripts?.(context)
        let headers = signal?.aborted
          ? undefined
          : routeOptions.headers?.(context)
        if (isPromise(head) || isPromise(scripts) || isPromise(headers)) {
          ;[head, scripts, headers] = await Promise.all(
            headers !== undefined
              ? [head, scripts, headers]
              : scripts !== undefined
                ? [head, scripts]
                : [head],
          )
        }
        signal?.throwIfAborted()
        match.meta = head?.meta
        match.links = head?.links
        match.headScripts = head?.scripts
        match.styles = head?.styles
        match.scripts = scripts
        match.headers = headers
      } catch (cause) {
        signal?.throwIfAborted()
        console.error(cause)
      }
    }
    if (isProjectionBoundary(match)) {
      break
    }
  }
  signal?.throwIfAborted()
  return {
    type: 'render',
    status: boundary < 0 ? 200 : selected?.[1][0] === ERROR ? 500 : 404,
    matches: lane.matches,
  }
}

type ServerLoadOptions = NonNullable<Parameters<AnyRouter['load']>[0]>

export async function loadServerRoute(
  router: AnyRouter,
  opts?: ServerLoadOptions,
): Promise<void> {
  if (!opts?._skipLocationUpdate) {
    router.updateLatestLocation()
  }
  const next = router.latestLocation
  const signal = opts?._signal
  let matched: MatchedLane | undefined
  const abortLane = () => {
    if (matched) {
      abortMatches(
        matched.matches,
        0,
        signal?.reason ?? MATCH_SETTLED_ABORT_REASON,
      )
      matched = undefined
    }
  }
  let result: ServerLoadResult
  try {
    const canonical = router.buildLocation({
      to: next.pathname,
      search: true,
      params: true,
      hash: true,
      state: true,
      _includeValidateSearch: true,
    })
    if (next.publicHref !== canonical.publicHref) {
      const href = canonical.publicHref || '/'
      throw redirect({ href })
    }

    if (router.subscribers.size) {
      const changeInfo = getLocationChangeInfo(next)
      router.emit({ type: 'onBeforeNavigate', ...changeInfo })
      router.emit({ type: 'onBeforeLoad', ...changeInfo })
    }
    signal?.throwIfAborted()
    // Only a preload can seed a fresh request. A later route's loaderDeps
    // can clear the cache while matching, after an earlier hit.
    const hadPreloads = router._cache.size
    const matches = router.matchRoutes(next)
    if (opts?._document && router.serverSsr !== opts._document) {
      throw MATCH_SETTLED_ABORT_REASON
    }
    if (hadPreloads) {
      for (const match of matches) {
        if (match.preload) {
          match.context = {}
          match.abortController = new AbortController()
        }
      }
    }
    // Keep forwarding cancellation until the awaited lane is accepted.
    matched = { location: next, matches } as MatchedLane
    if (signal?.aborted) {
      abortLane()
      signal.throwIfAborted()
    }
    signal?.addEventListener('abort', abortLane, { once: true })
    // Middleware can dispose SSR without aborting the request. Only completed
    // serialization guarantees that deferred loader work settled.
    router.serverSsr?.onCleanup((settled) => {
      if (!settled) {
        abortLane()
      }
    })
    if (!matched) {
      throw MATCH_SETTLED_ABORT_REASON
    }

    result = await waitFor(executeServerLane(router, matched, opts), signal)
    signal?.throwIfAborted()
    if (result.type === 'redirect') {
      // Release the lane only after all redirect abort listeners have run.
      matched = undefined
    }
  } catch (cause) {
    signal?.throwIfAborted()
    if (!isRedirect(cause)) {
      throw cause
    }
    cause.options._fromLocation = next
    result = { type: 'redirect', redirect: router.resolveRedirect(cause) }
  } finally {
    signal?.removeEventListener('abort', abortLane)
  }

  router._serverResult = result
  router.batch(() => {
    router.stores.location.set(next)
    router.stores.status.set('idle')
    if (result.type === 'render') {
      router._committed = result.matches
      router.stores.setMatches(result.matches)
      router.stores.resolvedLocation.set(next)
    }
  })
  if (result.type === 'render') {
    const { matches } = result
    const end = lifecycleEnd(matches) || matches.length
    for (let index = 0; index < end; index++) {
      const match = matches[index]!
      getRoute(router, match).options.onEnter?.(match)
    }
  }
}
