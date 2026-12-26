import { Fragment } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { setupCoreRouterSsrQueryIntegration } from '@tanstack/router-ssr-query-core'
import type { RouterSsrQueryOptions } from '@tanstack/router-ssr-query-core'
import type { AnyRouter } from '@tanstack/react-router'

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
  const OGWrap = opts.router.options.Wrap || Fragment

  const QueryClientWrap: typeof opts.router.options.Wrap = ({ children }) => (
    <QueryClientProvider client={opts.queryClient}>
      <OGWrap>{children}</OGWrap>
    </QueryClientProvider>
  )
  // Not `options.Wrap = QueryClientWrap`: V8 would keep the function, and the
  // whole request with it, until the next major garbage collection.
  Object.assign(opts.router.options, { Wrap: QueryClientWrap })
}
