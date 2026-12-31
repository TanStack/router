import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, notFound, retainSearchParams } from '../src'
import { hydrate } from '../src/ssr/client'
import {
  createTestRouter,
  dehydrateToBootstrap,
  loadServerResponse,
} from './routerTestUtils'
import type { AnyRouter } from '../src'

function setup(initialEntry = '/items/1?page=2') {
  const validateRoot = vi.fn((search: Record<string, unknown>) => ({
    theme: String(search.theme ?? 'light'),
  }))
  const validateItem = vi.fn((search: Record<string, unknown>) => ({
    page: Number(search.page ?? 1),
  }))
  const root = new BaseRootRoute({ validateSearch: validateRoot })
  const items = new BaseRoute({ getParentRoute: () => root, path: '/items' })
  const item = new BaseRoute({
    getParentRoute: () => items,
    path: '$id',
    validateSearch: validateItem,
    params: {
      parse: ({ id }: { id: string }) => ({ id: Number(id) }),
      stringify: ({ id }) => ({ id: `${id}` }),
    },
  })
  const details = new BaseRoute({
    getParentRoute: () => item,
    path: 'details',
  })
  const other = new BaseRoute({ getParentRoute: () => root, path: '/other' })
  const options = {
    routeTree: root.addChildren([
      items.addChildren([item.addChildren([details])]),
      other,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  }
  const clear = () => {
    validateRoot.mockClear()
    validateItem.mockClear()
  }
  return { options, validateRoot, validateItem, clear, item }
}

/** Reads the path, the search and the params of the current location. */
function buildRelative(router: AnyRouter) {
  const seen: { search?: unknown; params?: unknown } = {}
  const location = router.buildLocation({
    to: './details',
    search: (search: unknown) => {
      seen.search = search
      return search
    },
    params: (params: unknown) => {
      seen.params = { ...(params as object) }
      return params
    },
  } as any)
  return { ...seen, href: location.href }
}

describe('building from the current location', () => {
  test('uses the matches of its load', async () => {
    const { options, validateRoot, validateItem, clear } = setup()
    const router = createTestRouter(options)
    await router.load()
    clear()

    for (let repeat = 0; repeat < 2; repeat++) {
      expect(buildRelative(router)).toEqual({
        href: '/items/1/details?page=2&theme=light',
        search: { page: 2, theme: 'light' },
        params: { id: 1 },
      })
    }
    expect(validateRoot).not.toHaveBeenCalled()
    expect(validateItem).not.toHaveBeenCalled()
  })

  test('uses the matches of its hydration', async () => {
    const url = '/items/1?page=2&theme=light'
    const setupPage = () => {
      const page = setup(url)
      // The browser loads the rest of the page.
      Object.assign(page.item.options, { ssr: false, loader: () => 'data' })
      return page
    }
    const server = createTestRouter({ ...setupPage().options, isServer: true })
    vi.stubGlobal('$_TSR', await dehydrateToBootstrap(server, { routes: {} }))
    const { options, validateRoot, validateItem, clear } = setupPage()
    const router = createTestRouter(options)
    await hydrate(router)
    vi.unstubAllGlobals()
    clear()

    const href = '/items/1/details?page=2&theme=light'
    expect(buildRelative(router).href).toBe(href)
    // The first load continues with the same matches.
    await router.load()
    expect(router.state.matches.at(-1)!.loaderData).toBe('data')
    expect(buildRelative(router).href).toBe(href)
    expect(validateRoot).not.toHaveBeenCalled()
    expect(validateItem).not.toHaveBeenCalled()
  })

  test('matching it by hand changes nothing', async () => {
    const { options, item } = setup()
    const router = createTestRouter(options)
    await router.load()
    // Like after a sign-in, the validator has another answer from now on.
    item.options.validateSearch = (() => ({ page: 100 })) as any
    expect(router.matchRoutes(router.latestLocation).at(-1)!.search).toEqual({
      page: 100,
      theme: 'light',
    })
    expect(buildRelative(router).search).toEqual({ page: 2, theme: 'light' })
    await router.invalidate()
    expect(buildRelative(router).search).toEqual({ page: 100, theme: 'light' })
  })

  test('a preload in between changes nothing', async () => {
    const { options, validateItem, clear } = setup()
    const router = createTestRouter(options)
    await router.load()
    await router.preloadRoute({ to: '/other' } as any)
    clear()

    expect(buildRelative(router).href).toBe(
      '/items/1/details?page=2&theme=light',
    )
    expect(validateItem).not.toHaveBeenCalled()
  })

  test('works for a location that no load has matched', async () => {
    const { options } = setup()
    const router = createTestRouter(options)
    // Nothing is loaded yet.
    expect(buildRelative(router).href).toBe(
      '/items/1/details?page=2&theme=light',
    )
    await router.load()

    const from = router.buildLocation({
      to: '/items/$id',
      params: { id: 7 },
      search: { page: 5, theme: 'dark' },
    } as any)
    for (let repeat = 0; repeat < 2; repeat++) {
      expect(
        router.buildLocation({
          to: './details',
          search: true,
          _fromLocation: from,
        } as any).href,
      ).toBe('/items/7/details?page=5&theme=dark')
      expect(buildRelative(router).href).toBe(
        '/items/1/details?page=2&theme=light',
      )
    }
  })

  test('follows a navigation as soon as it starts', async () => {
    const { options } = setup()
    const router = createTestRouter(options)
    await router.load()
    const navigation = router.navigate({
      to: '/items/$id',
      params: { id: 3 },
      search: { page: 9, theme: 'dark' },
    } as any)
    expect(buildRelative(router)).toEqual({
      href: '/items/3/details?page=9&theme=dark',
      search: { page: 9, theme: 'dark' },
      params: { id: 3 },
    })
    await navigation
    expect(buildRelative(router).href).toBe(
      '/items/3/details?page=9&theme=dark',
    )
  })

  test('follows another history of the router', async () => {
    const { options } = setup()
    const router = createTestRouter(options)
    await router.load()
    const history = createMemoryHistory({ initialEntries: ['/items/4?page=8'] })
    router.update({ history })
    await router.navigate({ to: './details', search: true } as any)
    expect(history.location.href).toBe('/items/4/details?page=8&theme=light')
  })

  test('hands out the search as an ordinary object', async () => {
    const { options, item } = setup()
    item.options.validateSearch = (({ page }: { page: number }) => ({
      page,
      tags: ['a'],
    })) as any
    const router = createTestRouter(options)
    await router.load()
    await router.navigate({ search: { page: 3, theme: 'light' } } as any)
    const { search } = buildRelative(router)
    expect(search).toEqual({ page: 3, theme: 'light', tags: ['a'] })
    expect(Object.getPrototypeOf(search)).toBe(Object.prototype)
  })

  test('an updater that changes its argument leaves the page and other links alone', async () => {
    const { options } = setup()
    const router = createTestRouter(options)
    await router.load()
    const location = router.buildLocation({
      to: '.',
      search: (search: Record<string, unknown>) => {
        delete search.page
        return search
      },
    } as any)
    expect(location.search).toEqual({ theme: 'light' })
    expect(router.state.matches.at(-1)!.search).toEqual({
      page: 2,
      theme: 'light',
    })
    expect(router.buildLocation({ to: '.', search: true } as any).href).toBe(
      '/items/1?page=2&theme=light',
    )
  })

  test('uses a rebuilt route tree', async () => {
    const { options, item } = setup()
    const router = createTestRouter(options)
    await router.load()
    expect(buildRelative(router).search).toEqual({ page: 2, theme: 'light' })

    item.options.validateSearch = (() => ({ page: 100 })) as any
    router.setRoutes(router.buildRouteTree())
    expect(buildRelative(router).search).toEqual({ page: 100, theme: 'light' })
  })

  test('skips what a route rejects', async () => {
    const root = new BaseRootRoute({
      validateSearch: () => ({ root: true }),
    })
    const item = new BaseRoute({
      getParentRoute: () => root,
      path: '/items/$id',
      validateSearch: () => {
        throw new Error('invalid search')
      },
      params: {
        parse: () => {
          throw notFound()
        },
      },
    } as any)
    const router = createTestRouter({
      routeTree: root.addChildren([item]),
      history: createMemoryHistory({ initialEntries: ['/items/1?page=2'] }),
    })
    const seen: Array<unknown> = []
    router.buildLocation({
      to: '.',
      search: (search: unknown) => {
        seen.push(search)
        return {}
      },
      params: (params: unknown) => {
        seen.push(params)
        return {}
      },
    } as any)
    expect(seen).toEqual(
      expect.arrayContaining([{ id: '1' }, { page: 2, root: true }]),
    )
  })

  test('starts at the deepest route of the path below a legacy not-found route', async () => {
    const root = new BaseRootRoute({})
    const items = new BaseRoute({ getParentRoute: () => root, path: '/items' })
    const other = new BaseRoute({
      getParentRoute: () => items,
      path: 'other',
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const router = createTestRouter({
      routeTree: root.addChildren([items.addChildren([other])]),
      notFoundRoute: new BaseRoute({
        getParentRoute: () => root,
        id: '404',
        validateSearch: () => ({ missing: true }),
      } as any) as any,
      history: createMemoryHistory({
        initialEntries: ['/items/unknown/x?a=1'],
      }),
    })
    await router.load()
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: '/404',
      search: { a: 1, missing: true },
    })
    expect(
      router.buildLocation({ to: './other', search: true } as any).href,
    ).toBe('/items/other?a=1')
    vi.restoreAllMocks()
  })
})

test('links and matchRoute share one match of the current location after an update of the router', async () => {
  const { options, validateRoot, clear } = setup()
  // Every location that is built reads the current search.
  options.routeTree.options.search = {
    middlewares: [retainSearchParams(['theme'])],
  }
  const router = createTestRouter(options)
  await router.load()
  // Every render of a router provider does this.
  router.update({ ...router.options, context: {} })
  clear()
  for (let row = 0; row < 5; row++) {
    router.buildLocation({
      to: '/other',
      _fromLocation: router.stores.location.get(),
    } as any)
    router.matchRoute({ to: '/other' } as any)
  }
  // The update has parsed the URL again.
  expect(validateRoot).toHaveBeenCalledTimes(1)
})

describe('the matches of the next page', () => {
  test('keep params and search that are equal', async () => {
    const { options, item } = setup()
    // Another page is another match of the route.
    item.options.loaderDeps = ({ search }: any) => ({ page: search.page })
    const router = createTestRouter(options)
    await router.load()
    const first = router.state.matches
    await router.navigate({
      to: '/items/$id',
      params: { id: 1 },
      search: { page: 3, theme: 'light' },
    } as any)
    const second = router.state.matches
    expect(second[2]!.search).toEqual({ page: 3, theme: 'light' })
    second.forEach((match, index) => {
      expect(match.params).toBe(first[index]!.params)
    })
    await router.navigate({
      to: '/items/$id',
      params: { id: 2 },
      search: { page: 3, theme: 'light' },
    } as any)
    const third = router.state.matches
    expect(third[2]!.params).toEqual({ id: 2 })
    third.forEach((match, index) => {
      expect(match.search).toBe(second[index]!.search)
    })
  })

  test('have an ordinary search object when they keep a nested value', async () => {
    const { options, item, validateItem } = setup()
    const loader = vi.fn()
    Object.assign(item.options, {
      loaderDeps: ({ search }: any) => ({ ...search, fields: ['id'] }),
      loader: ({ deps }: any) => loader(deps),
    })
    validateItem.mockImplementation((search) => ({
      page: Number(search.page ?? 1),
      filters: { color: 'red' },
    }))
    const router = createTestRouter(options)
    await router.load()
    const first = router.state.matches.at(-1)!.search
    // The own `__proto__` key must not become the prototype.
    router.history.push('/items/1?page=3&__proto__=%7B%22admin%22%3Atrue%7D')
    await router.load()
    const { search } = router.state.matches.at(-1)!
    expect(search.filters).toBe(first.filters)
    expect(search.hasOwnProperty('page')).toBe(true)
    expect(Object.getPrototypeOf(search)).toBe(Object.prototype)
    expect(loader).toHaveBeenCalledTimes(2)
    for (const data of [search, loader.mock.lastCall![0]]) {
      expect(data.admin).toBeUndefined()
      expect(Object.keys(data)).toContain('__proto__')
    }
  })

  test('have ordinary nested objects when a navigation keeps a part of one', async () => {
    const root = new BaseRootRoute({})
    const router = createTestRouter({
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => root, path: '/shop' }),
      ]),
      history: createMemoryHistory({
        initialEntries: [
          '/shop?filter={"color":"red","range":{"min":1,"max":5}}',
        ],
      }),
    })
    await router.load()
    const first = router.state.matches.at(-1)!.search
    await router.navigate({
      to: '/shop',
      search: { filter: { color: 'blue', range: { min: 1, max: 5 } } },
    } as any)
    const { filter } = router.state.matches.at(-1)!.search
    expect(filter.range).toBe(first.filter.range)
    expect(filter.hasOwnProperty('color')).toBe(true)
    expect(filter).toStrictEqual({ color: 'blue', range: { min: 1, max: 5 } })
  })

  // `copy['__proto__'] = value` would change the prototype of an ordinary copy,
  // and `filter.isAdmin` would be true.
  test('keep a `__proto__` key in a nested object of the URL as data', async () => {
    const getUrl = (color: string) =>
      `/shop?filter={"color":"${color}","range":{"min":1},"__proto__":{"isAdmin":true}}`
    const root = new BaseRootRoute({})
    const router = createTestRouter({
      routeTree: root.addChildren([
        new BaseRoute({ getParentRoute: () => root, path: '/shop' }),
      ]),
      history: createMemoryHistory({ initialEntries: [getUrl('red')] }),
    })
    await router.load()
    const { range } = router.state.matches.at(-1)!.search.filter
    router.history.push(getUrl('blue'))
    await router.load()
    const { location, matches } = router.state
    for (const { filter } of [location.search, matches.at(-1)!.search] as any) {
      expect(filter.range).toBe(range)
      expect(filter.isAdmin).toBeUndefined()
      expect(Object.keys(filter)).toEqual(['color', 'range', '__proto__'])
    }
  })

  test('keep their search when loaderDeps changes its argument', async () => {
    const { options, item } = setup('/items/1?page=2&tab=info')
    item.options.loaderDeps = ({ search }: any) => {
      delete search.tab
      return search
    }
    const router = createTestRouter(options)
    await router.load()
    expect(router.state.matches.map((match) => match.search.tab)).toEqual([
      'info',
      'info',
      'info',
    ])
    expect(router.state.matches.at(-1)!.loaderDeps).toEqual({
      page: 2,
      theme: 'light',
    })
  })

  test('follow the page when an application changes the list of matches', async () => {
    const { options } = setup()
    const router = createTestRouter(options)
    await router.load()
    // `reverse` changes the array it is called on.
    router.state.matches.reverse()
    await router.navigate({ to: '.', search: { page: 3 } } as any)
    expect(
      router.state.matches.map(({ routeId, cause }) => [routeId, cause]),
    ).toEqual([
      ['__root__', 'stay'],
      ['/items', 'stay'],
      ['/items/$id', 'stay'],
    ])
  })

  test('have a search when a pathname is matched without one', () => {
    const { options } = setup()
    const router = createTestRouter(options)
    expect(router.matchRoutes('/items/1').map((match) => match.search)).toEqual(
      [{ theme: 'light' }, { theme: 'light' }, { page: 1, theme: 'light' }],
    )
    const plain = createTestRouter({ routeTree: new BaseRootRoute({}) })
    expect(plain.matchRoutes('/')[0]!.search).toEqual({})
  })
})

test('a validator that changes its argument leaves the location and its parent alone', async () => {
  const root = new BaseRootRoute({
    validateSearch: (search: Record<string, unknown>) => ({
      theme: String(search.theme ?? 'light'),
    }),
  })
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    validateSearch: (search: Record<string, unknown>) => {
      delete search.theme
      search.extra = true
      return { page: Number(search.page) }
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({
      initialEntries: ['/page?theme=dark&page=1'],
    }),
  })
  await router.load()
  expect(router.state.location.search).toEqual({ theme: 'dark', page: 1 })
  expect(router.state.matches.map((match) => match.search)).toEqual([
    { theme: 'dark', page: 1 },
    { theme: 'dark', page: 1 },
  ])
})

test('matchRoute resolves a relative path without from at the root', async () => {
  const root = new BaseRootRoute({})
  const items = new BaseRoute({ getParentRoute: () => root, path: '/items' })
  const item = new BaseRoute({ getParentRoute: () => items, path: '$id' })
  const router = createTestRouter({
    routeTree: root.addChildren([items.addChildren([item])]),
    history: createMemoryHistory({ initialEntries: ['/items/1'] }),
  })
  await router.load()
  expect(router.matchRoute({ to: 'items/$id' } as any)).toEqual({ id: '1' })
  expect(router.matchRoute({ to: '$id' } as any)).toBe(false)
  expect(router.matchRoute({ to: '$id', from: '/items' } as any)).toEqual({
    id: '1',
  })
})

test('matchRoute builds the link from the location that it compares it with', async () => {
  let finishGuard: (() => void) | undefined
  const root = new BaseRootRoute({
    validateSearch: (search: Record<string, unknown>) => ({
      tab: String(search.tab),
    }),
    search: { middlewares: [retainSearchParams(['tab'])] },
  })
  const items = new BaseRoute({
    getParentRoute: () => root,
    path: '/items',
    beforeLoad: ({ search }) =>
      search.tab === 'b'
        ? new Promise<void>((resolve) => {
            finishGuard = resolve
          })
        : undefined,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([items]),
    history: createMemoryHistory({ initialEntries: ['/items?tab=a'] }),
  })
  await router.load()
  const navigation = router.navigate({ to: '/items', search: { tab: 'b' } })
  await vi.waitFor(() => expect(finishGuard).toBeDefined())
  expect(router.state.status).toBe('pending')

  // The link has no tab of its own.
  for (const search of [undefined, (prev: object) => prev, true]) {
    const link = { to: '/items', search } as any
    expect(router.matchRoute(link)).toEqual({})
    expect(router.matchRoute(link, { pending: true })).toEqual({})
  }
  // The page on screen still shows the first tab.
  const first = { to: '/items', search: { tab: 'a' } } as any
  const second = { to: '/items', search: { tab: 'b' } } as any
  expect(router.matchRoute(first)).toEqual({})
  expect(router.matchRoute(first, { pending: true })).toBe(false)
  expect(router.matchRoute(second)).toBe(false)
  expect(router.matchRoute(second, { pending: true })).toEqual({})

  finishGuard!()
  await navigation
  expect(router.matchRoute({ to: '/items' } as any)).toEqual({})
  expect(router.matchRoute(first)).toBe(false)
  expect(router.matchRoute(second)).toEqual({})
})

test('the context of the last load is neither handed to guards nor lost for readers', async () => {
  const seen: Array<unknown> = []
  const root = new BaseRootRoute({
    beforeLoad: ({ matches }) => {
      seen.push(matches.map((match) => match.context))
      return { user: 'user' }
    },
  })
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    beforeLoad: () => ({ secret: 'secret' }),
  })
  const router = createTestRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/page'] }),
  })
  await router.load()
  expect(router.matchRoutes('/page').map((match) => match.context)).toEqual([
    { user: 'user' },
    { user: 'user', secret: 'secret' },
  ])
  await router.invalidate()
  expect(seen).toEqual([
    [{}, {}],
    [{}, {}],
  ])
})

test('a server load validates the search to match it and once more for its URL', async () => {
  const { options, validateItem } = setup()
  const router = createTestRouter({ ...options, isServer: true })
  await loadServerResponse(router, '/items/1?page=2&theme=light')
  expect(router.state.matches.at(-1)!.search).toEqual({
    page: 2,
    theme: 'light',
  })
  expect(validateItem).toHaveBeenCalledTimes(2)
})
