import { describe, expectTypeOf, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import type { MakeRouteMatch } from '../src'

describe('BaseRoute.updateLoader', () => {
  test('infers loader callback arguments and updated loaderData', () => {
    const rootRoute = new BaseRootRoute()

    const postRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: 'posts/$postId',
      validateSearch: () => ({ page: 1 }),
      beforeLoad: () => ({ auth: true }),
      loaderDeps: ({ search }) => ({ page: search.page }),
      loader: () => ({ initial: true }),
    })

    const updatedPostRoute = postRoute.updateLoader({
      loader: ({ params, deps, context }) => {
        expectTypeOf(params).toEqualTypeOf<{ postId: string }>()
        expectTypeOf(deps).toEqualTypeOf<{ page: number }>()
        expectTypeOf(context).toEqualTypeOf<{ auth: boolean }>()
        return {
          postId: params.postId,
          page: deps.page,
          auth: context.auth,
        }
      },
    })

    expectTypeOf(updatedPostRoute.types.loaderData).toEqualTypeOf<{
      postId: string
      page: number
      auth: boolean
    }>()

    const _routeTree = rootRoute.addChildren([updatedPostRoute])

    expectTypeOf<
      MakeRouteMatch<typeof _routeTree, '/posts/$postId'>['loaderData']
    >().toEqualTypeOf<
      | {
          postId: string
          page: number
          auth: boolean
        }
      | undefined
    >()
  })
})
