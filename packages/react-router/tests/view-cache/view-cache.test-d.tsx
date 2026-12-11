import { expectTypeOf, test } from 'vitest'
import { createRootRoute, createRoute, retainByCount } from '../../src'
import type {} from '../../src/viewCache'

const rootRoute = createRootRoute()

test('the viewCache predicate receives the typed route match', () => {
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/users/$id',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: String(search.tab),
    }),
    beforeLoad: ({ params }) => ({ user: params.id }),
    loader: ({ context }) => ({ name: context.user }),
    viewCache: (match) => {
      expectTypeOf(match.params.id).toEqualTypeOf<string>()
      expectTypeOf(match.search).toEqualTypeOf<{ tab: string }>()
      expectTypeOf(match.context.user).toEqualTypeOf<string>()
      expectTypeOf(match.loaderData).toEqualTypeOf<
        { name: string } | undefined
      >()
      return true
    },
  })
})

test('the viewCache function can return the object form', () => {
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    viewCache: (match) => {
      expectTypeOf(match.params.id).toEqualTypeOf<string>()
      return { restore: 'history', prerender: match.params.id === '1' }
    },
  })
})

test('retainByCount requires both caps', () => {
  expectTypeOf(retainByCount).parameter(0).toEqualTypeOf<{
    maxVisited: number
    maxPreloaded: number
  }>()
})
