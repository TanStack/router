import { isbot } from 'isbot'
import type { AnyRouter, RegisteredRouter } from '../router'
import type { AnyRouteMatch, MakeRouteMatchFromRoute } from '../Matches'
import type {
  AnyRoute,
  BeforeLoadContextParameter,
  InferAllParams,
} from '../route'
import type { ParseRoute } from '../routeInfo'
import type { Awaitable, PartialMergeAllObject } from '../utils'

/** @experimental */
export interface SsrStreamingConfig {
  /** Allow an early shell (`true`) or wait for the framework render (`false`). */
  render: boolean
}

type StreamingMatchFields<TMatch> = {
  readonly [K in keyof TMatch as Exclude<
    K,
    | 'context'
    | 'search'
    | 'params'
    | 'loaderDeps'
    | '_strictSearch'
    | '_strictParams'
  >]: K extends 'staticData' ? Readonly<TMatch[K]> : TMatch[K]
}

type IncompleteMatch =
  | { readonly status: Exclude<AnyRouteMatch['status'], 'success'> }
  | { readonly ssr: false }
  | { readonly _notFound: true }

type IncompleteContext<T extends AnyRoute['types']> = PartialMergeAllObject<
  | BeforeLoadContextParameter<
      T['parentRoute'],
      T['routerContext'],
      T['routeContextFn']
    >
  | T['allContext']
>

// Descendants can override a shared parameter, but their own keys may be raw.
type StreamingParams<
  T extends AnyRoute,
  TBranch = InferAllParams<ParseRoute<T>>,
> = Readonly<Pick<TBranch, keyof T['types']['allParams'] & keyof TBranch>>

// A root not-found can have success status without completing beforeLoad.
type StreamingMatch<T extends AnyRoute> = T extends AnyRoute
  ? StreamingMatchFields<MakeRouteMatchFromRoute<T>> &
      (
        | {
            readonly status: 'success'
            readonly ssr: true | 'data-only'
            readonly _notFound?: false
            readonly context: Readonly<T['types']['allContext']>
            readonly params: StreamingParams<T>
            readonly search: Readonly<T['types']['fullSearchSchema']>
            readonly loaderDeps: T['types']['loaderDeps']
          }
        | (IncompleteMatch & {
            readonly context: Readonly<IncompleteContext<T['types']>>
            // Failed validation leaves the incoming values on the boundary.
            readonly params: Readonly<Record<string, unknown>>
            readonly search: Readonly<Record<string, unknown>>
            readonly loaderDeps: unknown
          })
      )
  : never

export type SsrStreamingMatch<TRouter extends AnyRouter> = StreamingMatch<
  ParseRoute<TRouter['routeTree']>
>

/**
 * Evaluated after loaders and redirects, before head. Return undefined for bot detection.
 * @experimental
 */
export type SsrStreamingOption<TRouter extends AnyRouter = RegisteredRouter> =
  | SsrStreamingConfig
  | ((ctx: {
      request: Request
      matches: ReadonlyArray<SsrStreamingMatch<TRouter>>
    }) => Awaitable<SsrStreamingConfig | undefined>)

export function defaultStreaming(request: Request) {
  return !isbot(request.headers.get('User-Agent'))
}

/** @private Direct renderers can be used without a request handler. */
export function shouldStreamRender(router: AnyRouter, request: Request) {
  const ssr = router.serverSsr
  return ssr?._resolveStreaming
    ? ssr.shouldStream('render')
    : defaultStreaming(request)
}
