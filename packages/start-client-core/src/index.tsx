/** @internal */
export type { JsonResponse } from '@tanstack/router-core/ssr/client'

/** @internal */
export {
  defaultSerovalDeserializerPlugins,
  hydrate,
  json,
  mergeHeaders,
} from '@tanstack/router-core/ssr/client'

/** @internal */
export { RawStream } from '@tanstack/router-core'
/** @internal */
export type { OnRawStreamCallback } from '@tanstack/router-core'

export {
  createIsomorphicFn,
  createServerOnlyFn,
  createClientOnlyFn,
  type IsomorphicFn,
  type ServerOnlyFn,
  type ClientOnlyFn,
  type IsomorphicFnBase,
} from '@tanstack/start-fn-stubs'
export { createServerFn } from './createServerFn'
export {
  createMiddleware,
  type IntersectAllValidatorInputs,
  type IntersectAllValidatorOutputs,
  type FunctionMiddlewareServerFn,
  type AnyFunctionMiddleware,
  type FunctionMiddlewareOptions,
  type FunctionMiddlewareWithTypes,
  type FunctionMiddlewareValidator,
  type FunctionMiddlewareServer,
  type FunctionMiddlewareAfterClient,
  type FunctionMiddlewareAfterServer,
  type FunctionMiddleware,
  type FunctionMiddlewareAfterMiddleware,
  type FunctionMiddlewareClientFnOptions,
  type FunctionMiddlewareClientFnResult,
  type FunctionMiddlewareClientNextFn,
  type FunctionClientResultWithContext,
  type AssignAllClientContextBeforeNext,
  type AssignAllMiddleware,
  type FunctionMiddlewareAfterValidator,
  type FunctionMiddlewareClientFn,
  type FunctionMiddlewareServerFnResult,
  type FunctionMiddlewareClient,
  type FunctionMiddlewareServerFnOptions,
  type FunctionMiddlewareServerNextFn,
  type FunctionServerResultWithContext,
  type AnyRequestMiddleware,
  type RequestMiddlewareWithTypes,
  type RequestMiddlewareServer,
  type RequestMiddlewareAfterServer,
  type RequestMiddleware,
  type RequestMiddlewareAfterMiddleware,
  type RequestServerFn,
  type RequestMiddlewareServerFnResult,
  type RequestServerOptions,
  type RequestServerNextFn,
  type RequestServerNextFnOptions,
  type RequestServerResult,
} from './createMiddleware'
/** @internal */
export type { RequestMiddlewareOptions } from './createMiddleware'
export type {
  CustomFetch,
  Fetcher,
  FetcherBaseOptions,
  ServerFn,
  ServerFnCtx,
  ServerFnOptions,
  ServerFnStrict,
  ServerFnStrictInput,
  ServerFnStrictOutput,
  ServerFnBuilder,
  ServerFnBaseOptions,
  Method,
  OptionalFetcher,
  RequiredFetcher,
} from './createServerFn'
/** @internal */
export type {
  CompiledFetcherFnOptions,
  CompiledFetcherFn,
  RscStream,
  MiddlewareFn,
  ServerFnMiddlewareOptions,
  ServerFnMiddlewareResult,
  NextFn,
} from './createServerFn'
/** @internal */
export {
  execValidator,
  flattenMiddlewares,
  executeMiddleware,
} from './createServerFn'
export { createCsrfMiddleware } from './createCsrfMiddleware'
/** @internal */
export {
  csrfSymbol,
  getCsrfRequestValidationResult,
  isCsrfRequestAllowed,
} from './createCsrfMiddleware'
export type {
  CsrfMatcher,
  CsrfMiddlewareOptions,
  CsrfSecFetchSite,
} from './createCsrfMiddleware'

/** @internal */
export {
  TSS_FORMDATA_CONTEXT,
  TSS_SERVER_FUNCTION,
  TSS_CONTENT_TYPE_FRAMED,
  TSS_CONTENT_TYPE_FRAMED_VERSIONED,
  TSS_FRAMED_PROTOCOL_VERSION,
  FRAME_HEADER_SIZE,
  X_TSS_SERIALIZED,
  X_TSS_RAW_RESPONSE,
  X_TSS_CONTEXT,
} from './constants'
/** @internal */
export type { ClientFnMeta, ServerFnMeta } from './constants'

export type * from './serverRoute'

/** @internal */
export type * from './startEntry'

export { createStart } from './createStart'
export type { StartInstance, StartInstanceOptions } from './createStart'
/** @internal */
export type { AnyStartInstance, AnyStartInstanceOptions } from './createStart'
export type { Register } from '@tanstack/router-core'

/** @internal */
export { getRouterInstance } from './getRouterInstance'
/** @internal */
export {
  getDefaultSerovalPlugins,
  getSerovalPlugins,
} from './getDefaultSerovalPlugins'
/** @internal */
export { getGlobalStartContext } from './getGlobalStartContext'
/** @internal */
export { safeObjectMerge, createNullProtoObject } from './safeObjectMerge'
/** @internal */
export { trackPostProcessPromise } from './client-rpc/serverFnFetcher'
