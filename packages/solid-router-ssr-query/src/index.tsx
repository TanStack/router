import { QueryClientProvider } from '@tanstack/solid-query'
import { setupCoreRouterSsrQueryIntegration } from '@tanstack/router-ssr-query-core'
import type { RouterSsrQueryOptions } from '@tanstack/router-ssr-query-core'
import type { AnyRouter } from '@tanstack/solid-router'
import type { JSX } from 'solid-js'

export type Options<TRouter extends AnyRouter> =
  RouterSsrQueryOptions<TRouter> & {
    wrapQueryClient?: boolean
  }

export function setupRouterSsrQueryIntegration<TRouter extends AnyRouter>(
  opts: Options<TRouter>,
) {
  setupCoreRouterSsrQueryIntegration(opts)

  if (opts.wrapQueryClient === false) {
    return
  }

  const OGWrap =
    opts.router.options.Wrap ||
    ((props: { children: JSX.Element }) => props.children)

  const QueryClientWrap: typeof opts.router.options.Wrap = (props) => (
    <QueryClientProvider client={opts.queryClient}>
      <OGWrap>{props.children}</OGWrap>
    </QueryClientProvider>
  )
  // Not `options.Wrap = QueryClientWrap`: V8 would keep the function, and the
  // whole request with it, until the next major garbage collection.
  Object.assign(opts.router.options, { Wrap: QueryClientWrap })
}
