import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, notFound, retainSearchParams } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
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
    // Sharing the equal nested value with the previous page creates an object
    // without a prototype.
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

  test('an updater that changes its argument leaves the page alone', async () => {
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
      } as any) as any,
      history: createMemoryHistory({ initialEntries: ['/items/unknown/x'] }),
    })
    await router.load()
    expect(router.state.matches.at(-1)!.routeId).toBe('/404')
    expect(router.buildLocation({ to: './other' } as any).href).toBe(
      '/items/other',
    )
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

  test('hand the search to loaderDeps as an ordinary object', async () => {
    const { options, item, validateItem } = setup()
    const prototypes: Array<unknown> = []
    // The next search shares the equal filters with the current one.
    validateItem.mockImplementation((search) => ({
      page: Number(search.page ?? 1),
      filters: ['new'],
    }))
    item.options.loaderDeps = ({ search }: any) => {
      prototypes.push(Object.getPrototypeOf(search))
      return { page: search.page }
    }
    const router = createTestRouter(options)
    await router.load()
    for (const page of [3, 3, 4]) {
      await router.navigate({ to: '.', search: { page } } as any)
    }
    expect(prototypes.length).toBeGreaterThan(3)
    expect(new Set(prototypes)).toEqual(new Set([Object.prototype]))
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
