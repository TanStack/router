import { createServerHistory } from '@tanstack/history'
import {
  X_TSS_RAW_RESPONSE,
  X_TSS_SERIALIZED,
  createCsrfMiddleware,
  createNullProtoObject,
  csrfSymbol,
  flattenMiddlewares,
  safeObjectMerge,
} from '@tanstack/start-client-core'
import {
  _getRenderedMatches,
  deepEqual,
  isDangerousProtocol,
  isPromise,
  isRedirect,
} from '@tanstack/router-core'
import {
  attachRouterServerSsrUtils,
  bindSsrResponseToRequest,
  disposeSsrResponse,
  getNormalizedURL,
  getSsrResponseHeaders,
  isSsrResponse,
  normalizeSsrResponse,
  stripSsrResponseBody,
  waitForRequest,
} from '@tanstack/router-core/ssr/server'
import {
  getStartContext,
  runWithStartContext,
} from '@tanstack/start-storage-context'
import {
  createFinalizedResponse,
  finalizeResponse,
  reconcileResponse,
  restoreResponseProtocol,
  transferResponseMetadata,
  transferResponseProtocol,
  withStartRequest,
} from './internal-request-response'
import { getStartManifest } from './router-manifest'
import {
  DeferredResponse,
  createServerFnErrorResponse,
  handleServerAction,
  toThrownServerFnResponse,
} from './server-functions-handler'
import { createEarlyHintsCollector } from './early-hints'
import {
  createCachedBaseManifestLoader,
  createFinalManifestResolver,
} from './finalManifest'

import { HEADERS } from './constants'
import { ServerFunctionSerializationAdapter } from './serializer/ServerFunctionSerializationAdapter'
import type {
  AnyFunctionMiddleware,
  AnyRequestMiddleware,
  AnyStartInstanceOptions,
  RequestValidatorSlots,
  RouteMethod,
  RouteMethodHandlerFn,
  RouterEntry,
  StartEntry,
} from '@tanstack/start-client-core'
import type { RequestHandler, RequestOptions } from './request-handler'
import type { StartEvent } from './internal-request-response'
import type {
  AnyRoute,
  AnyRouter,
  AnySerializationAdapter,
  Awaitable,
  Register,
  RegisteredRouter,
} from '@tanstack/router-core'
import type {
  HandlerCallback,
  HandlerCallbackResult,
  SsrResponse,
  SsrStreamingOption,
} from '@tanstack/router-core/ssr/server'
import type { FinalManifestOptions } from './finalManifest'

type TODO = any
type StartRouter<TRegister> = Extract<RegisteredRouter<TRegister>, AnyRouter>

type AnyMiddlewareServerFn =
  | AnyRequestMiddleware['options']['server']
  | AnyFunctionMiddleware['options']['server']

export interface CreateStartHandlerOptions<
  TRegister = Register,
> extends FinalManifestOptions {
  handler: HandlerCallback<AnyRouter>
  ssr?: {
    /** @experimental Choose whether to send an early shell for each document. */
    streaming?: SsrStreamingOption<StartRouter<TRegister>>
  }
}

interface PluginAdaptersEntry {
  hasPluginAdapters: boolean
  pluginSerializationAdapters: Array<AnySerializationAdapter>
}

interface Entries {
  startEntry: StartEntry
  routerEntry: RouterEntry
  pluginAdapters: PluginAdaptersEntry
}

// Share initialization, then reuse the loaded entries without a promise wait.
let cachedEntries: Entries | Promise<Entries> | undefined
let hasWarnedMissingCsrfMiddleware = false
const defaultCsrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
})
const getCachedBaseManifest = createCachedBaseManifestLoader(() =>
  getStartManifest(),
)
const getProdBaseManifest: typeof getStartManifest = () =>
  getCachedBaseManifest()
const getBaseManifest =
  process.env.TSS_DEV_SERVER === 'true' ? getStartManifest : getProdBaseManifest
const createEarlyHintsForRequest: typeof createEarlyHintsCollector =
  process.env.TSS_DEV_SERVER === 'true'
    ? () => undefined
    : createEarlyHintsCollector

async function loadEntries(): Promise<Entries> {
  const [routerEntry, startEntry, pluginAdapters] = await Promise.all([
    // @ts-ignore When building, we currently don't respect tsconfig.ts' `include` so we are not picking up the .d.ts from start-client-core
    import('#tanstack-router-entry'),
    // @ts-ignore When building, we currently don't respect tsconfig.ts' `include` so we are not picking up the .d.ts from start-client-core
    import('#tanstack-start-entry'),
    // @ts-ignore When building, we currently don't respect tsconfig.ts' `include` so we are not picking up the .d.ts from start-client-core
    import('#tanstack-start-plugin-adapters'),
  ])
  return {
    routerEntry: routerEntry as unknown as RouterEntry,
    startEntry: startEntry as unknown as StartEntry,
    pluginAdapters: pluginAdapters as unknown as PluginAdaptersEntry,
  }
}

function getEntries() {
  if (!cachedEntries) {
    cachedEntries = loadEntries().then((entries) => {
      cachedEntries = entries
      return entries
    })
  }
  return cachedEntries
}

function hasCsrfMiddleware(
  middlewares: Array<AnyRequestMiddleware | AnyFunctionMiddleware>,
): boolean {
  return middlewares.some((middleware) => csrfSymbol in middleware)
}

function warnMissingCsrfMiddlewareOnce() {
  if (hasWarnedMissingCsrfMiddleware) return
  hasWarnedMissingCsrfMiddleware = true

  console.warn(`TanStack Start server functions are not protected by the CSRF middleware.

Server functions are same-origin RPC endpoints and should be protected from cross-site requests.

Add the CSRF middleware in src/start.ts:

  const csrfMiddleware = createCsrfMiddleware({
    filter: (ctx) => ctx.handlerType === 'serverFn',
  })

  export const startInstance = createStart(() => ({
    requestMiddleware: [csrfMiddleware],
  }))

If you intentionally handle CSRF another way, disable this warning:

  tanstackStart({
    serverFns: {
      disableCsrfMiddlewareWarning: true,
    },
  })`)
}

// Pre-computed constants
const ROUTER_BASEPATH = process.env.TSS_ROUTER_BASEPATH || '/'
const SERVER_FN_BASE = process.env.TSS_SERVER_FN_BASE
const IS_PRERENDERING = process.env.TSS_PRERENDERING === 'true'
const IS_SHELL_ENV = process.env.TSS_SHELL === 'true'
const IS_DEV = process.env.NODE_ENV === 'development'

// Reusable error messages
const ERR_NO_RESPONSE = IS_DEV
  ? `It looks like you forgot to return a response from your server route handler. If you want to defer to the app router, make sure to have a component set in this route.`
  : 'Internal Server Error'

const ERR_NO_DEFER = IS_DEV
  ? `You cannot defer to the app router if there is no component defined on this route.`
  : 'Internal Server Error'

function throwRouteHandlerError(): never {
  throw new Error(ERR_NO_RESPONSE)
}

function throwIfMayNotDefer(): never {
  throw new Error(ERR_NO_DEFER)
}

function getResponseFromResult(result: TODO): TODO {
  return isSsrResponse(result) || result instanceof Response
    ? result
    : result?.response
}

type StreamSsrResponse = Extract<SsrResponse, { serverSsrCleanup: 'stream' }>

type ResponseBody = NonNullable<Response['body']>
type ResponseWithBody = Response & { readonly body: ResponseBody }

/** The context object threaded through one middleware pipeline. */
interface PipelineContext {
  request: Request
  pathname: string
  handlerType: 'serverFn' | 'router'
  context: Record<string, unknown>
  params?: Record<string, unknown>
  response?: Response
  // Middleware may add arbitrary own properties through `next(ctx)`.
  [key: string]: unknown
}

interface MiddlewareResponseOwnership {
  response: ResponseWithBody
  sourceBody: ResponseBody
  streamResponse?: StreamSsrResponse
}

function disposeResponseResult(result: TODO, reason: unknown): void {
  const response = getResponseFromResult(result)
  if (isSsrResponse(response) || response instanceof Response) {
    disposeSsrResponse(response, reason)
  }
}

/**
 * A new body continues the owned one when it is the same stream, or when the
 * owned body is already being read, as by a pipe, a tee, or a `Response` that
 * copies a body by reading it (Bun, or a wrapped global `Response`). Start
 * cannot tell such a reader from one that stops early, so it disposes only an
 * unread body. A stream whose reader stops early ends with the request's abort
 * or the SSR stream's lifetime limit.
 */
function inheritsResponseOwnership(
  ownership: MiddlewareResponseOwnership,
  body: ResponseBody,
): boolean {
  const ownedBody = ownership.response.body
  return body === ownedBody || ownedBody.locked
}

function disposeResponseOwnership(
  ownership: MiddlewareResponseOwnership,
  reason: unknown,
): void {
  const { response, sourceBody, streamResponse } = ownership
  streamResponse?.dispose(reason)
  if (!streamResponse || response.body !== sourceBody) {
    void response.body.cancel(reason).catch(() => {})
  }
}

function getOwnedResponse(
  ownership: MiddlewareResponseOwnership,
): HandlerCallbackResult {
  const { response, sourceBody, streamResponse } = ownership
  if (!streamResponse) {
    return response
  }
  if (streamResponse.response === response && response.body === sourceBody) {
    return streamResponse
  }
  if (response.body === sourceBody) {
    return { ...streamResponse, response }
  }
  return {
    ...streamResponse,
    response,
    dispose(reason): undefined {
      disposeResponseOwnership(ownership, reason)
    },
  }
}

function createLateResponseDisposer(signal: AbortSignal) {
  return (result: TODO) => disposeResponseResult(result, signal.reason)
}

/**
 * Compose middleware around a terminal response handler. With no middleware
 * the terminal runs directly.
 */
async function executeMiddleware(
  middlewares: Array<TODO>,
  terminal: TODO,
  ctx: PipelineContext,
  signal: AbortSignal,
  event: StartEvent,
  terminalNext?: TODO,
): Promise<HandlerCallbackResult> {
  let index = -1
  let responseOwnership: MiddlewareResponseOwnership | undefined
  // Invocations form one chain: invocation `d` runs middleware `d` and calls
  // next() at most once; the pipeline itself is depth -1. Once an invocation
  // returns, a result of next() still pending below it is abandoned: it must
  // not replace or cancel the response that invocation chose (for example the
  // winner of a `Promise.race`). A caller at depth `d` is therefore abandoned
  // when `returnedDepth <= d`, where this is the shallowest returned depth.
  let returnedDepth = Infinity
  const disposeAbandonedResult = createLateResponseDisposer(signal)

  const adoptResponse = (
    exposed: Response | undefined,
    streamResponse?: StreamSsrResponse,
  ) => {
    const current = responseOwnership
    // Read the body once: the getter can allocate a stream for a response
    // that has not exposed one yet.
    const body = exposed instanceof Response ? exposed.body : null
    // `exposed` is a Response with this body whenever `body` is set.
    const response = exposed as ResponseWithBody
    if (streamResponse && !body && streamResponse !== current?.streamResponse) {
      streamResponse.dispose('Response body dropped by Start reconciliation')
    }
    if (current && current.response === exposed) {
      current.streamResponse ??= streamResponse
    } else if (current && body && inheritsResponseOwnership(current, body)) {
      // A wrapper around the same body stream carries the same encoded bytes,
      // so it keeps the transport requirements that decode them.
      if (body === current.response.body) {
        transferResponseProtocol(current.response, response)
      }
      current.response = response
      current.streamResponse ??= streamResponse
    } else {
      if (current) {
        responseOwnership = undefined
        disposeResponseOwnership(current, 'middleware response replaced')
      }
      responseOwnership = body
        ? { response, sourceBody: body, streamResponse }
        : undefined
    }
    ctx.response = exposed
  }

  const disposeCurrentBody = (reason: string) => {
    const current = responseOwnership
    responseOwnership = undefined
    if (current) {
      disposeResponseOwnership(current, reason)
    }
  }

  const setResponse = (response: TODO, caller: number) => {
    // The owned response is already adopted; only helper state can still
    // change it.
    const owned =
      response !== undefined && response === responseOwnership?.response
    const ssrResponse = !owned && isSsrResponse(response) ? response : undefined
    const exposed: Response | undefined = ssrResponse
      ? ssrResponse.response
      : response

    if (returnedDepth <= caller) {
      if (exposed !== ctx.response) {
        disposeResponseResult(response, 'late middleware response')
      }
      return
    }
    if (!owned) {
      // Dispose a replaced body before reading helper state: cancellation and
      // SSR cleanup callbacks may set headers on the response that replaces it.
      adoptResponse(
        exposed,
        ssrResponse?.serverSsrCleanup === 'stream' ? ssrResponse : undefined,
      )
    }
    if (exposed instanceof Response) {
      const reconciled = reconcileResponse(exposed, event, disposeCurrentBody)
      if (reconciled !== exposed) {
        adoptRebuilt(exposed, reconciled)
      }
    }
  }

  // Start rebuilds the owned response around its body, or without a body when
  // the response cannot have one. A rebuilt body takes over ownership without
  // comparing streams: a wrapped global `Response` copies it into a new one.
  const adoptRebuilt = (exposed: Response, rebuilt: Response) => {
    const current = responseOwnership
    if (current?.response === exposed && rebuilt.body) {
      current.response = rebuilt as ResponseWithBody
      ctx.response = rebuilt
    } else {
      adoptResponse(rebuilt)
    }
  }

  let nextPromise: Promise<TODO> | undefined

  function next(nextCtx?: TODO): Promise<TODO> {
    // Only the deepest started invocation can call next().
    const result = runNext(index, nextCtx)
    nextPromise = result
    return result
  }

  async function runNext(caller: number, nextCtx?: TODO): Promise<TODO> {
    signal.throwIfAborted()

    // Merge context if provided using safeObjectMerge for prototype pollution prevention
    if (nextCtx) {
      if (nextCtx.context) {
        ctx.context = safeObjectMerge(ctx.context, nextCtx.context)
      }
      // Copy own properties except context (Object.keys returns only own
      // enumerable properties). An indexed loop avoids the iterator protocol.
      const keys = Object.keys(nextCtx)
      // eslint-disable-next-line @typescript-eslint/prefer-for-of
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!
        if (key === 'response') {
          setResponse(nextCtx.response, caller)
        } else if (key !== 'context') {
          ctx[key] = nextCtx[key]
        }
      }
    }

    const depth = ++index
    const isTerminal = depth === middlewares.length
    const middleware =
      depth < middlewares.length
        ? middlewares[depth]
        : isTerminal
          ? terminal
          : undefined
    const middlewareNext = isTerminal && terminalNext ? terminalNext : next
    if (!middleware) {
      return ctx
    }

    let result: TODO
    try {
      const pending = middleware({ ...ctx, next: middlewareNext })
      // A directly returned next() promise already propagates request aborts.
      if (nextPromise && pending === nextPromise) {
        nextPromise = undefined
        result = await pending
        signal.throwIfAborted()
      } else if (!isPromise(pending)) {
        result = pending
        signal.throwIfAborted()
      } else {
        result = await waitForRequest(
          pending,
          signal,
          disposeAbandonedResult,
          disposeAbandonedResult,
        )
      }
    } catch (err) {
      if (depth < returnedDepth) {
        returnedDepth = depth
      }
      if (returnedDepth > caller) {
        // Middleware can replace next()'s shared response before throwing.
        // Track that body for cleanup without rebuilding a body it may have
        // already locked, consumed, or transferred.
        adoptResponse(ctx.response)
      }
      if (signal.aborted) {
        if (result !== undefined) {
          disposeAbandonedResult(result)
        }
        if (err !== signal.reason) {
          disposeAbandonedResult(err)
        }
        throw signal.reason
      }
      if (err instanceof Response) {
        // A thrown Response replies to the request. For a server function
        // call, the client rejects the call with it.
        setResponse(
          ctx.handlerType === 'serverFn' ? toThrownServerFnResponse(err) : err,
          caller,
        )
        return ctx
      }
      throw err
    }
    if (depth < returnedDepth) {
      returnedDepth = depth
    }

    if (isTerminal && terminalNext && !result) {
      throwRouteHandlerError()
    }

    if (isTerminal && !terminalNext && result instanceof DeferredResponse) {
      if (returnedDepth > caller) {
        // Cleanup may write response helpers. Construct only after it has run,
        // then publish without rechecking headers that no user has received.
        adoptResponse(undefined)
        adoptResponse(result.createResponse(event))
      }
      return ctx
    }

    if (result && result !== ctx) {
      const response = getResponseFromResult(result)
      // Select the replacement before reconciling: middleware may already
      // have transferred or piped the previous response's body.
      if (response !== undefined) {
        // Middleware can assign next()'s shared response and then return
        // another one, such as a 304 after transforming the body. Track the
        // assigned body first, so the replacement disposes it, without
        // rebuilding a body it may have already locked or consumed.
        if (
          ctx.response !== responseOwnership?.response &&
          ctx.response !== response &&
          returnedDepth > caller
        ) {
          adoptResponse(ctx.response)
        }
        setResponse(response, caller)
      } else {
        setResponse(ctx.response, caller)
      }
      if (
        returnedDepth > caller &&
        response !== result &&
        result.context &&
        result.context !== ctx.context
      ) {
        ctx.context = safeObjectMerge(ctx.context, result.context)
      }
    } else {
      setResponse(ctx.response, caller)
    }

    return ctx
  }

  try {
    await runNext(-1)
    let response = ctx.response
    if (!response) {
      throwRouteHandlerError()
    }
    if (signal.aborted) {
      throw signal.reason
    }
    returnedDepth = -1
    // Middleware can change protocol headers directly on a server-function
    // reply, the only response that has them. Restore them once, as the reply
    // leaves the pipeline; without middleware only Start has handled it.
    if (middlewares.length && ctx.handlerType === 'serverFn') {
      const restored = restoreResponseProtocol(response, event)
      if (restored !== response) {
        adoptRebuilt(response, restored)
        response = restored
      }
    }
    return responseOwnership ? getOwnedResponse(responseOwnership) : response
  } catch (err) {
    returnedDepth = -1
    if (responseOwnership) {
      disposeResponseOwnership(
        responseOwnership,
        signal.aborted ? signal.reason : err,
      )
    }
    throw err
  }
}

/**
 * Creates the TanStack Start request handler.
 *
 * @example Backwards-compatible usage (handler callback only):
 * ```ts
 * export default createStartHandler(defaultStreamHandler)
 * ```
 *
 * @example With CDN URL rewriting:
 * ```ts
 * export default createStartHandler({
 *   handler: defaultStreamHandler,
 *   transformAssets: 'https://cdn.example.com',
 * })
 * ```
 *
 * @example With per-request URL rewriting:
 * ```ts
 * export default createStartHandler({
 *   handler: defaultStreamHandler,
 *   transformAssets: {
 *     transform: ({ url }) => {
 *       const cdnBase = getRequest().headers.get('x-cdn-base') || ''
 *       return { href: `${cdnBase}${url}` }
 *     },
 *     cache: false,
 *   },
 * })
 * ```
 */
export function createStartHandler<TRegister = Register>(
  cbOrOptions:
    | HandlerCallback<AnyRouter>
    | CreateStartHandlerOptions<TRegister>,
): RequestHandler<TRegister> {
  const {
    handler: cb,
    ssr,
    ...handlerOptions
  } = typeof cbOrOptions === 'function' ? { handler: cbOrOptions } : cbOrOptions
  const finalManifestResolver = createFinalManifestResolver({
    ...handlerOptions,
    cacheCreateTransform: process.env.TSS_DEV_SERVER !== 'true',
  })
  const resolveManifestForRequest =
    process.env.TSS_DEV_SERVER === 'true'
      ? finalManifestResolver.resolveUncached
      : finalManifestResolver.resolveCached

  if (process.env.TSS_DEV_SERVER !== 'true') {
    finalManifestResolver.warmup({
      getBaseManifest: () => getBaseManifest(undefined),
    })
  }

  const startRequestResolver = async (
    request: Request,
    requestOpts: RequestOptions<Register> | undefined,
    event: StartEvent,
  ): Promise<Response> => {
    const signal = request.signal
    let router: AnyRouter | undefined
    let cleanupOwner: 'handler' | 'stream' | 'done' = 'handler'
    let response: Response | undefined

    try {
      signal.throwIfAborted()
      // The Start event already parsed and validated the request URL; reuse
      // it instead of re-parsing. The memoized URL must not be mutated.
      const requestUrl = event.requestUrl
      let url = requestUrl
      const pathname = url.pathname
      // Plain RPC paths need no routing normalization. Their payload is read
      // from the original query; normalize only if they later request a router.
      if (
        !SERVER_FN_BASE ||
        !pathname.startsWith(SERVER_FN_BASE) ||
        pathname.includes('%') ||
        pathname.startsWith('//')
      ) {
        const normalized = getNormalizedURL(requestUrl)
        url = normalized.url
        if (normalized.handledProtocolRelativeURL) {
          return finalizeResponse(Response.redirect(url, 308), event)
        }
      }

      const pendingEntries = getEntries()
      const entries = isPromise(pendingEntries)
        ? await waitForRequest(pendingEntries, signal)
        : pendingEntries
      const isServerFnRequest =
        !!SERVER_FN_BASE && url.pathname.startsWith(SERVER_FN_BASE)
      const startInstance = entries.startEntry.startInstance
      let startOptions: AnyStartInstanceOptions
      if (startInstance) {
        const pendingStartOptions = startInstance.getOptions()
        startOptions = isPromise(pendingStartOptions)
          ? await waitForRequest(pendingStartOptions, signal)
          : pendingStartOptions
        signal.throwIfAborted()
      } else {
        startOptions = {} as AnyStartInstanceOptions
      }

      const { hasPluginAdapters, pluginSerializationAdapters } =
        entries.pluginAdapters

      const serializationAdapters = [
        ...(startOptions.serializationAdapters || []),
        ...(hasPluginAdapters ? pluginSerializationAdapters : []),
        ServerFunctionSerializationAdapter,
      ]

      const requestStartOptions = {
        ...startOptions,
        requestMiddleware: startInstance
          ? startOptions.requestMiddleware
          : isServerFnRequest
            ? [defaultCsrfMiddleware]
            : undefined,
        serializationAdapters,
      }

      const requestMiddleware = requestStartOptions.requestMiddleware
      let executedRequestMiddlewares: Set<TODO> | undefined
      let flattenedRequestMiddlewares: ReturnType<typeof flattenMiddlewares> =
        []
      if (requestMiddleware?.length) {
        // Reuse the flattening set for request middleware deduplication.
        executedRequestMiddlewares = new Set()
        flattenedRequestMiddlewares = flattenMiddlewares(
          requestMiddleware,
          undefined,
          executedRequestMiddlewares,
        )
      }

      // Both lookup paths must see the outer result if the factory or
      // router.update() calls getRouterInstance() during initialization.
      let routerResult: Awaitable<AnyRouter> | undefined
      const getRouter = () => {
        if (routerResult) {
          return routerResult
        }

        const setupRouter = (requestRouter: AnyRouter) => {
          const routerUrl = url === requestUrl ? getNormalizedURL(url).url : url
          let isShell = IS_SHELL_ENV
          if (IS_PRERENDERING && !isShell) {
            isShell = request.headers.get(HEADERS.TSS_SHELL) === 'true'
          }

          const history = createServerHistory(
            routerUrl.pathname + routerUrl.search + routerUrl.hash,
          )

          requestRouter.update({
            history,
            isShell,
            isPrerendering: IS_PRERENDERING,
            origin: requestRouter.options.origin ?? routerUrl.origin,
            // Start-owned options that RouterConstructorOptions omits.
            ...{
              defaultSsr: requestStartOptions.defaultSsr,
              serializationAdapters: requestRouter.options.serializationAdapters
                ?.length
                ? [
                    ...requestStartOptions.serializationAdapters,
                    ...requestRouter.options.serializationAdapters,
                  ]
                : requestStartOptions.serializationAdapters,
            },
            basepath: ROUTER_BASEPATH,
          })

          router = requestRouter
          return requestRouter
        }

        try {
          signal.throwIfAborted()
          const pendingRouter = entries.routerEntry.getRouter()
          routerResult = isPromise(pendingRouter)
            ? waitForRequest(pendingRouter, signal).then(setupRouter)
            : setupRouter(pendingRouter)
        } catch (error) {
          // Reuse synchronous failures just like rejected async factories.
          routerResult = Promise.reject(error)
        }
        return routerResult
      }

      const handlerType = isServerFnRequest
        ? ('serverFn' as const)
        : ('router' as const)
      const startContext = {
        // Only public getRouterInstance() reads need a stable server promise.
        getRouter: () => (routerResult = Promise.resolve(getRouter())),
        startOptions: requestStartOptions,
        request,
        executedRequestMiddlewares,
        handlerType,
      }
      let terminal: (
        ctx: PipelineContext,
      ) => Promise<HandlerCallbackResult | DeferredResponse>

      if (isServerFnRequest) {
        if (
          process.env.NODE_ENV !== 'production' &&
          process.env.TSS_DISABLE_CSRF_MIDDLEWARE_WARNING !== 'true' &&
          !hasCsrfMiddleware(flattenedRequestMiddlewares)
        ) {
          warnMissingCsrfMiddlewareOnce()
        }

        const serverFnId = url.pathname
          .slice(SERVER_FN_BASE.length)
          .split('/')[0]

        if (!serverFnId) {
          throw new Error('Invalid server action param for serverFnId')
        }

        terminal = ({ context }) =>
          runWithStartContext(
            { ...startContext, contextAfterGlobalMiddlewares: context },
            () =>
              handleServerAction({
                request,
                serverFnId,
              }),
          )
      } else {
        // Runs as the route pipeline's terminal, which waits on the request
        // signal and disposes a result that settles after an abort.
        const executeRouter = async (
          serverContext: TODO,
          matchedRoutes: ReadonlyArray<AnyRoute>,
          routerInstance: AnyRouter,
        ): Promise<SsrResponse> => {
          if (
            !/(^|,)\s*(\*\/\*|text\/html)/.test(
              request.headers.get('Accept') || '*/*',
            )
          ) {
            return normalizeSsrResponse(
              Response.json(
                { error: 'Only HTML requests are supported here' },
                { status: 406 },
              ),
            )
          }

          const pendingManifest = resolveManifestForRequest({
            request,
            requestInlineCss: requestOpts?.inlineCss,
            getBaseManifest: () => getBaseManifest(matchedRoutes),
          })
          const manifest = isPromise(pendingManifest)
            ? await waitForRequest(pendingManifest, signal)
            : pendingManifest

          // Middleware may have returned a fallback while the manifest was pending.
          if (cleanupOwner !== 'handler') {
            throw new DOMException('Document request abandoned', 'AbortError')
          }

          const earlyHints = createEarlyHintsForRequest(requestOpts)

          earlyHints?.collectStatic({ manifest, matchedRoutes })

          // The request's stored context, not the resolver's template: RSC
          // adds request assets to it, so read them at call time.
          const storedStartContext = getStartContext({ throwIfNotFound: false })
          const documentSsr = attachRouterServerSsrUtils({
            router: routerInstance as StartRouter<TRegister>,
            request,
            streaming: requestOpts?.ssr?.streaming ?? ssr?.streaming,
            manifest,
            getRequestAssets: () => storedStartContext?.requestAssets,
          })

          // `additionalContext` is request-scoped and only read from router.options
          // during load; avoid a full router.update() and redundant location parse.
          routerInstance.options.additionalContext = { serverContext }
          await routerInstance.load({
            _document: documentSsr,
            _signal: signal,
            _skipLocationUpdate: true,
          })
          signal.throwIfAborted()

          if (routerInstance._serverResult?.type === 'redirect') {
            return normalizeSsrResponse(routerInstance._serverResult.redirect)
          }

          earlyHints?.collectDynamic(
            _getRenderedMatches(routerInstance.stores.matches.get()),
          )

          // Pass request-scoped assets to dehydrate for manifest injection
          await routerInstance.serverSsr!.dehydrate({
            requestAssets: storedStartContext?.requestAssets,
            signal,
          })
          signal.throwIfAborted()

          const responseHeaders = getSsrResponseHeaders(
            routerInstance,
            'text/html; charset=utf-8',
          )
          earlyHints?.appendResponseHeaders(responseHeaders)
          signal.throwIfAborted()
          return normalizeSsrResponse(
            await cb({
              request,
              router: routerInstance,
              responseHeaders,
            }),
          )
        }

        terminal = ({ context }) =>
          runWithStartContext(
            { ...startContext, contextAfterGlobalMiddlewares: context },
            () =>
              handleServerRoutes({
                getRouter,
                request,
                executeRouter,
                context,
                executedRequestMiddlewares,
                signal,
                event,
              }),
          )
      }

      // Global request middleware validators gate every request, server
      // function calls included, after all global middleware has run.
      terminal = withValidatedData(
        terminal,
        flattenedRequestMiddlewares.flatMap((m) => m.options.validator ?? []),
      )

      const middlewareCtx: PipelineContext = {
        request,
        pathname: url.pathname,
        handlerType,
        context: createNullProtoObject(requestOpts?.context),
      }
      let middlewareResponse: HandlerCallbackResult
      try {
        if (!isServerFnRequest && flattenedRequestMiddlewares.length === 0) {
          // An empty global pipeline has no additional middleware to run. The
          // route pipeline already reconciles responses, owns cleanup, and
          // waits on the request signal for every pending result. Only
          // server-function terminals can defer JSON construction.
          middlewareResponse = await (terminal(
            middlewareCtx,
          ) as Promise<HandlerCallbackResult>)
        } else {
          middlewareResponse = await executeMiddleware(
            flattenedRequestMiddlewares.map((d) => d.options.server),
            terminal,
            middlewareCtx,
            signal,
            event,
          )
        }
      } catch (error) {
        if (signal.aborted) {
          throw error
        }
        if (error instanceof Response) {
          middlewareResponse = reconcileResponse(error, event)
        } else if (!isServerFnRequest) {
          throw error
        } else {
          // Request middleware can throw before the server function runs.
          const disposeLate = createLateResponseDisposer(signal)
          middlewareResponse = await waitForRequest(
            runWithStartContext(
              {
                ...startContext,
                contextAfterGlobalMiddlewares: middlewareCtx.context,
              },
              () => createServerFnErrorResponse(error),
            ),
            signal,
            disposeLate,
            disposeLate,
          )
          middlewareResponse = reconcileResponse(middlewareResponse, event)
        }
      }

      let result: SsrResponse
      try {
        result = normalizeSsrResponse(middlewareResponse)
        if (isRedirect(result.response)) {
          result = await handleRedirectResponse(
            result,
            getRouter,
            signal,
            isServerFnRequest &&
              request.headers.get('x-tsr-serverFn') === 'true',
            event,
          )
        }
        // Request middleware can read a HEAD body, for example to compute an
        // ETag, so it is stripped only when the response leaves the pipeline.
        if (request.method === 'HEAD' && result.response.body !== null) {
          const source = result.response
          result = stripSsrResponseBody(result, 'HEAD body stripped')
          transferResponseMetadata(source, result.response)
        }
      } catch (error) {
        disposeResponseResult(
          middlewareResponse,
          signal.aborted ? signal.reason : error,
        )
        throw error
      }
      bindSsrResponseToRequest(router, result, signal)
      signal.throwIfAborted()
      if (result.serverSsrCleanup === 'stream') {
        cleanupOwner = 'stream'
      }
      response = result.response
    } finally {
      if (cleanupOwner === 'handler') {
        cleanupOwner = 'done'
        // Stream disposal already publishes its cleanup writes at the pipeline
        // boundary. Only live eager SSR state can still add response helpers.
        if (router?.serverSsr) {
          router.serverSsr.cleanup()
          if (response) {
            response = finalizeResponse(response, event)
          }
        }
      }
      // The router stays memoized: a streamed Suspense boundary or a late
      // server function may still ask for this request's router.
    }
    return response
  }

  return withStartRequest(startRequestResolver)
}

const relativeRedirectProtocols = new Set<string>()
const SERIALIZED_REDIRECT_HEADERS: ReadonlyMap<string, string | null> = new Map(
  [
    ['content-type', 'application/json'],
    ['location', null],
    [X_TSS_RAW_RESPONSE, null],
    [X_TSS_SERIALIZED, null],
  ],
)

async function handleRedirectResponse(
  ssrResponse: SsrResponse,
  getRouter: RouterEntry['getRouter'],
  signal: AbortSignal,
  serializeRedirect: boolean,
  event: StartEvent,
): Promise<SsrResponse> {
  signal.throwIfAborted()
  const redirect = ssrResponse.response
  if (!isRedirect(redirect)) {
    return ssrResponse
  }

  const opts = redirect.options
  const href = redirect.headers.get('Location') || opts.href
  if (
    !href &&
    opts.to &&
    typeof opts.to === 'string' &&
    !opts.to.startsWith('/')
  ) {
    throw new Error(
      `Server side redirects must use absolute paths via the 'href' or 'to' options. The redirect() method's "to" property accepts an internal path only. Use the "href" property to provide an external URL. Received: ${JSON.stringify(opts)}`,
    )
  }

  if (
    !href &&
    ['params', 'search', 'hash'].some(
      (d) => typeof (opts as TODO)[d] === 'function',
    )
  ) {
    throw new Error(
      `Server side redirects must use static search, params, and hash values and do not support functional values. Received functional values for: ${Object.keys(
        opts,
      )
        .filter((d) => typeof (opts as TODO)[d] === 'function')
        .map((d) => `"${d}"`)
        .join(', ')}`,
    )
  }

  signal.throwIfAborted()
  // Unambiguous relative hrefs need no route resolution or protocol policy.
  // Every scheme falls back to the router to honor its custom allowlist.
  if (href && !isDangerousProtocol(href, relativeRedirectProtocols)) {
    opts.href = href
    redirect.headers.set('Location', href)
  } else {
    const pendingRouter = getRouter()
    const router = isPromise(pendingRouter)
      ? await pendingRouter
      : pendingRouter
    signal.throwIfAborted()
    // Resolves `redirect` in place.
    router.resolveRedirect(redirect)
  }

  if (serializeRedirect) {
    const redirectOptions = { ...(opts as TODO) }
    delete redirectOptions.headers
    redirectOptions.isSerializedRedirect = true
    const responseHeaders = new Headers(redirect.headers)
    responseHeaders.set('content-type', 'application/json')
    // The client follows the href in this JSON envelope. An HTTP Location
    // would let fetch follow it first if a response helper selected 3xx.
    responseHeaders.delete('location')
    responseHeaders.delete(X_TSS_RAW_RESPONSE)
    responseHeaders.delete(X_TSS_SERIALIZED)
    // A caller-supplied toJSON can return undefined despite the library type.
    const body = JSON.stringify(redirectOptions) as string | undefined
    if (body === undefined) {
      throw new TypeError('Value is not JSON serializable')
    }
    // Both serialization and disposal can write helpers. Construct the envelope
    // afterward with its final state instead of reconciling a temporary response.
    disposeSsrResponse(ssrResponse, 'redirect response replaced')
    return {
      response: createFinalizedResponse(
        body,
        responseHeaders,
        SERIALIZED_REDIRECT_HEADERS,
        event,
      ),
      serverSsrCleanup: 'none',
    }
  }

  ssrResponse.response = finalizeResponse(redirect, event)
  return ssrResponse
}

function withParsedParams(
  handler: RouteMethodHandlerFn<any, AnyRoute, any, any, any, any, any>,
  matchedRoutes: ReadonlyArray<AnyRoute>,
): TODO {
  if (
    !matchedRoutes.some(
      (route) => route.options.params?.parse ?? route.options.parseParams,
    )
  ) {
    return handler
  }

  return (ctx: TODO) => {
    // Parse inside the pipeline so middleware can catch errors. Keep the raw
    // params for app-router validation when the handler defers to rendering.
    const params = Object.assign(Object.create(null), ctx.params)
    for (const route of matchedRoutes) {
      const parse = route.options.params?.parse ?? route.options.parseParams
      if (parse) {
        Object.assign(params, parse(params))
      }
    }
    return handler({ ...ctx, params })
  }
}

const requestSlots = ['path', 'query', 'headers', 'body'] as const

/**
 * Validate request slots before the handler runs and pass the result as
 * `ctx.data`. Runs after middleware, so auth rejects before validation does.
 * Each schema in a slot must pass; object outputs are shallow-merged and
 * must agree on shared keys.
 */
function withValidatedData(
  handler: TODO,
  validators: Array<RequestValidatorSlots>,
): TODO {
  if (!validators.length) return handler

  return async (ctx: TODO) => {
    const data: Record<string, unknown> = {}
    const issues: Array<{ slot: string; issues: ReadonlyArray<unknown> }> = []

    for (const slot of requestSlots) {
      const schemas = validators.flatMap((v) => v[slot] ?? [])
      if (!schemas.length) continue
      const raw = await readRequestSlot(slot, ctx)
      for (const schema of schemas) {
        const result = await schema['~standard'].validate(raw)
        if (result.issues) {
          issues.push({ slot, issues: result.issues })
          continue
        }
        const prev = data[slot]
        const value = result.value
        if (prev === undefined) {
          data[slot] = value
          continue
        }
        const merge = isPlainObject(prev) && isPlainObject(value)
        // Validators of one slot must agree on every key they share. Any
        // precedence order would let a schema that passes raw input through
        // replace a value another schema transformed or rejected, so a
        // disagreement is a configuration error, not something to resolve.
        const conflict = merge
          ? Object.keys(value).find(
              (key) => key in prev && !deepEqual(prev[key], value[key]),
            )
          : !deepEqual(prev, value) && slot
        if (conflict) {
          throw new Error(
            process.env.NODE_ENV !== 'production'
              ? `Request validators disagree on "${slot}" output${merge ? ` key "${conflict}"` : ''}. Every validator for a slot must produce the same value for keys they share.`
              : 'Request validator conflict',
          )
        }
        if (merge) {
          data[slot] = { ...prev, ...value }
        }
      }
    }

    if (issues.length) {
      return Response.json(
        { message: 'Invalid request', issues },
        { status: 400 },
      )
    }
    return handler({ ...ctx, data })
  }
}

async function readRequestSlot(
  slot: (typeof requestSlots)[number],
  ctx: { request: Request; params: Record<string, unknown> },
): Promise<unknown> {
  switch (slot) {
    case 'path':
      return ctx.params
    case 'headers':
      return Object.fromEntries(ctx.request.headers)
    case 'query': {
      const query: Record<string, string | Array<string>> = {}
      const searchParams = new URL(ctx.request.url).searchParams
      for (const key of searchParams.keys()) {
        const values = searchParams.getAll(key)
        query[key] = values.length > 1 ? values : values[0]!
      }
      return query
    }
    case 'body': {
      // Clone so the handler can still read the body itself.
      const text = await ctx.request.clone().text()
      if (!text) return undefined
      try {
        return JSON.parse(text)
      } catch {
        return text
      }
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function handleServerRoutes({
  getRouter,
  request,
  executeRouter,
  context,
  executedRequestMiddlewares,
  signal,
  event,
}: {
  getRouter: RouterEntry['getRouter']
  request: Request
  executeRouter: (
    serverContext: any,
    matchedRoutes: ReadonlyArray<AnyRoute>,
    router: AnyRouter,
  ) => Promise<SsrResponse>
  context: any
  executedRequestMiddlewares: Set<AnyRequestMiddleware> | undefined
  signal: AbortSignal
  event: StartEvent
}): Promise<SsrResponse> {
  const pendingRouter = getRouter()
  const router = isPromise(pendingRouter) ? await pendingRouter : pendingRouter
  const { pathname } = router.latestLocation
  // this will perform a fuzzy match, however for server routes we need an exact match
  // if the route is not an exact match, executeRouter will handle rendering the app router
  // The cached match avoids another route-tree traversal during the app router render.
  const [matchedRoutes, rawParams, foundRoute] =
    router.getMatchedRoutes(pathname)

  const isExactMatch = foundRoute && rawParams['**'] === undefined

  // Collect and dedupe route middlewares
  const routeMiddlewares: Array<AnyMiddlewareServerFn> = []
  let terminalHandler: TODO = (ctx: TODO) =>
    executeRouter(ctx.context, matchedRoutes, router)
  let terminalNext: TODO
  let validatorsEnforced = false
  // Slot validators from every request middleware in the route chain, then
  // the method's own. All of them must pass (intersection).
  const validators: Array<RequestValidatorSlots> = []

  // Collect middleware from matched routes, filtering out those already executed
  // in the request phase
  for (const route of matchedRoutes) {
    const serverMiddleware = route.options.server?.middleware as
      | Array<AnyRequestMiddleware>
      | undefined
    if (serverMiddleware) {
      const flattened = flattenMiddlewares(serverMiddleware)
      for (const m of flattened) {
        if (!executedRequestMiddlewares?.has(m)) {
          routeMiddlewares.push(m.options.server)
        }
        if (m.options.validator) validators.push(m.options.validator)
      }
    }
  }

  // Add handler middleware if exact match
  const server = foundRoute?.options.server
  if (server?.handlers && isExactMatch) {
    const handlers =
      typeof server.handlers === 'function'
        ? server.handlers({ createHandlers: (d: any) => d })
        : server.handlers

    const requestMethod = request.method.toUpperCase() as RouteMethod
    // Per RFC 9110 §9.3.2, HEAD must return the same header fields as GET.
    // Priority for HEAD: explicit HEAD handler → GET → ANY (last resort).
    const handler =
      requestMethod === 'HEAD'
        ? (handlers['HEAD'] ?? handlers['GET'] ?? handlers['ANY'])
        : (handlers[requestMethod] ?? handlers['ANY'])
    if (handler) {
      const mayDefer = !!foundRoute.options.component

      if (typeof handler !== 'function') {
        if (handler.middleware?.length) {
          const handlerMiddlewares = flattenMiddlewares(handler.middleware)
          for (const m of handlerMiddlewares) {
            routeMiddlewares.push(m.options.server)
            if (m.options.validator) validators.push(m.options.validator)
          }
        }
        if (handler.validator) validators.push(handler.validator)
      }
      const routeHandler =
        typeof handler === 'function' ? handler : handler.handler
      if (routeHandler) {
        const parsedHandler = withParsedParams(
          withValidatedData(routeHandler, validators),
          matchedRoutes,
        )
        validatorsEnforced = true
        if (!mayDefer) {
          terminalHandler = parsedHandler
          terminalNext = throwIfMayNotDefer
        } else {
          routeMiddlewares.push(parsedHandler)
        }
      }
    }
  }

  // Without a method handler (page render, unmatched method) the route's
  // middleware validators still gate the request before rendering.
  if (!validatorsEnforced) {
    terminalHandler = withValidatedData(terminalHandler, validators)
  }

  const response = await executeMiddleware(
    routeMiddlewares,
    terminalHandler,
    {
      request,
      context,
      params: rawParams,
      pathname,
      handlerType: 'router',
    },
    signal,
    event,
    terminalNext,
  )

  return normalizeSsrResponse(response)
}
