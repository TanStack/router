import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { findRouteMatch } from '../src/new-process-route-tree'
import { BaseRootRoute, BaseRoute, PathParamError } from '../src'
import {
  createTestRouter,
  processTestRouteTree as processRouteTree,
} from './routerTestUtils'

type TestRoute = {
  id: string
  fullPath: string
  path?: string
  isRoot?: boolean
  options?: {
    params?: {
      parse?: (params: Record<string, string>) => unknown
      priority?: number
    }
  }
  children?: Array<TestRoute>
}

const root = (children: Array<TestRoute>): TestRoute => ({
  id: '__root__',
  isRoot: true,
  fullPath: '/',
  path: '/',
  children,
})

const parseWhen = (predicate: (params: Record<string, string>) => boolean) => {
  return (params: Record<string, string>) =>
    predicate(params) ? params : false
}

const integerParse = (key: string) =>
  parseWhen((params) => {
    const value = Number(params[key])
    return Number.isInteger(value)
  })

function createParsedRoute(path: string) {
  const rootRoute = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => rootRoute,
    path,
    params: { parse: (params) => params },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory(),
  })
  return { router, route }
}

describe('params.parse route selection', () => {
  describe('basic matching', () => {
    it('matches route when params.parse returns params', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: integerParse('id'),
              },
            },
          },
        ]),
      )

      const result = findRouteMatch('/123', processedTree)
      expect(result?.route.id).toBe('/$id')
      expect(result?.rawParams).toEqual({ id: '123' })
    })

    it('skips route when params.parse returns false and finds no alternative', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: integerParse('id'),
              },
            },
          },
        ]),
      )

      const result = findRouteMatch('/abc', processedTree)
      expect(result).toBeNull()
    })

    it('skips route when params.parse returns false and finds an alternative', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: integerParse('id'),
              },
            },
          },
          {
            id: '/$slug',
            fullPath: '/$slug',
            path: '$slug',
          },
        ]),
      )

      const result = findRouteMatch('/hello-world', processedTree)
      expect(result?.route.id).toBe('/$slug')
      expect(result?.rawParams).toEqual({ slug: 'hello-world' })
    })

    it('does not skip route when params.parse throws', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: () => {
                  throw 'invalid id'
                },
              },
            },
          },
          {
            id: '/$slug',
            fullPath: '/$slug',
            path: '$slug',
          },
        ]),
      )

      const result = findRouteMatch('/hello-world', processedTree)
      expect(result?.route.id).toBe('/$id')
    })

    it('skips only false returns, not thrown params.parse errors', () => {
      const parse = vi.fn(({ id }: Record<string, string>) => {
        if (id === 'skip') return false
        if (id === 'boom') throw new Error('invalid id')
        return { id }
      })
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse,
              },
            },
          },
          {
            id: '/$slug',
            fullPath: '/$slug',
            path: '$slug',
          },
        ]),
      )

      expect(findRouteMatch('/ok', processedTree)?.route.id).toBe('/$id')
      expect(findRouteMatch('/skip', processedTree)?.route.id).toBe('/$slug')
      expect(findRouteMatch('/boom', processedTree)?.route.id).toBe('/$id')
    })

    it('surfaces thrown params.parse errors on the selected router match', () => {
      const rootRoute = new BaseRootRoute({})
      const guardedRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/$id',
        params: {
          parse: ({ id }: { id: string }) => {
            if (id === 'skip') return false
            if (id === 'boom') throw new Error('invalid id')
            return { id }
          },
        },
      })
      const fallbackRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/$slug',
      })
      const routeTree = rootRoute.addChildren([guardedRoute, fallbackRoute])
      const router = createTestRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: ['/ok'] }),
      })

      expect(router.matchRoutes('/skip', {}).at(-1)?.routeId).toBe('/$slug')

      const matches = router.matchRoutes('/boom', {})
      const match = matches.at(-1)!
      expect(match.routeId).toBe('/$id')
      expect(match.paramsError).toBeInstanceOf(PathParamError)
      expect((match.paramsError as Error).message).toBe('invalid id')

      expect(() =>
        router.matchRoutes('/boom', {}, { throwOnError: true }),
      ).toThrow(PathParamError)
      expect(() =>
        router.matchRoutes(router.buildLocation({ to: '/boom' } as any), {
          throwOnError: true,
        }),
      ).toThrow(PathParamError)
    })

    it.each([0, '', false, new Error('invalid deps')])(
      'throwOnError throws what loaderDeps throws: %j',
      (cause) => {
        const rootRoute = new BaseRootRoute({})
        const page = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: '/page',
          loaderDeps: (): {} => {
            throw cause
          },
        })
        const router = createTestRouter({
          routeTree: rootRoute.addChildren([page]),
          history: createMemoryHistory({ initialEntries: ['/'] }),
        })
        const thrown = vi.fn()

        try {
          router.matchRoutes('/page', {}, { throwOnError: true })
        } catch (error) {
          thrown(error)
        }

        expect(thrown).toHaveBeenCalledExactlyOnceWith(cause)
      },
    )

    it('falls back when the guarded parameter cannot be decoded', () => {
      const rootRoute = new BaseRootRoute({})
      const guarded = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/$id',
        params: { parse: ({ id }: { id: string }) => ({ id }) },
      })
      const literal = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/%{$slug}',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([guarded, literal]),
        history: createMemoryHistory(),
      })

      expect(router.matchRoutes('/%ZZ', {}).at(-1)).toMatchObject({
        routeId: literal.id,
        params: { slug: 'ZZ' },
      })
    })

    it('calls params.parse during matching', () => {
      const parse = vi.fn((params: Record<string, string>) => params)
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse,
              },
            },
          },
        ]),
      )

      const result = findRouteMatch('/123', processedTree)
      expect(result?.route.id).toBe('/$id')
      expect(result?.rawParams).toEqual({ id: '123' })
      expect(parse).toHaveBeenCalledWith({ id: '123' })
    })
  })

  describe('priority', () => {
    it('params.parse routes take precedence over unguarded dynamic routes', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$slug',
            fullPath: '/$slug',
            path: '$slug',
          },
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: integerParse('id'),
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/123', processedTree)?.route.id).toBe('/$id')
      expect(findRouteMatch('/hello-world', processedTree)?.route.id).toBe(
        '/$slug',
      )
    })

    it('static routes still take precedence over params.parse dynamic routes', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/settings',
            fullPath: '/settings',
            path: 'settings',
          },
          {
            id: '/$id',
            fullPath: '/$id',
            path: '$id',
            options: {
              params: {
                parse: (params) => params,
                priority: 999,
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/settings', processedTree)?.route.id).toBe(
        '/settings',
      )
    })

    it('skips losing optional combinations but still parses a real fallback', () => {
      const rootRoute = new BaseRootRoute({})
      const featured = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/catalog/featured/x0/x1/x2/x3',
      })
      const parse = vi.fn((params: { category: string }) => params)
      const category = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/catalog/$category/{-$p0}/{-$p1}/{-$p2}/{-$p3}/{-$p4}/{-$p5}/{-$p6}/{-$p7}',
        params: { parse },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([category, featured]),
        history: createMemoryHistory(),
      })

      expect(router.matchRoutes(featured.fullPath, {}).at(-1)?.routeId).toBe(
        featured.id,
      )
      expect(parse).not.toHaveBeenCalled()

      const fallback = router.matchRoutes('/catalog/books', {}).at(-1)
      expect(fallback?.routeId).toBe(category.id)
      expect(parse).toHaveBeenCalledWith({ category: 'books' })
    })

    it.each([1, 31, 32])(
      'keeps a later index that can tie on %i statics after skipping an optional',
      (length) => {
        const rootRoute = new BaseRootRoute({})
        const suffix = '/featured'.repeat(length)
        const fallback = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: `/catalog/$slug${suffix}`,
        })
        const item = new BaseRoute({
          getParentRoute: () => rootRoute,
          path: `/catalog/{-$lang}/item-{$id}${suffix}/`,
          params: {
            parse: ({ id }: { id: string }) =>
              Number.isInteger(Number(id)) ? { id: Number(id) } : false,
          },
        })
        const router = createTestRouter({
          routeTree: rootRoute.addChildren([fallback, item]),
          history: createMemoryHistory(),
        })

        const match = router.matchRoutes(`/catalog/item-42${suffix}`, {}).at(-1)
        expect(match).toMatchObject({
          routeId: item.id,
          params: { id: 42 },
        })
        expect(
          router.matchRoutes(`/catalog/item-other${suffix}`, {}).at(-1)
            ?.routeId,
        ).toBe(fallback.id)
      },
    )

    it('deep params.parse routes can fall back to a sibling route', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$a/$b/$c',
            fullPath: '/$a/$b/$c',
            path: '$a/$b/$c',
            options: {
              params: {
                parse: parseWhen(({ c }) => c === 'three'),
              },
            },
          },
          {
            id: '/$x/$y/$z',
            fullPath: '/$x/$y/$z',
            path: '$x/$y/$z',
          },
        ]),
      )

      expect(findRouteMatch('/one/two/three', processedTree)?.route.id).toBe(
        '/$a/$b/$c',
      )
      expect(findRouteMatch('/one/two/wrong', processedTree)?.route.id).toBe(
        '/$x/$y/$z',
      )
    })

    it('params.priority breaks ties between params.parse routes', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$a',
            fullPath: '/$a',
            path: '$a',
            options: {
              params: {
                parse: (params) => params,
                priority: -1,
              },
            },
          },
          {
            id: '/$z',
            fullPath: '/$z',
            path: '$z',
            options: {
              params: {
                parse: (params) => params,
                priority: 1,
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/123', processedTree)?.route.id).toBe('/$z')
    })

    it('treats missing params.priority as 0', () => {
      const priorityOneParse = vi.fn(() => false)
      const defaultPriorityParse = vi.fn((params: Record<string, string>) => {
        return params
      })
      const priorityNegativeOneParse = vi.fn(
        (params: Record<string, string>) => {
          return params
        },
      )

      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$default',
            fullPath: '/$default',
            path: '$default',
            options: {
              params: {
                parse: defaultPriorityParse,
              },
            },
          },
          {
            id: '/$low',
            fullPath: '/$low',
            path: '$low',
            options: {
              params: {
                parse: priorityNegativeOneParse,
                priority: -1,
              },
            },
          },
          {
            id: '/$high',
            fullPath: '/$high',
            path: '$high',
            options: {
              params: {
                parse: priorityOneParse,
                priority: 1,
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/123', processedTree)?.route.id).toBe('/$default')
      expect(priorityOneParse).toHaveBeenCalledWith({ high: '123' })
      expect(defaultPriorityParse).toHaveBeenCalledWith({ default: '123' })
      expect(priorityNegativeOneParse).toHaveBeenCalledWith({ low: '123' })
      expect(priorityOneParse.mock.invocationCallOrder[0]!).toBeLessThan(
        defaultPriorityParse.mock.invocationCallOrder[0]!,
      )
      expect(defaultPriorityParse.mock.invocationCallOrder[0]!).toBeLessThan(
        priorityNegativeOneParse.mock.invocationCallOrder[0]!,
      )
    })

    it('falls through to the next params.parse route by params.priority', () => {
      const lowerPriorityParse = vi.fn((params: Record<string, string>) => {
        return params
      })
      const higherPriorityParse = vi.fn(() => false)

      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$number',
            fullPath: '/$number',
            path: '$number',
            options: {
              params: {
                parse: lowerPriorityParse,
                priority: 1,
              },
            },
          },
          {
            id: '/$uuid',
            fullPath: '/$uuid',
            path: '$uuid',
            options: {
              params: {
                parse: higherPriorityParse,
                priority: 10,
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/42', processedTree)?.route.id).toBe('/$number')
      expect(higherPriorityParse).toHaveBeenCalledWith({ uuid: '42' })
      expect(lowerPriorityParse).toHaveBeenCalledWith({ number: '42' })
      expect(higherPriorityParse.mock.invocationCallOrder[0]!).toBeLessThan(
        lowerPriorityParse.mock.invocationCallOrder[0]!,
      )
    })

    it('declaration order breaks ties between params.parse routes', () => {
      const routeTree = root([
        {
          id: '/$a',
          fullPath: '/$a',
          path: '$a',
          options: {
            params: {
              parse: (params) => params,
            },
          },
        },
        {
          id: '/$z',
          fullPath: '/$z',
          path: '$z',
          options: {
            params: {
              parse: (params) => params,
            },
          },
        },
      ])
      expect(
        findRouteMatch('/123', processRouteTree(routeTree).processedTree)?.route
          .id,
      ).toBe('/$a')
    })
  })

  describe('regex-like match patterns', () => {
    it('matches UUID values before falling back to a slug route', () => {
      const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$uuid',
            fullPath: '/$uuid',
            path: '$uuid',
            options: {
              params: {
                parse: parseWhen(({ uuid }) => uuidRegex.test(uuid!)),
              },
            },
          },
          {
            id: '/$slug',
            fullPath: '/$slug',
            path: '$slug',
          },
        ]),
      )

      expect(
        findRouteMatch('/550e8400-e29b-41d4-a716-446655440000', processedTree)
          ?.route.id,
      ).toBe('/$uuid')
      expect(findRouteMatch('/my-blog-post', processedTree)?.route.id).toBe(
        '/$slug',
      )
    })

    it('matches dates before falling back to a slug route', () => {
      const isDate = (date: string | undefined) => {
        if (!date) return false
        return !Number.isNaN(new Date(date).getTime())
      }
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/posts/$date',
            fullPath: '/posts/$date',
            path: 'posts/$date',
            options: {
              params: {
                parse: parseWhen(({ date }) => isDate(date)),
              },
            },
          },
          {
            id: '/posts/$slug',
            fullPath: '/posts/$slug',
            path: 'posts/$slug',
          },
        ]),
      )

      const dateResult = findRouteMatch('/posts/2024-01-15', processedTree)
      expect(dateResult?.route.id).toBe('/posts/$date')
      expect(dateResult?.rawParams.date).toBe('2024-01-15')
      expect(
        findRouteMatch('/posts/my-first-post', processedTree)?.route.id,
      ).toBe('/posts/$slug')
    })
  })

  describe('nested routes', () => {
    it('parent params.parse failure prevents child matching', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/$orgId',
            fullPath: '/$orgId',
            path: '$orgId',
            options: {
              params: {
                parse: integerParse('orgId'),
              },
            },
            children: [
              {
                id: '/$orgId/settings',
                fullPath: '/$orgId/settings',
                path: 'settings',
              },
            ],
          },
          {
            id: '/$slug/about',
            fullPath: '/$slug/about',
            path: '$slug/about',
          },
        ]),
      )

      expect(findRouteMatch('/123/settings', processedTree)?.route.id).toBe(
        '/$orgId/settings',
      )
      expect(findRouteMatch('/my-org/about', processedTree)?.route.id).toBe(
        '/$slug/about',
      )
      expect(findRouteMatch('/my-org/settings', processedTree)).toBeNull()
    })

    it('child params.parse failure falls back to sibling route', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/users',
            fullPath: '/users',
            path: 'users',
            children: [
              {
                id: '/users/$userId',
                fullPath: '/users/$userId',
                path: '$userId',
                options: {
                  params: {
                    parse: integerParse('userId'),
                  },
                },
              },
              {
                id: '/users/$username',
                fullPath: '/users/$username',
                path: '$username',
              },
            ],
          },
        ]),
      )

      const numericResult = findRouteMatch('/users/42', processedTree)
      expect(numericResult?.route.id).toBe('/users/$userId')
      expect(numericResult?.rawParams).toEqual({ userId: '42' })

      const usernameResult = findRouteMatch('/users/johndoe', processedTree)
      expect(usernameResult?.route.id).toBe('/users/$username')
      expect(usernameResult?.rawParams).toEqual({ username: 'johndoe' })
    })
  })

  describe('pathless routes', () => {
    it('pathless layout with params.parse gates children', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/',
            fullPath: '/',
            path: '/',
          },
          {
            id: '/$foo/_layout',
            fullPath: '/$foo',
            path: '$foo',
            options: {
              params: {
                parse: integerParse('foo'),
              },
            },
            children: [
              {
                id: '/$foo/_layout/bar',
                fullPath: '/$foo/bar',
                path: 'bar',
              },
              {
                id: '/$foo/_layout/',
                fullPath: '/$foo/',
                path: '/',
              },
            ],
          },
          {
            id: '/$foo/hello',
            fullPath: '/$foo/hello',
            path: '$foo/hello',
          },
        ]),
      )

      expect(findRouteMatch('/123/bar', processedTree)?.route.id).toBe(
        '/$foo/_layout/bar',
      )
      const indexResult = findRouteMatch('/123', processedTree)
      expect(indexResult?.route.id).toBe('/$foo/_layout/')
      expect(indexResult?.rawParams).toEqual({ foo: '123' })

      expect(findRouteMatch('/abc/hello', processedTree)?.route.id).toBe(
        '/$foo/hello',
      )
      expect(findRouteMatch('/abc/bar', processedTree)).toBeNull()
    })
  })

  describe('optional params', () => {
    it('keeps __proto__ as an own param only when the segment is present', () => {
      const rootRoute = new BaseRootRoute({})
      const items = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/items/{-$__proto__}',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([items]),
        history: createMemoryHistory(),
      })
      router.history.destroy()

      const present = router.matchRoutes('/items/value', {}).at(-1)!
      const omitted = router.matchRoutes('/items', {}).at(-1)!
      for (const match of [present, omitted]) {
        expect(match.routeId).toBe(items.id)
        expect(Object.getPrototypeOf(match.params)).toBeNull()
      }
      expect(Object.entries(present.params)).toEqual([['__proto__', 'value']])
      expect(Object.entries(omitted.params)).toEqual([])
    })

    it('tries bindings in order until a parser accepts a tied suffix', () => {
      const rootRoute = new BaseRootRoute({})
      const seen: Array<Record<string, string | undefined>> = []
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/{-$a}/{-$b}/{-$c}/end',
        params: {
          parse: (params) => {
            seen.push({ ...params })
            return params.c ? params : false
          },
        },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([route]),
        history: createMemoryHistory(),
      })

      const [, params, winner] = router.getMatchedRoutes('/one/two/end')
      expect(winner).toBe(route)
      expect(params).toEqual({ a: 'one', c: 'two' })
      expect(seen).toEqual([
        { a: 'one', b: 'two' },
        { a: 'one', c: 'two' },
      ])
    })

    it('keeps a stronger alignment across a required segment', () => {
      const { router } = createParsedRoute('/{-$first}/x/{-$last}')
      expect(router.getMatchedRoutes('/x/x')[1]).toEqual({ last: 'x' })
    })

    it('keeps an earlier optional open when the prefix has another exit', () => {
      const rootRoute = new BaseRootRoute({})
      const shorter = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/{-$a}/$id',
      })
      const longer = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/{-$a}/foo/$id',
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([shorter, longer]),
        history: createMemoryHistory(),
      })

      const [, params, winner] = router.getMatchedRoutes('/foo/42')
      expect(winner).toBe(longer)
      expect(params).toEqual({ id: '42' })
    })

    it('can win an index after its first binding fails the parser', () => {
      const rootRoute = new BaseRootRoute({})
      const parent = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/docs/{-$a}/{-$b}/{-$c}',
      })
      const seen: Array<Array<string>> = []
      const index = new BaseRoute({
        getParentRoute: () => parent,
        path: '/',
        params: {
          parse: (params) => {
            seen.push(Object.keys(params))
            return 'b' in params ? params : false
          },
        },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([parent.addChildren([index])]),
        history: createMemoryHistory(),
      })

      const [, params, winner] = router.getMatchedRoutes('/docs/one')
      expect(winner).toBe(index)
      expect(params).toEqual({ b: 'one' })
      expect(seen).toEqual([['a'], ['b']])
    })

    it('can bind a different optional when decoding the first one fails', () => {
      const { router } = createParsedRoute('/{-$first}/%{-$second}')
      expect(router.getMatchedRoutes('/%ZZ')[1]).toEqual({ second: 'ZZ' })
    })

    function matchDistantOptionals() {
      const rootRoute = new BaseRootRoute({})
      const middle = '/s'.repeat(31)
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: `/{-$first}${middle}/{-$last}`,
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([route]),
        history: createMemoryHistory(),
      })

      const [, params, winner] = router.getMatchedRoutes(`/one${middle}`)
      return { params, winner, route }
    }

    it('matches the route when optional positions are 32 levels apart', () => {
      const { winner, route } = matchDistantOptionals()
      expect(winner).toBe(route)
    })

    it('keeps the first binding when skipping 32 levels later', () => {
      expect(matchDistantOptionals().params).toEqual({ first: 'one' })
    })

    it('optional param with static fallback', () => {
      const validLangs = ['en', 'es', 'fr', 'de']
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/{-$lang}/home',
            fullPath: '/{-$lang}/home',
            path: '{-$lang}/home',
            options: {
              params: {
                parse: parseWhen(
                  ({ lang }) => !lang || validLangs.includes(lang),
                ),
              },
            },
          },
          {
            id: '/home',
            fullPath: '/home',
            path: 'home',
          },
        ]),
      )

      expect(findRouteMatch('/en/home', processedTree)?.route.id).toBe(
        '/{-$lang}/home',
      )
      expect(findRouteMatch('/home', processedTree)?.route.id).toBe(
        '/{-$lang}/home',
      )
      expect(findRouteMatch('/it/home', processedTree)).toBeNull()
    })

    it('optional param at root can match or skip the optional segment', () => {
      const validLangs = ['en', 'es', 'fr', 'de']
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/{-$lang}',
            fullPath: '/{-$lang}',
            path: '{-$lang}',
            options: {
              params: {
                parse: parseWhen(
                  ({ lang }) => !lang || validLangs.includes(lang),
                ),
              },
            },
          },
        ]),
      )

      expect(findRouteMatch('/en', processedTree)?.route.id).toBe('/{-$lang}')
      expect(findRouteMatch('/', processedTree)?.route.id).toBe('/{-$lang}')
      expect(findRouteMatch('/about', processedTree)).toBeNull()
    })
  })

  it('hands what a parser returns to the routes below, but not to those above', () => {
    const rootRoute = new BaseRootRoute({})
    const shop = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/shop',
      params: { parse: () => ({ currency: 'EUR' }) },
    })
    const list = new BaseRoute({
      getParentRoute: () => shop,
      path: 'list',
      params: { parse: () => ({ view: 'grid' }) },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([shop.addChildren([list])]),
      history: createMemoryHistory(),
    })

    expect(
      router.matchRoutes('/shop/list', {}).map((match) => match._strictParams),
    ).toEqual([{}, { currency: 'EUR' }, { currency: 'EUR', view: 'grid' }])
  })

  it('keeps a falsy value that a route above has parsed', () => {
    const rootRoute = new BaseRootRoute({})
    const page = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/pages/$page',
      params: { parse: (raw: { page: string }) => ({ page: +raw.page }) },
    })
    const item = new BaseRoute({
      getParentRoute: () => page,
      path: '$item',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([page.addChildren([item])]),
      history: createMemoryHistory(),
    })

    expect(router.matchRoutes('/pages/0/7', {}).at(-1)!.params).toEqual({
      page: 0,
      item: '7',
    })
  })

  it('adds fuzzy ** only to the final params, never to retained parser inputs', () => {
    const rootRoute = new BaseRootRoute({})
    const inputs: Array<Record<string, string>> = []
    function capture<T extends Record<string, string>>(params: T) {
      inputs.push(params)
      return params
    }
    const org = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/orgs/$orgId',
      params: { parse: (params) => capture(params) },
    })
    const tab = new BaseRoute({
      getParentRoute: () => org,
      path: 'tabs/$tab',
    })
    const star = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/star/$**',
      params: { parse: (params) => capture(params) },
    })
    const malformed = '/orgs/bad/%ZZ'
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([org.addChildren([tab]), star]),
      history: createMemoryHistory({ initialEntries: [malformed] }),
    })
    router.history.destroy()

    expect(router.getMatchedRoutes('/orgs/one/extra')[1]).toEqual({
      orgId: 'one',
      '**': 'extra',
    })
    const [, params, winner] = router.getMatchedRoutes('/orgs/two/tabs/a/x%2Fy')
    expect(winner).toBe(tab)
    expect(Object.entries(params)).toEqual([
      ['orgId', 'two'],
      ['tab', 'a'],
      ['**', 'x/y'],
    ])
    expect(router.getMatchedRoutes('/star/foo/bar')[1]).toEqual({ '**': 'bar' })
    expect(router.getMatchedRoutes(malformed)[2]).toBeUndefined()
    expect(
      router.matchRoute(
        { to: org.fullPath, params: { orgId: 'bad' } },
        { fuzzy: true },
      ),
    ).toBe(false)

    expect(inputs).toEqual([
      { orgId: 'one' },
      { orgId: 'two' },
      { '**': 'foo' },
      { orgId: 'bad' },
    ])
    for (const input of inputs) {
      expect(Object.getPrototypeOf(input)).toBeNull()
    }
  })

  it('keeps the fuzzy parent intact while trying competing children', () => {
    const rootRoute = new BaseRootRoute({})
    const parent = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/$org',
      params: { parse: (params) => params },
    })
    const tried: Array<string> = []
    const children = ['EDIT', 'edit', '$id'].map(
      (path) =>
        new BaseRoute({
          getParentRoute: () => parent,
          path,
          caseSensitive: path === 'EDIT',
          params: {
            parse: (): Record<string, string> | false => {
              tried.push(path)
              return false
            },
          },
        }),
    )
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parent.addChildren(children)]),
      history: createMemoryHistory(),
    })

    const [, params, winner] = router.getMatchedRoutes('/acme/EDIT/x%20y')
    expect(winner).toBe(parent)
    expect(tried).toEqual(['EDIT', 'edit', '$id'])
    expect(Object.entries(params)).toEqual([
      ['org', 'acme'],
      ['**', 'EDIT/x y'],
    ])
  })

  it.each(['a%20b', '100%25', '100%2525'])(
    'decodes %j once for each nested parser and the result',
    (text) => {
      const seen: Array<string | undefined> = []
      function capture<T extends Record<string, string>>(params: T) {
        seen.push(params.org)
        return params
      }
      const rootRoute = new BaseRootRoute({})
      const org = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/$org',
        params: { parse: (params) => capture(params) },
      })
      const team = new BaseRoute({
        getParentRoute: () => org,
        path: '$team',
        params: { parse: (params) => capture(params) },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([org.addChildren([team])]),
        history: createMemoryHistory(),
      })

      seen.push(router.getMatchedRoutes(`/${text}/core`)[1].org)
      expect(seen).toEqual(Array(3).fill(decodeURIComponent(text)))
    },
  )

  describe('wildcard routes', () => {
    function createWildcardSuffixRouter() {
      const rootRoute = new BaseRootRoute({})
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/files/{$}i\u0307',
      })
      return createTestRouter({
        routeTree: rootRoute.addChildren([route]),
        history: createMemoryHistory(),
      })
    }

    it('matches the decomposed wildcard suffix', () => {
      const router = createWildcardSuffixRouter()
      expect(router.getMatchedRoutes('/files/ai\u0307')[1]._splat).toBe('a')
    })

    it.fails('matches U+0130 against its decomposed wildcard suffix', () => {
      // Slicing by the folded length takes one character from the splat.
      const router = createWildcardSuffixRouter()
      expect(router.getMatchedRoutes('/files/a\u0130')[1]._splat).toBe('a')
    })

    it('matches a plain parsed splat and rejects malformed escapes', () => {
      const { router, route } = createParsedRoute('/ab{$}')
      const [, params, winner] = router.getMatchedRoutes('/abx/plain')
      expect(winner).toBe(route)
      expect(params._splat).toBe('x/plain')
      expect(router.getMatchedRoutes('/abx/%ZZ')[2]).toBeUndefined()
    })

    it('decodes the text of an affixed splat behind a parser', () => {
      const { router, route } = createParsedRoute('/ab{$}')
      const [, params, winner] = router.getMatchedRoutes('/abx/%C3%A9')
      expect([winner?.id, params._splat]).toEqual([route.id, 'x/\u00e9'])
    })

    it('resumes at a parsed splat before copying the earlier bindings', () => {
      const rootRoute = new BaseRootRoute({})
      const keys: Array<Array<string>> = []
      const route = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/$org/files/{$}.txt',
        params: {
          parse: (params) => {
            keys.push(Object.keys(params))
            return params
          },
        },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([route]),
        history: createMemoryHistory(),
      })

      const [, params] = router.getMatchedRoutes('/acme/files/a%20b/c.TXT')
      expect(keys).toEqual([['org', '*', '_splat']])
      expect(Object.entries(params)).toEqual([
        ['org', 'acme'],
        ['*', 'a b/c'],
        ['_splat', 'a b/c'],
      ])
    })

    it('wildcard with params.parse falls back in fuzzy mode', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/files/$',
            fullPath: '/files/$',
            path: 'files/$',
            options: {
              params: {
                parse: parseWhen(({ _splat }) => !_splat!.includes('..')),
              },
            },
          },
          {
            id: '/files',
            fullPath: '/files',
            path: 'files',
          },
        ]),
      )

      expect(
        findRouteMatch('/files/docs/readme.txt', processedTree)?.route.id,
      ).toBe('/files/$')

      const result = findRouteMatch(
        '/files/../../secret/photo.jpg',
        processedTree,
        true,
      )
      expect(result?.route.id).toBe('/files')
      expect(result?.rawParams['**']).toBe('../../secret/photo.jpg')
    })

    it('index params.parse failure does not block wildcard sibling', () => {
      const { processedTree } = processRouteTree(
        root([
          {
            id: '/a/',
            fullPath: '/a/',
            path: 'a/',
            options: {
              params: {
                parse: () => false,
              },
            },
          },
          {
            id: '/a/$',
            fullPath: '/a/$',
            path: 'a/$',
          },
        ]),
      )

      const result = findRouteMatch('/a', processedTree)
      expect(result?.route.id).toBe('/a/$')
      expect(result?.rawParams).toEqual({ '*': '', _splat: '' })
    })
  })
})
