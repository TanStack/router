import { isbot } from 'isbot'
import { invariant } from '../invariant'
import type { AnyRouter, RegisteredRouter, ServerSsr } from '../router'
import type { AnyRouteMatch, MakeRouteMatchUnion } from '../Matches'
import type { Awaitable } from '../utils'

/** @experimental */
export interface SsrStreamingConfig {
  /** Allow an early shell (`true`) or wait for the framework render (`false`). */
  render: boolean
}

type StreamingMatchFields<TMatch> = {
  readonly [K in keyof TMatch as Exclude<K, 'context'>]: K extends 'staticData' | 'search' | 'params'
    ? Readonly<TMatch[K]>
    : TMatch[K]
}

type IncompleteMatch =
  | { readonly status: Exclude<AnyRouteMatch['status'], 'success'> }
  | { readonly ssr: false }
  | { readonly _notFound: true }

// A root not-found can have success status without completing beforeLoad.
type StreamingMatch<T extends AnyRouteMatch> = T extends AnyRouteMatch
  ? StreamingMatchFields<T> & (
      | {
          readonly status: 'success'
          readonly ssr: true | 'data-only'
          readonly _notFound?: false
          readonly context: Readonly<T['context']>
        }
      | (IncompleteMatch & { readonly context: Readonly<Partial<T['context']>> })
    )
  : never

/**
 * Evaluated after loaders and redirects, before head. Return undefined for bot detection.
 * @experimental
 */
export type SsrStreamingOption<TRouter extends AnyRouter = RegisteredRouter> =
  | SsrStreamingConfig
  | ((ctx: {
      request: Request
      matches: ReadonlyArray<StreamingMatch<MakeRouteMatchUnion<TRouter>>>
    }) => Awaitable<SsrStreamingConfig | undefined>)

function defaultStreaming(request: Request) {
  return !isbot(request.headers.get('User-Agent'))
}

export function shouldStream(this: ServerSsr): boolean {
  const streaming = this._streaming
  if (streaming === undefined) {
    if (process.env.NODE_ENV !== 'production') {
      throw new Error('SSR streaming is not available until route loaders have finished.')
    }
    invariant()
  }
  if (typeof streaming === 'boolean') {
    return streaming
  }
  this._streaming = defaultStreaming(streaming)
  return this._streaming
}

/** @private Direct renderers can be used without a request handler. */
export function shouldStreamRender(router: AnyRouter, request: Request) {
  const ssr = router.serverSsr
  return ssr?._streaming === undefined
    ? defaultStreaming(request)
    : ssr.shouldStream('render')
}
