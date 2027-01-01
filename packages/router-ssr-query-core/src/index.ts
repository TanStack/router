import {
  dehydrateQuery,
  hydrate as hydrateQueryClient,
} from '@tanstack/query-core'
import { isRedirect } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import type { AnyRouter } from '@tanstack/router-core'
import type {
  DehydrateOptions,
  HydrateOptions,
  Query,
  QueryClient,
} from '@tanstack/query-core'

type DehydratedQuery = ReturnType<typeof dehydrateQuery>

export type RouterSsrQueryOptions<TRouter extends AnyRouter> = {
  router: TRouter
  queryClient: QueryClient
  dehydrateOptions?: DehydrateOptions
  hydrateOptions?: HydrateOptions

  /**
   * If `true`, the QueryClient will handle errors thrown by `redirect()` inside of mutations and queries.
   *
   * @default true
   * @link [Guide](https://tanstack.com/router/latest/docs/framework/react/api/router/redirectFunction)
   */
  handleRedirects?: boolean
}

type DehydratedRouterQueryState = {
  query: {
    initial: Array<DehydratedQuery>
    /** Batches of queries that render started. The browser replaces `push`. */
    late: Pick<Array<Array<DehydratedQuery>>, 'forEach'> & {
      push: (queries: Array<DehydratedQuery>) => unknown
    }
  }
}

export function setupCoreRouterSsrQueryIntegration<TRouter extends AnyRouter>({
  router,
  queryClient,
  dehydrateOptions,
  hydrateOptions,
  handleRedirects = true,
}: RouterSsrQueryOptions<TRouter>) {
  if (isServer ?? router.isServer) {
    const originalDehydrate = router.options.dehydrate
    let unsubscribe: (() => void) | undefined
    let pendingQueries: Map<string, Query> | undefined
    let cleanedUp = false

    const teardown = () => {
      cleanedUp = true
      unsubscribe?.()
      unsubscribe = pendingQueries = undefined
      // Clearing destroys queries, aborts in-flight work, and cancels gcTime
      // handles that would otherwise retain request state for up to 5 minutes.
      queryClient.clear()
    }

    // Register teardown as soon as SSR attaches. attachRouterServerSsrUtils()
    // runs before router.load(), so this covers redirects/errors thrown before
    // router.options.dehydrate() can run.
    router.serverSsrLifecycle = {
      ...router.serverSsrLifecycle,
      onServerSsrAttach: [
        ...(router.serverSsrLifecycle?.onServerSsrAttach ?? []),
        (serverSsr) => serverSsr.onCleanup(teardown),
      ],
    }

    router.options.dehydrate = async (): Promise<
      DehydratedRouterQueryState | undefined
    > => {
      let originalDehydrated: Awaited<
        ReturnType<NonNullable<typeof originalDehydrate>>
      >
      try {
        originalDehydrated = await originalDehydrate?.()
      } finally {
        if (cleanedUp) {
          queryClient.clear()
        }
      }

      if (cleanedUp) {
        return
      }

      const defaultOptions = queryClient.getDefaultOptions().dehydrate
      const shouldDehydrateQuery =
        dehydrateOptions?.shouldDehydrateQuery ??
        defaultOptions?.shouldDehydrateQuery
      const serializeData =
        dehydrateOptions?.serializeData ?? defaultOptions?.serializeData
      const shouldRedactErrors =
        dehydrateOptions?.shouldRedactErrors ??
        defaultOptions?.shouldRedactErrors
      const queryCache = queryClient.getQueryCache()
      const serverSsr = router.serverSsr!
      const sentQueries = new Set<string>()

      const dehydrateQueries = (queries: Iterable<Query>) => {
        const dehydrated: Array<DehydratedQuery> = []
        for (const query of queries) {
          if (
            !sentQueries.has(query.queryHash) &&
            (!shouldDehydrateQuery || shouldDehydrateQuery(query))
          ) {
            sentQueries.add(query.queryHash)
            dehydrated.push(
              dehydrateQuery(query, serializeData, shouldRedactErrors),
            )
          }
        }
        return dehydrated
      }

      const initial = dehydrateQueries(queryCache.getAll())
      const late: Array<Array<DehydratedQuery>> = []

      const flushPendingQueries = () => {
        const queries = pendingQueries
        pendingQueries = undefined
        if (!queries) {
          return
        }
        try {
          const dehydrated = dehydrateQueries(queries.values())
          if (dehydrated.length) {
            serverSsr.pushDehydrated(late, dehydrated)
          }
        } catch (error) {
          console.error('Error dehydrating queries:', error)
        }
      }

      unsubscribe = queryCache.subscribe(({ query }) => {
        // The promise is not set yet for the first query-cache event.
        if (!query.promise) {
          return
        }
        if (!pendingQueries) {
          pendingQueries = new Map()
          // Flush before React resumes resolved Suspense boundaries while
          // still batching queries that settle in the same turn.
          queueMicrotask(flushPendingQueries)
        }
        pendingQueries.set(query.queryHash, query)
      })

      serverSsr.onRenderFinished(() => {
        unsubscribe?.()
        flushPendingQueries()
      })

      return { ...originalDehydrated, query: { initial, late } }
    }
    return
  }
  const originalHydrate = router.options.hydrate
  router.options.hydrate = async (dehydrated: DehydratedRouterQueryState) => {
    await originalHydrate?.(dehydrated)

    const { initial, late } = dehydrated.query
    const hydrateQueries = (queries: Array<DehydratedQuery>) =>
      hydrateQueryClient(queryClient, { queries }, hydrateOptions)
    const hydrateLateQueries = (queries: Array<DehydratedQuery>) => {
      try {
        hydrateQueries(queries)
      } catch (error) {
        console.error('Error hydrating queries:', error)
      }
    }

    hydrateQueries(initial)
    late.forEach(hydrateLateQueries)
    // The server sends every later batch as a script that calls `push`.
    late.push = hydrateLateQueries
  }
  if (handleRedirects) {
    const caches: Array<{
      config: { onError?: (error: Error, ...rest: Array<any>) => unknown }
    }> = [queryClient.getMutationCache(), queryClient.getQueryCache()]
    for (const cache of caches) {
      const originalConfig = cache.config
      cache.config = {
        ...originalConfig,
        onError: (error, ...rest) => {
          if (isRedirect(error)) {
            error.options._fromLocation = router.stores.location.get()
            return router.navigate(router.resolveRedirect(error).options)
          }

          return originalConfig.onError?.(error, ...rest)
        },
      }
    }
  }
}
