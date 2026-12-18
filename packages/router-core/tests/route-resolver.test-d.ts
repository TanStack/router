import { expectTypeOf, test } from 'vitest'
import { BaseRootRoute, BaseRoute, createRouteResolver } from '../src'

test('a resolved route narrows to its original definition by full path', () => {
  const root = new BaseRootRoute({})
  const item = new BaseRoute({
    getParentRoute: () => root,
    path: '/items/$id',
  })
  const index = new BaseRoute({ getParentRoute: () => item, path: '/' })
  const parent = item.addChildren([index])
  const routeTree = root.addChildren([parent])
  const resolve = createRouteResolver({ routeTree })
  const route = resolve('/items/42')

  expectTypeOf(route).toEqualTypeOf<typeof parent | typeof index | undefined>()
  if (route?.fullPath === '/items/$id/') {
    expectTypeOf(route.parentRoute).toEqualTypeOf<typeof item>()
  }
})

test('an explicitly empty child list still leaves a matchable route', () => {
  const root = new BaseRootRoute({})
  const leaf = new BaseRoute({
    getParentRoute: () => root,
    path: 'leaf',
  }).addChildren([])
  const resolve = createRouteResolver({ routeTree: root.addChildren([leaf]) })
  expectTypeOf(resolve('/leaf')).toEqualTypeOf<typeof leaf | undefined>()
})
