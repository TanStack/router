import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRoute } from '../src'

type Params = Record<string, string>
type Parse = (params: Params) => unknown

/** Declares a route: its path, or its ID when it starts with a word. */
function declare(
  name: string,
  parse?: Parse,
  children?: Array<(parent: AnyRoute) => AnyRoute>,
  priority?: number,
) {
  return (parent: AnyRoute): AnyRoute => {
    const route = new BaseRoute({
      getParentRoute: () => parent,
      ...(name.startsWith('/') ? { path: name } : { id: name }),
      ...(parse && { params: { parse, priority } }),
    } as any) as AnyRoute
    if (children) {
      route.addChildren(children.map((child) => child(route)))
    }
    return route
  }
}

function createRouter(
  routes: Array<(parent: AnyRoute) => AnyRoute>,
  url: string,
) {
  const root: AnyRoute = new BaseRootRoute({})
  root.addChildren(routes.map((route) => route(root)))
  return createTestRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: [url] }),
  })
}

/** The page that a URL opens, with its params. */
async function open(
  routes: Array<(parent: AnyRoute) => AnyRoute>,
  url: string,
) {
  const router = createRouter(routes, url)
  await router.load()
  const { fullPath, routeId, params, error } = router.state.matches.at(-1)!
  return error ? { error } : { page: fullPath, routeId, params }
}

/** Accepts only numbers, and does not convert them. */
const numeric =
  (name: string): Parse =>
  (params) =>
    /^\d+$/.test(params[name]!) && params

function permutations<T>(list: Array<T>): Array<Array<T>> {
  return list.length < 2
    ? [list]
    : list.flatMap((item, i) =>
        permutations(list.filter((_, other) => other !== i)).map((rest) => [
          item,
          ...rest,
        ]),
      )
}

describe('the names of params', () => {
  test('a route keeps the names of its own params', async () => {
    const routes = [
      declare('/$user', undefined, [declare('/posts', numeric('user'))]),
      declare('/$author/posts/$postId'),
    ]

    expect(await open(routes, '/7/posts/3')).toMatchObject({
      page: '/$author/posts/$postId',
      params: { author: '7', postId: '3' },
    })
  })
})

describe('the order of routes with a prefix or a suffix', () => {
  test.each(
    permutations(['/user-{$id}', '/team-{$id}', '/user-admin-{$id}']).map(
      (paths) => [paths],
    ),
  )('the longer prefix wins: %j', async (paths) => {
    expect(
      await open(
        paths.map((path) => declare(path)),
        '/user-admin-7',
      ),
    ).toMatchObject({ page: '/user-admin-{$id}', params: { id: '7' } })
  })
})

describe('a parser that returns false', () => {
  test.each(['admin', '_admin'])(
    'of the pathless layout %s only hides the routes in it',
    async (layout) => {
      const routes = [
        declare('/orgs/$orgId', undefined, [
          declare(layout, numeric('orgId'), [declare('/settings')]),
          declare('/members'),
        ]),
      ]

      expect(await open(routes, '/orgs/acme/members')).toMatchObject({
        page: '/orgs/$orgId/members',
      })
      expect(await open(routes, '/orgs/acme')).toMatchObject({
        page: '/orgs/$orgId',
      })
      expect(await open(routes, '/orgs/7/settings')).toMatchObject({
        page: '/orgs/$orgId/settings',
      })
    },
  )

  test('counts for the routes in a pathless layout without a parser', async () => {
    const routes = [
      declare('/$orgId', numeric('orgId'), [
        declare('_layout', undefined, [declare('/members')]),
      ]),
      declare('/$slug/members'),
    ]

    expect(await open(routes, '/acme/members')).toMatchObject({
      page: '/$slug/members',
      params: { slug: 'acme' },
    })
    expect(await open(routes, '/7/members')).toMatchObject({
      page: '/$orgId/members',
      params: { orgId: '7' },
    })
  })

  test('lets the parser of the next route of the same shape answer', async () => {
    const routes = [
      declare('/shop/$id', numeric('id')),
      declare(
        '/shop/$slug',
        (params) => /^[a-z]+$/.test(params.slug!) && params,
      ),
      declare('/shop/$'),
    ]

    expect(await open(routes, '/shop/7')).toMatchObject({ page: '/shop/$id' })
    expect(await open(routes, '/shop/shoes')).toMatchObject({
      page: '/shop/$slug',
    })
    expect(await open(routes, '/shop/A-1')).toMatchObject({ page: '/shop/$' })
  })

  test('does not hide a page below the same path that is not its child', async () => {
    const routes = [
      declare('/$org/settings', numeric('org')),
      declare('/$org/settings/public'),
    ]

    expect(await open(routes, '/acme/settings/public')).toMatchObject({
      page: '/$org/settings/public',
    })
  })

  test('lets another page with the same path answer', async () => {
    const routes = [
      declare('/$org', undefined, [
        declare('_beta', undefined, [declare('/search', numeric('org'))]),
        declare('_stable', undefined, [declare('/search')]),
      ]),
    ]

    expect(await open(routes, '/acme/search')).toMatchObject({
      routeId: '/$org/_stable/search',
    })
    expect(await open(routes, '/7/search')).toMatchObject({
      routeId: '/$org/_beta/search',
    })
  })
})

describe('the order of routes with a parser', () => {
  test.each([0, 1])(
    'they come before routes of the same shape without one (order %i)',
    async (first) => {
      const routes = [
        declare('/blog/$category/$slug'),
        declare(
          '/blog/$year/$month',
          ({ year, month }) =>
            /^\d{4}$/.test(year!) && /^\d\d$/.test(month!) && { year, month },
        ),
      ]
      const ordered = first ? [...routes].reverse() : routes

      expect(await open(ordered, '/blog/2024/05')).toMatchObject({
        page: '/blog/$year/$month',
        params: { year: '2024', month: '05' },
      })
      expect(await open(ordered, '/blog/news/hello')).toMatchObject({
        page: '/blog/$category/$slug',
        params: { category: 'news', slug: 'hello' },
      })
    },
  )

  test.each([0, 1])(
    'the higher `params.priority` comes first (order %i)',
    async (first) => {
      const parse: Parse = (params) => params
      const routes = [
        declare('/$a/$b', parse, undefined, 1),
        declare('/$c/$d', parse, undefined, 10),
      ]

      expect(
        await open(first ? [...routes].reverse() : routes, '/x/y'),
      ).toMatchObject({ page: '/$c/$d', params: { c: 'x', d: 'y' } })
    },
  )

  test.each([0, 1])(
    'the `params.priority` of a layout counts for its pages (order %i)',
    async (first) => {
      const parse: Parse = (params) => params
      const routes = [
        declare('/$orgId', parse, [declare('/settings')], 10),
        declare('/$slug/settings', parse, undefined, 1),
      ]

      expect(
        await open(first ? [...routes].reverse() : routes, '/7/settings'),
      ).toMatchObject({ page: '/$orgId/settings', params: { orgId: '7' } })
    },
  )

  test.each([0, 1])(
    'the higher `params.priority` of pathless layouts comes first (order %i)',
    async (first) => {
      const parse: Parse = (params) => params
      const layouts = [
        declare('_team', parse, [declare('/$team')], 1),
        declare('_user', parse, [declare('/$user')], 10),
      ]
      const routes = [
        declare('/$org', undefined, first ? layouts.reverse() : layouts),
      ]

      expect(await open(routes, '/acme/7')).toMatchObject({
        page: '/$org/$user',
        params: { org: 'acme', user: '7' },
      })
    },
  )

  test.each([0, 1])(
    'the index of a pathless layout with a parser comes first (order %i)',
    async (first) => {
      const pages = [
        declare('/'),
        declare('_member', numeric('org'), [declare('/')]),
      ]
      const routes = [
        declare('/$org', undefined, first ? pages.reverse() : pages),
      ]

      expect(await open(routes, '/7')).toMatchObject({
        routeId: '/$org/_member/',
      })
      expect(await open(routes, '/acme')).toMatchObject({ routeId: '/$org/' })
    },
  )

  test.each([0, 1])(
    'a parser beats a prefix for its own param (order %i)',
    async (first) => {
      const routes = [
        declare('/2{$rest}'),
        declare('/$year', ({ year }) => /^\d{4}$/.test(year!) && { year }),
      ]
      const ordered = first ? [...routes].reverse() : routes

      expect(await open(ordered, '/2024')).toMatchObject({ page: '/$year' })
      expect(await open(ordered, '/2nd')).toMatchObject({ page: '/2{$rest}' })
    },
  )

  test.each([0, 1])(
    'a prefix beats the parser of a later param (order %i)',
    async (first) => {
      const routes = [
        declare('/$topic/$slug', (params) => params),
        declare('/@{$user}/$post'),
      ]

      expect(
        await open(first ? [...routes].reverse() : routes, '/@ann/42'),
      ).toMatchObject({
        page: '/@{$user}/$post',
        params: { user: 'ann', post: '42' },
      })
    },
  )
})

describe('optional params', () => {
  test.each([0, 1])(
    'the index page of the URL wins over one below an optional param (order %i)',
    async (first) => {
      const routes = [declare('/posts/{-$category}/'), declare('/posts/')]

      expect(
        await open(first ? [...routes].reverse() : routes, '/posts'),
      ).toMatchObject({ page: '/posts/' })
    },
  )

  test('a text of the route wins over an optional param before it', async () => {
    const routes = [declare('/{-$locale}/docs/{-$section}/{-$page}')]

    expect(await open(routes, '/docs/docs')).toMatchObject({
      params: { section: 'docs' },
    })
  })

  test('a parser is asked once when every choice would tie', () => {
    const calls: Array<Params> = []
    const parse: Parse = (params) => {
      calls.push({ ...params })
      return params
    }
    const router = createRouter(
      [
        declare('/{-$a}', undefined, [
          declare('/{-$b}', undefined, [declare('/{-$c}', parse)]),
        ]),
      ],
      '/',
    )
    router.getMatchedRoutes('/1')

    expect(calls).toEqual([{ a: '1' }])
  })

  test('a required param before a splat wins over an optional param', async () => {
    const routes = [declare('/files/{-$drive}/$folder/$')]

    expect(await open(routes, '/files/photos/2026/cat.png')).toMatchObject({
      params: { folder: 'photos', _splat: '2026/cat.png' },
    })
  })
})

test('an empty segment of the URL is not a param', async () => {
  const routes = [declare('/shop/$id/reviews'), declare('/shop/$')]

  expect(await open(routes, '/shop//reviews')).toMatchObject({
    page: '/shop/$',
  })
})

test('a splat leaves nothing of the URL for a splat below it', async () => {
  const routes = [declare('/files/$', undefined, [declare('/{$}.txt')])]

  expect(await open(routes, '/files/notes/todo.txt')).toMatchObject({
    page: '/files/$',
    params: { _splat: 'notes/todo.txt' },
  })
})

test('a parser may write into its input', async () => {
  const routes = [
    declare('/list/$filter', (params) => {
      params.filter = JSON.parse(params.filter!)
      return params
    }),
  ]

  expect(
    await open(routes, `/list/${encodeURIComponent('{"open":true}')}`),
  ).toMatchObject({
    page: '/list/$filter',
    params: { filter: { open: true } },
  })
})

test('`matchRoute` does not match a URL with a malformed escape', async () => {
  const router = createRouter([declare('/posts/$postId')], '/posts/100%ZZ')
  await router.load()

  expect(router.matchRoute({ to: '/posts/$postId' } as any)).toBe(false)
})
