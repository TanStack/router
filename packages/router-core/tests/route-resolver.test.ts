import { describe, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute, createRouteResolver } from '../src'

describe('createRouteResolver', () => {
  test('returns the most specific definition without validating search or loading', () => {
    const root = new BaseRootRoute({})
    const item = new BaseRoute({
      getParentRoute: () => root,
      path: '/items/$id',
    })
    const validateSearch = vi.fn(() => ({}))
    const beforeLoad = vi.fn()
    const loader = vi.fn()
    const create = new BaseRoute({
      getParentRoute: () => root,
      path: '/items/new',
      validateSearch,
      beforeLoad,
      loader,
    })
    const resolve = createRouteResolver({
      routeTree: root.addChildren([item, create]),
      caseSensitive: true,
    })

    expect(resolve('/items/new/')).toBe(create)
    expect(resolve('/items/42')?.fullPath).toBe('/items/$id')
    expect(resolve('/items/42/extra')).toBe(item)
    expect(resolve('/ITEMS/new')).toBeUndefined()
    expect(validateSearch).not.toHaveBeenCalled()
    expect(beforeLoad).not.toHaveBeenCalled()
    expect(loader).not.toHaveBeenCalled()
  })

  test('decodes params and falls through only when the parser returns false', () => {
    const root = new BaseRootRoute({})
    const item = new BaseRoute({
      getParentRoute: () => root,
      path: '/items/$id',
      params: {
        parse: ({ id }: { id: string }) => {
          if (id === 'throw') {
            throw new Error('invalid id')
          }
          return id === 'a/b' ? { id } : false
        },
      },
    })
    const slug = new BaseRoute({
      getParentRoute: () => root,
      path: '/items/$slug',
    })
    const resolve = createRouteResolver({
      routeTree: root.addChildren([slug, item]),
    })

    expect(resolve('/items/a%2Fb')).toBe(item)
    expect(resolve('/items/throw')).toBe(item)
    expect(resolve('/items/other')).toBe(slug)
    expect(resolve('/items/%ZZ')).toBeUndefined()
  })

  test('exposes the pathless parent of an index route and returns undefined on a miss', () => {
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      id: '_layout',
      staticData: { title: 'Layout' },
    })
    const index = new BaseRoute({ getParentRoute: () => layout, path: '/' })
    const resolve = createRouteResolver({
      routeTree: root.addChildren([layout.addChildren([index])]),
    })

    const route = resolve('/')
    expect(route).toBe(index)
    expect(route?.parentRoute.options.staticData).toEqual({ title: 'Layout' })
    expect(resolve('/missing')).toBeUndefined()
  })
})
