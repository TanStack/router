// Keep this filename free of a secondary extension so declaration generation
// can rewrite relative imports for both ESM and CJS.
import { isNotFound } from './not-found'
import { isRedirect, redirect } from './redirect'
import { rootRouteId } from './root'
import {
  ERROR,
  REDIRECTED,
  baseContext,
  displayFailure,
  fallbackComponent,
  getBoundary,
  getRoute,
  hookContext,
  importViews,
  isTerminalMatch,
  loadOptions,
  normalizeError,
  placeMiss,
  preloadComponent,
  preparePending,
} from './load-client'
import { waitForReason } from './await-signal'
import { buildCanonicalLocation } from './mount'
import { getLocationChangeInfo, matchLocation } from './router'
import { isPromise } from './utils'
import type { IndexedOutcome } from './load-client'
import type { ParsedLocation } from './location'
import type { AnyRouteMatch } from './Matches'
import type { AnyRoute, LoaderFnContext } from './route'
import type { AnyRedirect } from './redirect'
import type { AnyRouter, SSROption } from './router'

export const MATCH_SETTLED_ABORT_REASON = Object.freeze({
  name: 'AbortError',
  message: 'TanStack Router aborted this server match because it settled.',
})

const REDIRECT_ABORT_REASON = Object.freeze({
  name: 'AbortError',
  message: 'TanStack Router aborted this server match because of a redirect.',
})

export type ServerLoadResult =
  | {
      type: 'render'
      status: 200 | 404 | 500
      matches: Array<AnyRouteMatch>
    }
  | { type: 'redirect'; response: Response }

/** @private The HTTP response of a redirect with a resolved `href`. */
export function createRedirectResponse({ options }: AnyRedirect): Response {
  const headers = new Headers(options.headers)
  headers.set(
    'Location',
    // A header cannot hold every character. The browser would encode them, too.
    options.href!.replace(/[\u0080-\uffff]+/g, encodeURIComponent),
  )
  return new Response(null, {
    status: options.statusCode || options.code || 307,
    headers,
  })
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

function abortMatches(
  matches: Array<AnyRouteMatch>,
  start = 0,
  reason: unknown = MATCH_SETTLED_ABORT_REASON,
): void {
  for (let index = start; index < matches.length; index++) {
    matches[index]!.abortController.abort(reason)
  }
}

export function isProjectionBoundary(match: AnyRouteMatch) {
  return match.ssr === false || isTerminalMatch(match)
}

async function executeServerLane(
  router: AnyRouter,
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
  opts?: ServerLoadOptions,
): Promise<ServerLoadResult> {
  const signal = opts?._signal
  const serverSsr = router.serverSsr
  // The first request of a process has to find a view in a `.lazy` file like
  // every later one, and like the browser.
  const findViews = async (index: number) => {
    await importViews(router, matches, index)
    signal?.throwIfAborted()
  }
  let shown = matches.find((match) => match._notFound)
  if (shown) {
    await findViews(shown.index)
    shown = placeMiss(router, matches, shown)
  }
  // The matches that render their page.
  let visible = shown ? shown.index + 1 : matches.length
  let failure: IndexedOutcome | undefined
  let redirect: Response | undefined
  let stop: (() => void) | undefined

  const fail = (index: number, route: AnyRoute, cause: unknown) => {
    // A redirect or a closed request ends the load: nobody reads later results.
    if (redirect || signal?.aborted) {
      return
    }
    let outcome = normalizeError(route, cause)
    // A redirect that cannot be resolved is an error of its route.
    for (let failed = false; outcome[0] === REDIRECTED; failed = true) {
      try {
        outcome[1].options._fromLocation = location
        redirect = createRedirectResponse(router.resolveRedirect(outcome[1]))
        stop?.()
        return
      } catch (error) {
        outcome = failed ? [ERROR, error] : normalizeError(route, error)
      }
    }
    // Nothing beneath the shallowest failed route is visible.
    if (!failure || index < failure[0]) {
      failure = [index, outcome]
    }
  }

  // Guards run in route order and stop at the first failure.
  let end = visible
  // Hooks may write to the context they receive, never to the router's.
  let parentContext: Record<string, unknown> = { ...router.options.context }
  for (let index = 0; index < end; index++) {
    const match = matches[index]!
    const route = getRoute(router, match)
    const options = route.options
    const parentSsr = matches[index - 1]?.ssr
    // Also what the view of a failed policy or `context` hook reads.
    match.context = parentContext
    try {
      if (router.isShell()) {
        match.ssr = route.id === rootRouteId
      } else if (parentSsr === false) {
        match.ssr = false
      } else {
        // A policy that fails leaves the inherited one to the error boundary.
        match.ssr = inheritSsr(router.options.defaultSsr ?? true, parentSsr)
        let ssr = options.ssr
        if (typeof ssr === 'function') {
          ssr = await ssr({
            search: maybe(match.search, match.searchError),
            params: maybe(match.params, match.paramsError),
            location,
            matches: matches.map(getSsrMatch),
          })
          signal?.throwIfAborted()
        }
        if (ssr != null) {
          match.ssr = inheritSsr(ssr, parentSsr)
        }
      }
      const hook =
        options.context || options.beforeLoad
          ? hookContext(
              router,
              location,
              matches,
              match,
              match.abortController,
              false,
            )
          : undefined
      // Only a root without a `context` hook can own the router's snapshot.
      if (index || options.context) {
        match.context = {
          ...parentContext,
          ...options.context?.({
            ...hook!,
            deps: match.loaderDeps,
            context: parentContext,
          }),
        }
      }
      const invalid = match.paramsError ?? match.searchError
      if (invalid !== undefined) {
        throw invalid
      }
      if (match.ssr !== false && options.beforeLoad) {
        let result = options.beforeLoad({
          ...hook!,
          search: match.search,
          context: match.context,
          ...router.options.additionalContext,
        })
        if (isPromise(result)) {
          result = await result
          signal?.throwIfAborted()
        }
        if (isRedirect(result) || isNotFound(result)) {
          throw result
        }
        match.__beforeLoadContext = result
        match.context = { ...match.context, ...result }
      }
      parentContext = match.context
    } catch (cause) {
      // A closed request is not a failure of its route.
      signal?.throwIfAborted()
      fail(index, route, cause)
      end = index
    }
  }

  if (!redirect) {
    if (failure) {
      await findViews(end)
      // Nothing below the match that displays a guard failure is loaded.
      end = Math.min(end, getBoundary(router, matches, failure)[0] + 1)
    }
    // Loaders and route files of the routes above a failed guard settle
    // together.
    const work: Array<Promise<unknown>> = []
    let parentLoad: Promise<unknown> | undefined
    for (let index = 0; index < end && matches[index]!.ssr !== false; index++) {
      const match = matches[index]!
      const route = getRoute(router, match)
      const routeLoader = route.options.loader
      const loader =
        typeof routeLoader === 'function' ? routeLoader : routeLoader?.handler
      const parent = matches[index - 1]
      const parentLoaded = parentLoad
      parentLoad = undefined
      if (loader) {
        const context: LoaderFnContext = {
          ...baseContext(router, location, match, match.abortController, false),
          deps: match.loaderDeps,
          // Resolves once the parent has its data.
          parentMatchPromise: (parent &&
            (parentLoaded
              ? parentLoaded.then(() => parent)
              : Promise.resolve(parent))) as any,
          context: match.context,
          route,
          ...router.options.additionalContext,
        }
        // A loader that throws at once must not reject a promise that has no
        // handler yet: Node would first record it as unhandled.
        parentLoad = Promise.resolve()
          .then(() => loader(context))
          .then(
            (data) => {
              if (isRedirect(data) || isNotFound(data)) {
                fail(index, route, data)
              } else {
                match.loaderData = data
                match.status = 'success'
                match.updatedAt = Date.now()
              }
            },
            (cause) => fail(index, route, cause),
          )
        work.push(parentLoad)
      } else {
        match.status = 'success'
      }
      // A route file that cannot be imported is the load error of its route.
      const lazy = match.ssr === true && loadOptions(route)
      if (lazy) {
        work.push(lazy.catch((cause) => fail(index, route, cause)))
      }
    }
    if (work.length) {
      await new Promise<unknown>((resolve) => {
        stop = resolve as () => void
        void Promise.all(work).then(resolve)
      })
      signal?.throwIfAborted()
    }
  }
  if (redirect) {
    abortMatches(matches, 0, REDIRECT_ABORT_REASON)
    return { type: 'redirect', response: redirect }
  }

  let status: 200 | 404 | 500 = shown ? 404 : 200
  if (failure) {
    if (!failure[2]) {
      // Loaders run without the route file of a `data-only` match.
      await findViews(failure[0])
      getBoundary(router, matches, failure)
    }
    const [index, end] = failure[2]!
    visible = end
    shown = matches[index] = displayFailure(matches[index]!, failure)
    status = isNotFound(failure[1][1]) ? 404 : 500
  }
  if (shown) {
    // Nothing below the match that displays a failure is rendered.
    abortMatches(matches, shown.index + 1)
  }

  const chunks: Array<Promise<void>> = []
  const prepare = (component: unknown) => {
    const chunk = preloadComponent(component)
    if (chunk) {
      chunks.push(chunk)
    }
  }
  for (const match of matches) {
    const route = getRoute(router, match)
    if (match.ssr !== true) {
      // The first match left to the client renders pending UI in its place.
      const chunk = preparePending(router, route)
      if (chunk) {
        chunks.push(chunk)
      }
      break
    }
    if (match.index < visible) {
      prepare(route.options.component)
      prepare(route.options.pendingComponent)
    }
    if (match === shown) {
      prepare(fallbackComponent(router, match))
      break
    }
  }
  if (chunks.length) {
    await Promise.all(chunks)
    signal?.throwIfAborted()
  }

  const streaming = opts?._document?._resolveStreaming?.(matches)
  if (streaming) {
    await streaming
    signal?.throwIfAborted()
    if (router.serverSsr !== serverSsr) {
      throw MATCH_SETTLED_ABORT_REASON
    }
  }

  for (const match of matches) {
    const options = getRoute(router, match).options
    if (options.head || options.scripts || options.headers) {
      const context = {
        ssr: router.options.ssr,
        matches,
        match,
        params: match.params,
        loaderData: match.loaderData,
      }
      try {
        let head = options.head?.(context)
        let scripts = options.scripts?.(context)
        let headers = options.headers?.(context)
        if (isPromise(head) || isPromise(scripts) || isPromise(headers)) {
          // Only the results up to the last one a route has are awaited.
          ;[head, scripts, headers] = await Promise.all(
            headers !== undefined
              ? [head, scripts, headers]
              : scripts !== undefined
                ? [head, scripts]
                : [head],
          )
          signal?.throwIfAborted()
        }
        match.meta = head?.meta
        match.links = head?.links
        match.headScripts = head?.scripts
        match.styles = head?.styles
        match.scripts = scripts
        match.headers = headers
      } catch (cause) {
        // A closed request is not a failure of the document head.
        signal?.throwIfAborted()
        console.error(cause)
      }
    }
    // The host sends a shell for every URL, so it has no tags of a page.
    if (isProjectionBoundary(match) || router.isShell()) {
      break
    }
  }
  return { type: 'render', status, matches }
}

type ServerLoadOptions = NonNullable<Parameters<AnyRouter['load']>[0]>

export async function loadServerRoute(
  router: AnyRouter,
  opts?: ServerLoadOptions,
): Promise<void> {
  const next = opts?._skipLocationUpdate
    ? router.latestLocation
    : router.updateLatestLocation()
  const signal = opts?._signal
  let lane: Array<AnyRouteMatch> | undefined
  const abortLane = () => {
    if (lane) {
      abortMatches(lane, 0, signal?.reason ?? MATCH_SETTLED_ABORT_REASON)
      lane = undefined
    }
  }
  let result: ServerLoadResult
  try {
    const [matches, base] = matchLocation(router, next)
    // The canonical URL starts from this page.
    router._base.set(next, base)
    const canonical = buildCanonicalLocation(router)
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
    // Keep forwarding cancellation until the awaited lane is accepted.
    lane = matches
    signal?.addEventListener('abort', abortLane, { once: true })
    // Middleware can dispose SSR without aborting the request. Only completed
    // serialization guarantees that deferred loader work settled.
    router.serverSsr?.onCleanup((settled) => {
      if (!settled) {
        abortLane()
      }
    })
    if (!lane) {
      throw MATCH_SETTLED_ABORT_REASON
    }

    const loading = executeServerLane(router, next, matches, opts)
    result = await (signal ? waitForReason(loading, signal) : loading)
    signal?.throwIfAborted()
    if (result.type === 'redirect') {
      // A redirect aborted every match: cleanup has nothing left to cancel.
      lane = undefined
    }
  } catch (cause) {
    signal?.throwIfAborted()
    if (!isRedirect(cause)) {
      throw cause
    }
    cause.options._fromLocation = next
    result = {
      type: 'redirect',
      response: createRedirectResponse(router.resolveRedirect(cause)),
    }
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
      // Nested routes look their match up. A legacy not-found route can repeat
      // one of the branch: the first match renders it.
      router.stores.byRoute = new Map()
      for (const match of result.matches) {
        if (!router.stores.byRoute.has(match.routeId)) {
          router.stores.byRoute.set(match.routeId, match)
        }
      }
      router.stores.resolvedLocation.set(next)
    }
  })
  if (result.type === 'render') {
    for (const match of result.matches) {
      getRoute(router, match).options.onEnter?.(match)
      // Nothing is entered below a failure.
      if (
        match.status === 'error' ||
        match.status === 'notFound' ||
        match._error ||
        match._notFound
      ) {
        break
      }
    }
  }
}
