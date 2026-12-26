import { crossSerializeStream } from 'seroval'
import { invariant } from '../invariant'
import {
  createInlineCssPlaceholderAsset,
  createInlineCssStyleAsset,
  getStylesheetHref,
} from '../manifest'
import { decodePath, isPromise } from '../utils'
import { createSieveCache } from '../sieve-cache'
import { rootRouteId } from '../root'
import { _getRenderedMatches } from '../load-client'
import {
  MATCH_SETTLED_ABORT_REASON,
  isProjectionBoundary,
} from '../load-server'
import { waitForReason } from '../await-signal'
import {
  SSR_SERIALIZATION_SCOPE_ID,
  createHydrationScripts,
} from './hydrationScripts'
import { dehydrateSsrMatchId } from './ssr-match-id'
import { disposeSsrResponse } from './handlerCallback'
import { defaultStreaming } from './streaming'
import { GLOBAL_TSR } from './constants'
import { ssrSerovalPlugins } from './serializer/seroval-plugins.ssr'
import { makeSsrSerovalPlugin } from './serializer/makeSsrSerovalPlugin'
import type { SieveCache } from '../sieve-cache'
import type { DehydratedMatch, DehydratedRouter } from './types'
import type { AnyRouter, ServerSsr } from '../router'
import type { AnyRouteMatch } from '../Matches'
import type {
  SsrStreamingConfig,
  SsrStreamingMatch,
  SsrStreamingOption,
} from './streaming'
import type {
  Manifest,
  ManifestRoute,
  ManifestRouteAssets,
  ServerManifest,
} from '../manifest'

type DehydrationPhase = 'idle' | 'started' | 'disabled'

// Middleware can dispose SSR even if the request signal is still live.
function waitForStreaming<T>(
  serverSsr: ServerSsr,
  result: Promise<T>,
  signal: AbortSignal | undefined,
) {
  return new Promise<T>((resolve, reject) => {
    serverSsr.onCleanup(() => {
      signal = undefined
      reject(MATCH_SETTLED_ABORT_REASON)
    })
    result.then(resolve, (error: unknown) => {
      if (
        (!signal || signal.aborted) &&
        error instanceof Response &&
        !error.body?.locked
      ) {
        disposeSsrResponse(error, signal?.reason ?? MATCH_SETTLED_ABORT_REASON)
      }
      reject(error)
    })
  })
}

export function dehydrateMatch(match: AnyRouteMatch): DehydratedMatch {
  const dehydratedMatch: DehydratedMatch = {
    i: dehydrateSsrMatchId(match.id),
    u: match.updatedAt,
    s: match.status,
  }

  if (match.__beforeLoadContext !== undefined) {
    dehydratedMatch.b = match.__beforeLoadContext
  }
  if (match.loaderData !== undefined) {
    dehydratedMatch.l = match.loaderData
  }
  if (match.error !== undefined) {
    dehydratedMatch.e = match.error
  }
  if (match.ssr !== undefined) {
    dehydratedMatch.ssr = match.ssr
  }
  if (match._notFound) {
    dehydratedMatch.g = true
  }
  return dehydratedMatch
}

function disposeSerializationSafely(dispose?: () => void) {
  try {
    dispose?.()
  } catch (err) {
    console.error('Error disposing SSR serialization:', err)
  }
}

function notifyAndClearListeners<T>(
  listeners: Array<(arg: T) => void>,
  errorMessage: string,
  arg: T,
) {
  if (!listeners.length) {
    return
  }
  const pending = listeners.slice()
  listeners.length = 0
  for (const listener of pending) {
    try {
      listener(arg)
    } catch (error) {
      console.error(errorMessage, error)
    }
  }
}

const isProd = process.env.NODE_ENV === 'production'

type FilteredRoutes = Manifest['routes']

type PreparedMatchedManifestRoutes = {
  routes: FilteredRoutes
  hasStrippedRoutes: boolean
  inlineCssHrefs?: Array<string>
}

type ManifestCache = SieveCache<string, PreparedMatchedManifestRoutes>

const MANIFEST_CACHE_SIZE = 100
const manifestCaches = new WeakMap<ServerManifest, ManifestCache>()

function getManifestCache(manifest: ServerManifest): ManifestCache {
  const cache = manifestCaches.get(manifest)
  if (cache) {
    return cache
  }
  const newCache = createSieveCache<string, PreparedMatchedManifestRoutes>(
    MANIFEST_CACHE_SIZE,
  )
  manifestCaches.set(manifest, newCache)
  return newCache
}

function getInlineCssForPreparedRoutes(
  manifest: ServerManifest,
  preparedRoutes: PreparedMatchedManifestRoutes,
) {
  const styles = manifest.inlineCss?.styles
  const hrefs = preparedRoutes.inlineCssHrefs
  if (!styles || !hrefs?.length) {
    return undefined
  }

  // Joined once per matched route set and request. Retaining the joined copy
  // on the module cache entry would permanently duplicate shared CSS across
  // up to MANIFEST_CACHE_SIZE route combinations.
  let css = ''
  for (const href of hrefs) {
    css += styles[href]!
  }

  return css
}

function getInlineCssAssetForPreparedRoutes(
  manifest: ServerManifest,
  preparedRoutes: PreparedMatchedManifestRoutes,
) {
  const css = getInlineCssForPreparedRoutes(manifest, preparedRoutes)

  return css === undefined ? undefined : createInlineCssStyleAsset(css)
}

function getMatchedRoutesCacheKey(matches: Array<AnyRouteMatch>) {
  let cacheKey = ''
  for (let i = 0; i < matches.length; i++) {
    cacheKey += (i === 0 ? '' : '\0') + matches[i]!.routeId
  }
  return cacheKey
}

function getPreparedMatchedManifestRoutes(
  manifest: ServerManifest,
  matches: Array<AnyRouteMatch>,
  cacheKey: string,
) {
  if (isProd) {
    const cached = getManifestCache(manifest).get(cacheKey)
    if (cached) {
      return cached
    }
  }

  const preparedRoutes = prepareMatchedManifestRoutes(manifest, matches)

  if (isProd) {
    getManifestCache(manifest).set(cacheKey, preparedRoutes)
  }

  return preparedRoutes
}

function prepareMatchedManifestRoutes(
  manifest: ServerManifest,
  matches: Array<AnyRouteMatch>,
): PreparedMatchedManifestRoutes {
  const inlineStyles = manifest.inlineCss?.styles
  const routes: FilteredRoutes = {}

  if (!inlineStyles) {
    for (const match of matches) {
      const route = manifest.routes[match.routeId]
      if (route) {
        routes[match.routeId] = route
      }
    }
    return { routes, hasStrippedRoutes: false }
  }

  const inlineCssHrefs: Array<string> = []
  const seenInlineCssHrefs = new Set<string>()
  let hasStrippedRoutes = false

  for (const match of matches) {
    const routeId = match.routeId
    const route = manifest.routes[routeId]
    if (!route) {
      continue
    }

    const nextRoute = stripInlinedStylesheetAssetsFromRoute(
      inlineStyles,
      route,
      inlineCssHrefs,
      seenInlineCssHrefs,
    )

    if (nextRoute !== route) {
      hasStrippedRoutes = true
    }
    routes[routeId] = nextRoute
  }

  return {
    routes,
    hasStrippedRoutes,
    ...(inlineCssHrefs.length ? { inlineCssHrefs } : {}),
  }
}

function stripInlinedStylesheetAssetsFromRoute(
  inlineStyles: Record<string, string>,
  route: ManifestRoute,
  inlineCssHrefs: Array<string>,
  seenInlineCssHrefs: Set<string>,
): ManifestRoute {
  const css = route.css
  if (!css) {
    return route
  }

  if (css.length === 0) {
    const nextRoute = { ...route }
    delete nextRoute.css
    return nextRoute
  }

  let cssLinks: typeof css | undefined
  for (let i = 0; i < css.length; i++) {
    const link = css[i]!
    const href = getStylesheetHref(link)
    if (inlineStyles[href] === undefined) {
      if (cssLinks) {
        cssLinks.push(link)
      }
      continue
    }

    if (!seenInlineCssHrefs.has(href)) {
      seenInlineCssHrefs.add(href)
      inlineCssHrefs.push(href)
    }

    if (!cssLinks) {
      cssLinks = css.slice(0, i)
    }
  }

  if (!cssLinks) {
    return route
  }

  if (cssLinks.length > 0) {
    return { ...route, css: cssLinks }
  }

  const nextRoute = { ...route }
  delete nextRoute.css
  return nextRoute
}

function hasRouteAssets(route: ManifestRoute) {
  return !!route.scripts?.length || !!route.css?.length
}

function hasRequestAssets(assets: ManifestRouteAssets | undefined) {
  return !!assets && (!!assets.preloads?.length || hasRouteAssets(assets))
}

function mergeRequestAssetsIntoRootRoute(
  rootRoute: ManifestRoute | undefined,
  requestAssets: ManifestRouteAssets | undefined,
): ManifestRoute {
  const preloads = requestAssets?.preloads?.length
    ? [...requestAssets.preloads, ...(rootRoute?.preloads ?? [])]
    : rootRoute?.preloads
  const scripts = requestAssets?.scripts?.length
    ? [...requestAssets.scripts, ...(rootRoute?.scripts ?? [])]
    : rootRoute?.scripts
  const cssLinks = requestAssets?.css?.length
    ? [...requestAssets.css, ...(rootRoute?.css ?? [])]
    : rootRoute?.css

  return {
    ...(rootRoute ?? {}),
    ...(preloads?.length ? { preloads } : {}),
    ...(scripts?.length ? { scripts } : {}),
    ...(cssLinks?.length ? { css: cssLinks } : {}),
  }
}

/**
 * Compose a client-facing manifest from prepared routes, an optional inline
 * style, and optional request-scoped assets merged into the root route.
 * Shared by the `router.ssr.manifest` getter and `dehydrate()` so the two
 * compositions cannot drift.
 */
function composeManifest(
  scriptFormat: ServerManifest['scriptFormat'],
  inlineStyle: Manifest['inlineStyle'],
  routes: FilteredRoutes,
  requestAssets: ManifestRouteAssets | undefined,
  strippedRoutes?: FilteredRoutes,
): Manifest {
  if (hasRequestAssets(requestAssets)) {
    routes = {
      ...routes,
      ...strippedRoutes,
      [rootRouteId]: mergeRequestAssetsIntoRootRoute(
        strippedRoutes?.[rootRouteId] ?? routes[rootRouteId],
        requestAssets,
      ),
    }
  }
  return {
    ...(scriptFormat ? { scriptFormat } : {}),
    ...(inlineStyle ? { inlineStyle } : {}),
    routes,
  }
}

export function attachRouterServerSsrUtils<TRouter extends AnyRouter>({
  router,
  request,
  streaming,
  manifest,
  getRequestAssets,
}: {
  router: TRouter
  request?: Request
  streaming?: SsrStreamingOption<TRouter>
  manifest: ServerManifest | undefined
  getRequestAssets?: () => ManifestRouteAssets | undefined
}) {
  // Inline CSS joining and route filtering depend only on matched route ids,
  // so keep that immutable preparation request-local. Request assets can be
  // discovered between head and Scripts reads and may mutate in place; always
  // compose their current contents instead of caching by object identity.
  let memoizedPreparedManifest:
    | {
        cacheKey: string
        inlineCssAsset: Manifest['inlineStyle'] | undefined
        routes?: FilteredRoutes
        strippedRoutes: FilteredRoutes | undefined
      }
    | undefined
  router.ssr = {
    get manifest() {
      if (!manifest) {
        return manifest
      }

      const requestAssets = getRequestAssets?.()
      const hasAssets = hasRequestAssets(requestAssets)

      if (!hasAssets && !manifest.inlineCss) {
        return manifest
      }

      let prepared
      if (manifest.inlineCss) {
        const matches = _getRenderedMatches(router.stores.matches.get())
        const cacheKey = getMatchedRoutesCacheKey(matches)
        if (memoizedPreparedManifest?.cacheKey !== cacheKey) {
          const preparedManifest = getPreparedMatchedManifestRoutes(
            manifest,
            matches,
            cacheKey,
          )
          memoizedPreparedManifest = {
            cacheKey,
            inlineCssAsset: getInlineCssAssetForPreparedRoutes(
              manifest,
              preparedManifest,
            ),
            strippedRoutes: preparedManifest.hasStrippedRoutes
              ? preparedManifest.routes
              : undefined,
          }
        }

        prepared = memoizedPreparedManifest
        // Request assets need a fresh map anyway. Only materialize a reusable
        // full map when a reader actually needs it without request assets.
        if (!hasAssets && prepared.strippedRoutes) {
          prepared.routes = { ...manifest.routes, ...prepared.strippedRoutes }
          prepared.strippedRoutes = undefined
        }
      }

      return composeManifest(
        manifest.scriptFormat,
        prepared?.inlineCssAsset,
        prepared?.routes ?? manifest.routes,
        hasAssets ? requestAssets : undefined,
        prepared?.strippedRoutes,
      )
    },
  }
  let dehydrationPhase: DehydrationPhase = 'idle'
  let renderFinished = false
  const renderFinishedListeners: Array<() => void> = []
  const cleanupListeners: Array<(settled: boolean) => void> = []
  let cleanupStarted = false
  // Serialization is complete: nothing the router started can still be
  // pending when the response ends.
  let settled = false
  // Sends an item if the browser already has its array. Only set while the
  // payload is open, because it retains everything `dehydrate()` created.
  let pushSerialized:
    | ((array: Array<unknown>, item: unknown) => boolean)
    | undefined
  let disposeSerialization: (() => void) | undefined
  const hydrationScripts = createHydrationScripts(router.options.ssr?.nonce)
  let streamRender: boolean | undefined

  function resolveStreaming(matches: Array<AnyRouteMatch>) {
    if (typeof streaming !== 'function') {
      return finishStreaming(streaming)
    }
    if (!request || router.serverSsr !== serverSsr) {
      throw MATCH_SETTLED_ABORT_REASON
    }

    const end = router.isShell()
      ? 1
      : matches.findIndex(isProjectionBoundary) + 1
    const rendered =
      end && end < matches.length ? matches.slice(0, end) : matches
    const signal = request.signal
    const result = streaming({
      request,
      matches: rendered as Array<AnyRouteMatch & SsrStreamingMatch<TRouter>>,
    })
    return isPromise(result)
      ? waitForStreaming(serverSsr, result, signal).then(finishStreaming)
      : finishStreaming(result)
  }

  function finishStreaming(config: SsrStreamingConfig | undefined) {
    if (!request || router.serverSsr !== serverSsr) {
      throw MATCH_SETTLED_ABORT_REASON
    }
    request.signal.throwIfAborted()
    streamRender = config?.render
    serverSsr._streamingReady = true
  }

  const serverSsr: ServerSsr = {
    _resolveStreaming: request && resolveStreaming,
    _streamingReady: false,
    shouldStream() {
      if (!serverSsr._streamingReady || !request) {
        if (process.env.NODE_ENV !== 'production') {
          throw new Error(
            'SSR streaming is not available until route loaders have finished.',
          )
        }
        invariant()
      }
      return (streamRender ??= defaultStreaming(request))
    },
    hydrationScripts,
    dehydrate: async (opts?: {
      requestAssets?: ManifestRouteAssets
      signal?: AbortSignal
    }) => {
      // Guard synchronously before the first await: a concurrent second call
      // would double-serialize and corrupt the hydration payload.
      if (dehydrationPhase !== 'idle') {
        if (process.env.NODE_ENV !== 'production') {
          throw new Error(
            dehydrationPhase === 'disabled'
              ? 'Invariant failed: hydration is disabled for this request!'
              : 'Invariant failed: router is already dehydrated!',
          )
        }

        invariant()
      }
      opts?.signal?.throwIfAborted()
      dehydrationPhase = 'started'
      let matchesToDehydrate = _getRenderedMatches(router.stores.matches.get())
      const isShell = router.isShell()
      if (isShell) {
        // In SPA mode we only want to dehydrate the root match
        matchesToDehydrate = matchesToDehydrate.slice(0, 1)
      }
      const matches = matchesToDehydrate.map(dehydrateMatch)

      let manifestToDehydrate: Manifest | undefined = undefined
      // Only currently matched routes are dehydrated. Other route assets are
      // loaded through dynamic imports when those routes become active.
      if (manifest) {
        const cacheKey = getMatchedRoutesCacheKey(matchesToDehydrate)
        const preparedManifest = getPreparedMatchedManifestRoutes(
          manifest,
          matchesToDehydrate,
          cacheKey,
        )

        manifestToDehydrate = composeManifest(
          manifest.scriptFormat,
          preparedManifest.inlineCssHrefs
            ? createInlineCssPlaceholderAsset()
            : undefined,
          preparedManifest.routes,
          opts?.requestAssets,
        )
      }
      const dehydratedRouter: DehydratedRouter = {
        manifest: manifestToDehydrate,
        matches,
      }
      const dehydrate = router.options.dehydrate
      const dehydratedData = dehydrate
        ? opts?.signal
          ? await waitForReason(dehydrate.call(router.options), opts.signal)
          : await dehydrate.call(router.options)
        : undefined
      opts?.signal?.throwIfAborted()
      if (cleanupStarted) {
        return
      }
      if (dehydratedData !== undefined) {
        dehydratedRouter.dehydratedData = dehydratedData
      }
      const adapters = router.options.serializationAdapters
      let plugins = ssrSerovalPlugins
      let trackPlugins: { didRun: boolean } | undefined
      if (adapters?.length) {
        trackPlugins = { didRun: false }
        plugins = []
        for (let i = 0, length = adapters.length; i < length; i++) {
          plugins.push(makeSsrSerovalPlugin(adapters[i]!, trackPlugins))
        }
        plugins.push(...ssrSerovalPlugins)
      }

      let serializationCompleteSignaled = false
      // Ids of the values the browser already has. Every serialization of this
      // request shares them, so a later one can refer to an earlier value.
      const refs = new Map<unknown, number>()
      // The router data, every pushed item and a render that can still push
      // items each keep the payload open.
      let open = 0
      const close = () => {
        if (!--open) {
          completeScriptSerialization(true)
        }
      }
      const disposers: Array<() => void> = []
      disposeSerialization = () => {
        // First, so that nothing can start another serialization meanwhile.
        pushSerialized = undefined
        // Values that are still pending would otherwise retain all others.
        refs.clear()
        disposers.forEach(disposeSerializationSafely)
      }
      const completeScriptSerialization = (
        result: boolean | { error: unknown },
      ) => {
        if (serializationCompleteSignaled || cleanupStarted) {
          return
        }
        serializationCompleteSignaled = true
        // The hydration consumer can synchronously clean up this request, so
        // clear ownership before notifying it.
        const dispose = disposeSerialization!
        disposeSerialization = undefined
        if (result === true) {
          // Every serialization has ended, so there is nothing to dispose.
          pushSerialized = undefined
          settled = true
          hydrationScripts.finish()
          return
        }
        if (result) {
          hydrationScripts.fail(result.error)
        }
        // Seroval can still be inside the call that reported this result.
        queueMicrotask(dispose)
      }

      let synchronousFailure: { error: unknown } | undefined
      const serialize = (value: unknown, prefix: string, suffix = '') => {
        open++
        let done: boolean | undefined
        const dispose = crossSerializeStream(value, {
          refs,
          plugins,
          onSerialize: (data, initial) => {
            if (serializationCompleteSignaled || cleanupStarted) {
              return
            }
            if (
              !hydrationScripts.pushSerializedSource(
                initial ? prefix + data + suffix : data,
                trackPlugins?.didRun ?? false,
              )
            ) {
              // Rejected output stops the producer while deferred work may remain.
              completeScriptSerialization(false)
            }
          },
          onError: (err: unknown) => {
            if (serializationCompleteSignaled || cleanupStarted) {
              return
            }
            console.error('Serialization error:', err)
            synchronousFailure = { error: err }
            completeScriptSerialization({ error: err })
          },
          scopeId: SSR_SERIALIZATION_SCOPE_ID,
          onDone: () => {
            done = true
            close()
          },
        })
        // Late items are usually complete already. Keeping their serializers
        // would hold about 1 kB each until the request ends.
        if (!done) {
          disposers.push(dispose)
        }
        // Output can end this request before Seroval returns dispose().
        if (cleanupStarted) {
          disposeSerializationSafely(dispose)
        }
      }

      pushSerialized = (array, item) => {
        const id = refs.get(array)
        if (id === undefined) {
          return false
        }
        serialize(item, `$R.${SSR_SERIALIZATION_SCOPE_ID}[${id}].push(`, ')')
        return true
      }

      if (renderFinishedListeners.length) {
        open++
        renderFinishedListeners.push(close)
      }
      serialize(dehydratedRouter, GLOBAL_TSR + '.router=')
      if (synchronousFailure) {
        throw synchronousFailure.error
      }
    },
    pushDehydrated: (array, item) => {
      if (!pushSerialized?.(array, item)) {
        // Not serialized yet, so the item goes out with its array.
        array.push(item)
      }
    },
    onRenderFinished: (listener) => {
      if (cleanupStarted) {
        return
      }
      if (renderFinished) {
        try {
          listener()
        } catch (error) {
          console.error('Error in render finished listener:', error)
        }
        return
      }
      renderFinishedListeners.push(listener)
    },
    onCleanup: (listener) => {
      if (cleanupStarted) {
        // Cleanup already happened (or is running). Invoke immediately so
        // late registrants can still release their resources instead of
        // silently retaining them (standard disposer convention).
        try {
          listener(settled)
        } catch (error) {
          console.error('Error in SSR cleanup listener:', error)
        }
        return
      }
      cleanupListeners.push(listener)
    },
    setRenderFinished: () => {
      if (cleanupStarted || renderFinished) {
        return
      }
      renderFinished = true
      hydrationScripts.liftBarrier()
      notifyAndClearListeners(
        renderFinishedListeners,
        'Error in render finished listener:',
        undefined,
      )
    },
    disableHydration: () => {
      if (cleanupStarted || dehydrationPhase === 'disabled') {
        return
      }
      if (dehydrationPhase !== 'idle') {
        if (process.env.NODE_ENV !== 'production') {
          throw new Error(
            'Invariant failed: cannot disable hydration after dehydrate()!',
          )
        }

        invariant()
      }
      // The owner rejects later takes/claims; guard order matters so a
      // throwing owner does not leave the phase half-set.
      hydrationScripts.disableHydration()
      dehydrationPhase = 'disabled'
    },
    takeInitialHydrationScriptTags:
      hydrationScripts.takeInitialHydrationScriptTags,
    cleanup() {
      // Guard against multiple/reentrant cleanup calls. A listener could call
      // cleanup() again indirectly; snapshot + clear before invoking so each
      // listener runs exactly once and reentry is a no-op.
      if (cleanupStarted) {
        return
      }
      cleanupStarted = true
      request = undefined
      streaming = undefined
      hydrationScripts.cleanup()
      const dispose = disposeSerialization
      disposeSerialization = undefined
      disposeSerializationSafely(dispose)
      notifyAndClearListeners(
        cleanupListeners,
        'Error in SSR cleanup listener:',
        settled,
      )
      renderFinishedListeners.length = 0
      router.ssr = undefined
      router.serverSsr = undefined
    },
  }

  router.serverSsr = serverSsr
  for (const listener of router.serverSsrLifecycle?.onServerSsrAttach ?? []) {
    try {
      listener(serverSsr)
    } catch (err) {
      console.error('SSR attach listener error:', err)
    }
  }
  return serverSsr
}

/**
 * Get the origin for the request.
 *
 * SECURITY: We intentionally do NOT trust the Origin header for determining
 * the router's origin. The Origin header can be spoofed by attackers, which
 * could lead to SSRF-like vulnerabilities where redirects are constructed
 * using a malicious origin (CVE-2024-34351).
 *
 * Instead, we derive the origin from request.url, which is typically set by
 * the server infrastructure (not client-controlled headers).
 *
 * For applications behind proxies that need to trust forwarded headers,
 * use the router's `origin` option to explicitly configure a trusted origin.
 */
export function getOrigin(request: Request) {
  return resolveRequestOrigin(request)
}

export function resolveRequestOrigin(source: Request | string) {
  try {
    return new URL(typeof source === 'string' ? source : source.url).origin
  } catch {}
  return 'http://localhost'
}

// server and browser can decode/encode characters differently in paths and search params.
// Server generally strictly follows the WHATWG URL Standard, while browsers may differ for legacy reasons.
// for example, in paths "|" is not encoded on the server but is encoded on chromium (and not on firefox) while "대" is encoded on both sides.
// Another anomaly is that in Node new URLSearchParams and new URL also decode/encode characters differently.
// new URLSearchParams() encodes "|" while new URL() does not, and in this instance
// chromium treats search params differently than paths, i.e. "|" is not encoded in search params.
export function getNormalizedURL(url: string | URL, base?: string | URL) {
  // Encode backslashes in a string URL. A URL object is already parsed and is
  // only read here.
  const rawUrl =
    typeof url === 'string' ? new URL(url.replace('\\', '%5C'), base) : url
  // URL parsing has already handled backslashes and ignored controls. A pathname
  // like "//evil.example" would become a protocol-relative URL when rebuilt below.
  const handledProtocolRelativeURL = rawUrl.pathname.startsWith('//')
  const decodedPathname = decodePath(
    handledProtocolRelativeURL
      ? rawUrl.pathname.replace(/^\/+/, '/')
      : rawUrl.pathname,
  )
  const searchParams = new URLSearchParams(rawUrl.search)
  const normalizedHref =
    decodedPathname +
    (searchParams.size > 0 ? '?' : '') +
    searchParams.toString() +
    rawUrl.hash

  return {
    url: new URL(normalizedHref, rawUrl.origin),
    handledProtocolRelativeURL,
  }
}
