import { expectTypeOf, test } from 'vitest'
import { setupCoreRouterSsrQueryIntegration } from '../src'
import type { Query, QueryClient } from '@tanstack/query-core'
import type { AnyRouter } from '@tanstack/router-core'

declare const router: AnyRouter
declare const queryClient: QueryClient

test('onQueryHydrated receives the live query and may return a promise', () => {
  setupCoreRouterSsrQueryIntegration({
    router,
    queryClient,
    async onQueryHydrated(query) {
      expectTypeOf(query).toEqualTypeOf<Query>()
    },
  })
})
