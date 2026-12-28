import { describe, expectTypeOf, test } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  retainSearchParams,
  stripSearchParams,
  type ValidatorAdapter,
} from '@tanstack/router-core'

describe('search middlewares', () => {
  test('should use search validator output for middleware context', () => {
    type SearchInput = {
      page?: string
    }

    type SearchOutput = {
      page: number
    }

    const searchValidator: ValidatorAdapter<SearchInput, SearchOutput> = {
      types: undefined as never,
      parse: () => ({ page: 1 }),
    }

    const rootRoute = new BaseRootRoute({})

    new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      validateSearch: searchValidator,
      search: {
        middlewares: [
          ({ search, next }) => {
            expectTypeOf(search).toEqualTypeOf<SearchOutput>()
            expectTypeOf(next).toBeCallableWith({ page: 2 })
            expectTypeOf(next).parameter(0).toEqualTypeOf<SearchOutput>()
            expectTypeOf(next({ page: 2 })).toEqualTypeOf<SearchOutput>()

            return search
          },
        ],
      },
    })
  })

  test('should allow stripping default-valued validator output keys', () => {
    type RootSearch = {
      root?: string
    }

    type SearchInput = {
      foo?: string
    }

    type SearchOutput = {
      foo: string
    }

    const searchValidator: ValidatorAdapter<SearchInput, SearchOutput> = {
      types: undefined as never,
      parse: () => ({ foo: 'default' }),
    }

    const rootRoute = new BaseRootRoute({
      validateSearch: (search: RootSearch): RootSearch => search,
    })

    new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      validateSearch: searchValidator,
      search: {
        middlewares: [stripSearchParams({ foo: 'default' })],
      },
    })
  })

  describe('on a route that only inherits a search schema', () => {
    type RootSearch = {
      page: number
      q?: string
    }

    const rootRoute = new BaseRootRoute({
      validateSearch: (search: RootSearch): RootSearch => search,
    })

    test('should allow retaining and stripping inherited keys', () => {
      new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        search: {
          middlewares: [
            retainSearchParams(['page']),
            retainSearchParams(['q']),
            retainSearchParams(['page', 'q']),
            retainSearchParams(true),
            stripSearchParams(['q']),
            stripSearchParams({ page: 1 }),
          ],
        },
      })
    })

    test('should reject unknown keys', () => {
      new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        search: {
          middlewares: [
            // @ts-expect-error - no route has this search param
            retainSearchParams(['unknown']),
            // @ts-expect-error - no route has this search param
            stripSearchParams(['unknown']),
          ],
        },
      })
    })
  })
})
