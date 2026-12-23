import { expectTypeOf, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import type {
  AnyRouteMatch,
  RegisteredRouter,
  RouterReadableStore,
} from '@tanstack/router-core'

test('route readers are optional and publications contain complete matches', () => {
  const stores = {} as RegisteredRouter['stores']
  type MatchReader = RouterReadableStore<AnyRouteMatch | undefined>
  expectTypeOf(stores.getMatchStore('/posts')).toEqualTypeOf<MatchReader>()
  expectTypeOf(stores.published.get()).toEqualTypeOf<Array<AnyRouteMatch>>()
})

test('a match has the loaderDeps of its route', () => {
  new BaseRoute({
    getParentRoute: () => new BaseRootRoute(),
    path: 'invoices',
    validateSearch: () => ({ page: 0 }),
    loaderDeps: ({ search }) => ({ invoicePage: search.page }),
    onEnter: (match) =>
      expectTypeOf(match.loaderDeps).toEqualTypeOf<{ invoicePage: number }>(),
  })
})
