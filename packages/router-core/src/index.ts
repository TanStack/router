export * from './global'

export { defer } from './defer'
/** @internal */
export { TSR_DEFERRED_PROMISE } from './defer'
export type { DeferredPromiseState, DeferredPromise } from './defer'
/** @internal */
export { invariant } from './invariant'
/** @internal */
export { preloadWarning } from './link'
export type {
  IsRequiredParams,
  AddTrailingSlash,
  RemoveTrailingSlashes,
  AddLeadingSlash,
  RemoveLeadingSlashes,
  ActiveOptions,
  LinkOptionsProps,
  ResolveCurrentPath,
  ResolveParentPath,
  ResolveRelativePath,
  FindDescendantToPaths,
  InferDescendantToPaths,
  RelativeToPath,
  RelativeToParentPath,
  RelativeToCurrentPath,
  AbsoluteToPath,
  RelativeToPathAutoComplete,
  NavigateOptions,
  ToOptions,
  ToMaskOptions,
  ToSubOptions,
  ResolveRoute,
  SearchParamOptions,
  PathParamOptions,
  ToPathOption,
  LinkOptions,
  MakeOptionalPathParams,
  FromPathOption,
  MakeOptionalSearchParams,
  MaskOptions,
  ToSubOptionsProps,
  RequiredToOptions,
} from './link'

export type {
  RouteToPath,
  TrailingSlashOptionByRouter,
  ParseRoute,
  CodeRouteToPath,
  RouteIds,
  FullSearchSchema,
  FullSearchSchemaInput,
  AllParams,
  RouteById,
  AllContext,
  RoutePaths,
  RoutesById,
  RoutesByPath,
  AllLoaderData,
  RouteByPath,
} from './routeInfo'

export type {
  InferFileRouteTypes,
  FileRouteTypes,
  FileRoutesByPath,
  LazyRoute,
  LazyRouteOptions,
  CreateFileRoute,
} from './fileRoute'
/** @internal */
export type { CreateLazyFileRoute } from './fileRoute'

export type { ParsedLocation } from './location'
export type {
  Manifest,
  ServerManifest,
  ManifestRoute,
  ManifestRouteAssets,
  ServerManifestRoute,
  ManifestCssLink,
  ManifestInlineCss,
  ServerManifestInlineCss,
  InlineCssTemplate,
  ManifestScript,
  RouterManagedTag,
  RouterManagedTitleTag,
  RouterManagedMetaTag,
  RouterManagedScriptTag,
  RouterManagedLinkTag,
  RouterManagedStyleTag,
  AssetCrossOrigin,
  AssetCrossOriginConfig,
  ManifestAssetLink,
  ScriptFormat,
} from './manifest'
/** @internal */
export type { RouterManagedInlineCssTag } from './manifest'
/** @internal */
export {
  DEV_STYLES_ATTR,
  appendUniqueUserTags,
  createInlineCssStyleAsset,
  getAssetCrossOrigin,
  getManifestScriptFormat,
  getScriptPreloadAttrs,
  getStylesheetHref,
  resolveManifestAssetLink,
  resolveManifestCssLink,
} from './manifest'
export { isMatch } from './Matches'
/** @internal */
export {
  _getAssetMatches,
  _getRenderedMatches,
  _isRouteDeparting,
} from './load-client'
/** @internal */
export { composeSsrBodyScripts, getSsrBodyScriptParts } from './ssr/bodyScripts'
export type {
  AnyMatchAndValue,
  FindValueByIndex,
  FindValueByKey,
  CreateMatchAndValue,
  NextMatchAndValue,
  IsMatchKeyOf,
  IsMatchPath,
  IsMatchResult,
  IsMatchParse,
  IsMatch,
  RouteMatch,
  RouteMatchExtensions,
  MakeRouteMatchUnion,
  MakeRouteMatch,
  AnyRouteMatch,
  MakeRouteMatchFromRoute,
  MatchRouteOptions,
} from './Matches'
/** @internal */
export {
  joinPaths,
  cleanPath,
  trimPathLeft,
  trimPathRight,
  trimPath,
  removeTrailingSlash,
  exactPathTest,
  resolvePath,
  interpolatePath,
  getRouteSegments,
  hasMissingPathParams,
} from './path'
/** @internal */
export { encode, decode } from './qss'
export { rootRouteId } from './root'
export type { RootRouteId } from './root'

export { BaseRoute, BaseRouteApi, BaseRootRoute } from './route'
export type {
  AnyPathParams,
  SearchSchemaInput,
  AnyContext,
  RouteContext,
  RoutePathOptions,
  StaticDataRouteOption,
  SearchFilter,
  SearchMiddlewareContext,
  SearchMiddleware,
  ResolveId,
  InferFullSearchSchema,
  InferFullSearchSchemaInput,
  InferAllParams,
  InferAllContext,
  ErrorComponentProps,
  DefaultErrorBoundaryTypes,
  ErrorBoundaryTypes,
  NotFoundRouteProps,
  ResolveParams,
  ParseParamsFn,
  StringifyParamsFn,
  ParamsOptions,
  UpdatableStaticRouteOption,
  ContextReturnType,
  ContextAsyncReturnType,
  ResolveRouteContext,
  ResolveLoaderData,
  RoutePrefix,
  TrimPath,
  TrimPathLeft,
  TrimPathRight,
  ResolveFullSearchSchema,
  ResolveFullSearchSchemaInput,
  ResolveAllContext,
  BeforeLoadContextParameter,
  RouteContextParameter,
  ResolveAllParamsFromParent,
  AnyRoute,
  Route,
  RouteTypes,
  FullSearchSchemaOption,
  RemountDepsOptions,
  MakeRemountDepsOptionsUnion,
  ResolveFullPath,
  RouteOptions,
  FileBaseRouteOptions,
  BaseRouteOptions,
  UpdatableRouteOptions,
  LoaderStaleReloadMode,
  RouteLoaderFn,
  LoaderFnContext,
  ContextOptions,
  RouteContextOptions,
  SsrContextOptions,
  BeforeLoadContextOptions,
  RootRouteOptions,
  RootRouteOptionsExtensions,
  UpdatableRouteOptionsExtensions,
  RouteConstraints,
  RouteTypesById,
  RouteMask,
  RouteExtensions,
  RouteLazyFn,
  RouteAddChildrenFn,
  RouteAddFileChildrenFn,
  RouteAddFileTypesFn,
  ResolveOptionalParams,
  ResolveRequiredParams,
  RootRoute,
  FilebaseRouteOptionsInterface,
  RouteLoaderEntry,
} from './route'
/** @internal */
export type {
  PreloadableObj,
  RoutePathOptionsIntersection,
  MetaDescriptor,
  RouteLinkEntry,
  SearchValidator,
  AnySearchValidator,
  DefaultSearchValidator,
  ErrorRouteProps,
  ResolveSearchSchemaFnInput,
  ResolveSearchSchemaInput,
  ResolveSearchSchemaFn,
  ResolveSearchSchema,
  AnyRouteWithContext,
  RouteContextFn,
} from './route'
/** @internal */
export {
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from './stores'
export type {
  RouterBatchFn,
  RouterReadableStore,
  GetStoreConfig,
  RouterWritableStore,
} from './stores'
/** @internal */
export type { RouterStores } from './stores'
export { RouterCore, lazyFn, SearchParamError, PathParamError } from './router'
/** @internal */
export {
  defaultSerializeError,
  getLocationChangeInfo,
  getInitialRouterState,
  trailingSlashOptions,
} from './router'

export type {
  ViewTransitionOptions,
  TrailingSlashOption,
  Register,
  AnyRouter,
  RegisteredRouter,
  RouterState,
  BuildNextOptions,
  RouterEvent,
  ListenerFn,
  RouterEvents,
  MatchRoutesOpts,
  RouterOptionsExtensions,
  DefaultRemountDepsFn,
  PreloadRouteFn,
  MatchRouteFn,
  RouterContextOptions,
  RouterOptions,
  RouterConstructorOptions,
  UpdateFn,
  InvalidateFn,
  LoadFn,
  SubscribeFn,
  MatchRoutesFn,
  ClearCacheFn,
  CreateRouterFn,
  SSROption,
} from './router'
/** @internal */
export type {
  AnyRouterWithContext,
  RouterListener,
  ParseLocationFn,
  ControllablePromise,
  EmitFn,
  CommitLocationFn,
  GetMatchRoutesFn,
  StartTransitionFn,
  LoadRouteChunkFn,
} from './router'

export * from './config'

export type { NavigateFn, BuildLocationFn } from './RouterProvider'
/** @internal */
export type { MatchLocation, CommitLocationOptions } from './RouterProvider'

export { retainSearchParams, stripSearchParams } from './searchMiddleware'

export {
  defaultParseSearch,
  defaultStringifySearch,
  parseSearchWith,
  stringifySearchWith,
} from './searchParams'
export type { SearchSerializer, SearchParser } from './searchParams'

export type { OptionalStructuralSharing } from './structuralSharing'

export { DEFAULT_PROTOCOL_ALLOWLIST } from './utils'
/** @internal */
export {
  functionalUpdate,
  hasKeys,
  hasOwn,
  replaceEqualDeep,
  deepEqual,
  createControlledPromise,
  isPromise,
  isModuleNotFoundError,
  escapeHtml,
  getUrlScheme,
  isDangerousProtocol,
  buildDevStylesUrl,
} from './utils'
export type {
  NoInfer,
  PickAsRequired,
  PickOptional,
  Expand,
  DeepPartial,
  MakeDifferenceOptional,
  IsNonEmptyObject,
  Assign,
  IntersectAssign,
  Updater,
  NonNullableUpdater,
  ThrowOrOptional,
  ThrowConstraint,
  ExtractObjects,
  PartialMergeAllObject,
  MergeAllPrimitive,
  ExtractPrimitives,
  PartialMergeAll,
  Constrain,
  ConstrainLiteral,
  ValidateJSON,
  StrictOrFrom,
  LooseReturnType,
  LooseAsyncReturnType,
  Awaitable,
  UnionToIntersection,
} from './utils'
/** @internal */
export type {
  IsAny,
  PickRequired,
  WithoutEmpty,
  IsUnion,
  Timeout,
  StringLiteral,
  ControlledPromise,
  MergeAllObjects,
  MergeAll,
} from './utils'

export type {
  StandardSchemaValidatorProps,
  StandardSchemaValidator,
  AnyStandardSchemaValidator,
  StandardSchemaValidatorTypes,
  AnyStandardSchemaValidateSuccess,
  AnyStandardSchemaValidateFailure,
  AnyStandardSchemaValidateIssue,
  AnyStandardSchemaValidate,
  ValidatorObj,
  AnyValidatorObj,
  ValidatorAdapter,
  AnyValidatorAdapter,
  ValidatorFn,
  Validator,
  AnyValidator,
  AnySchema,
  DefaultValidator,
  ResolveSearchValidatorInputFn,
  ResolveSearchValidatorInput,
  ResolveValidatorOutputFn,
  ResolveValidatorOutput,
  ResolveValidatorInput,
  ResolveValidatorInputFn,
} from './validators'
/** @internal */
export type {
  AnyStandardSchemaValidateInput,
  AnyValidatorFn,
} from './validators'

export type {
  UseRouteContextBaseOptions,
  UseRouteContextOptions,
  UseRouteContextResult,
  ResolveUseRouteContext,
} from './useRouteContext'

export type { UseSearchResult, ResolveUseSearch } from './useSearch'

export type { UseParamsResult, ResolveUseParams } from './useParams'

export type { UseNavigateResult } from './useNavigate'

export type { UseLoaderDepsResult, ResolveUseLoaderDeps } from './useLoaderDeps'

export type { UseLoaderDataResult, ResolveUseLoaderData } from './useLoaderData'

export type {
  Redirect,
  RedirectOptions,
  RedirectOptionsRoute,
  RedirectFnRoute,
  AnyRedirect,
} from './redirect'
/** @internal */
export type { ResolvedRedirect } from './redirect'

export { redirect, isRedirect } from './redirect'
/** @internal */
export { isResolvedRedirect, parseRedirect } from './redirect'

export type { NotFoundError } from './not-found'
export { isNotFound, notFound } from './not-found'

/** @internal */
export {
  defaultGetScrollRestorationKey,
  getElementScrollRestorationEntry,
  storageKey,
  setupScrollRestoration,
} from './scroll-restoration'

export type {
  ScrollRestorationOptions,
  ScrollRestorationEntry,
} from './scroll-restoration'

export type {
  ValidateFromPath,
  InferFrom,
  InferTo,
  InferMaskTo,
  InferMaskFrom,
  ValidateNavigateOptions,
  ValidateRedirectOptions,
  InferSelected,
  InferShouldThrow,
  InferStrict,
} from './typePrimitives'
/** @internal */
export type {
  ValidateToPath,
  ValidateSearch,
  ValidateParams,
  ValidateNavigateOptionsArray,
  ValidateRedirectOptionsArray,
  ValidateId,
  ValidateUseSearchResult,
  ValidateUseParamsResult,
} from './typePrimitives'

export type {
  AnySerializationAdapter,
  SerializationAdapter,
  ValidateSerializableInput,
  SerializerExtensions,
  ValidateSerializable,
  RegisteredSerializableInput,
  SerializableExtensions,
  DefaultSerializable,
  Serializable,
  TSR_SERIALIZABLE,
  TsrSerializable,
  SerializationError,
} from './ssr/serializer/transformer'

export { createSerializationAdapter } from './ssr/serializer/transformer'
/** @internal */
export { makeSerovalPlugin } from './ssr/serializer/makeSerovalPlugin'

/** @internal */
export { RawStream } from './ssr/serializer/RawStream'
export type {
  RawStreamHint,
  RawStreamOptions,
} from './ssr/serializer/RawStream'
/** @internal */
export type { OnRawStreamCallback } from './ssr/serializer/RawStream'

export { composeRewrites } from './rewrite'
/** @internal */
export { executeRewriteInput } from './rewrite'
export type { LocationRewrite, LocationRewriteFunction } from './router'
