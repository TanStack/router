import { expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, retainSearchParams } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

test('loader dependencies see the first materialized validator result', () => {
  let page = 0
  const root = new BaseRootRoute({
    validateSearch: () => ({
      get page() {
        return ++page
      },
    }),
    loaderDeps: ({ search }) => ({ page: search.page }),
  })
  const router = createTestRouter({
    routeTree: root,
    history: createMemoryHistory(),
  })
  expect(router.matchRoutes('/')[0]).toMatchObject({
    search: { page: 1 },
    loaderDeps: { page: 1 },
  })
})

test('routes without validators receive ordinary search objects even when no search was supplied', async () => {
  const root = new BaseRootRoute()
  const items = new BaseRoute({
    getParentRoute: () => root,
    path: '/items',
    loaderDeps: ({ search }) => Object.keys(search),
  })
  const router = createTestRouter({
    routeTree: root.addChildren([items]),
    history: createMemoryHistory({ initialEntries: ['/items?page=1'] }),
  })
  expect(router.matchRoutes('/items').at(-1)).toMatchObject({
    search: {},
    loaderDeps: [],
  })
  await router.load()
  for (const match of router.state.matches) {
    expect(match.search).toEqual({ page: 1 })
    expect(Object.getPrototypeOf(match.search)).toBe(Object.prototype)
  }
})

const path = '/parent/child?name=Alice&__proto__=%7B%22isAdmin%22%3Atrue%7D'

function createRouteTree() {
  const rootRoute = new BaseRootRoute()
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    beforeLoad: ({ search }): Record<string, unknown> => search,
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: ({ context }) => ({
      name: context.name,
      access: context.isAdmin ? 'admin' : 'visitor',
    }),
  })

  return {
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    childRoute,
  }
}

test('search-derived ancestor context does not grant inherited properties to a client loader', async () => {
  const { routeTree, childRoute } = createRouteTree()
  const router = createTestRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    isServer: false,
  })

  await router.load()

  expect(
    router.state.matches.find((match) => match.routeId === childRoute.id)
      ?.loaderData,
  ).toEqual({ name: 'Alice', access: 'visitor' })
})

test('search-derived ancestor context does not grant inherited properties to an SSR loader', async () => {
  const { routeTree, childRoute } = createRouteTree()
  const router = createTestRouter({ routeTree, isServer: true })

  const response = await loadServerResponse(router, path)

  expect(response.status).toBe(200)
  expect(
    router.state.matches.find((match) => match.routeId === childRoute.id)
      ?.loaderData,
  ).toEqual({ name: 'Alice', access: 'visitor' })
})

test('SSR strict search validation does not hijack prototype via __proto__ query param', async () => {
  const rootRoute = new BaseRootRoute({
    validateSearch: (s: Record<string, unknown>) => ({ ...s }),
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: (s: Record<string, unknown>) =>
      s.isAdmin === true ? { isAdmin: true } : {},
    search: {
      middlewares: [retainSearchParams(['isAdmin'] as any)],
    },
    loader: ({ deps }) => deps,
  })
  const routeTree = rootRoute.addChildren([childRoute])
  const router = createTestRouter({
    routeTree,
    isServer: true,
    search: { strict: true },
  })

  const response = await loadServerResponse(
    router,
    '/?__proto__=%7B%22isAdmin%22%3Atrue%7D&name=Alice',
  )

  expect(response.status).toBe(200)
  expect(response.headers.get('location')).toBeNull()
  expect((Object.prototype as any).isAdmin).toBeUndefined()
  const match = router.state.matches.find((m) => m.routeId === childRoute.id)
  expect(match).toBeDefined()
  expect(Object.getPrototypeOf(match!.search)).toBe(Object.prototype)
  expect((match!.search as any).isAdmin).toBeUndefined()
})

test('SSR default search accumulation does not hijack prototype via nested JSON __proto__', async () => {
  const rootRoute = new BaseRootRoute({
    validateSearch: (s: Record<string, unknown>) =>
      s.filter && typeof s.filter === 'object'
        ? (s.filter as Record<string, unknown>)
        : {},
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: (s: Record<string, unknown>) =>
      s.isAdmin === true ? { isAdmin: true } : {},
  })
  const routeTree = rootRoute.addChildren([childRoute])
  const router = createTestRouter({ routeTree, isServer: true })

  const response = await loadServerResponse(
    router,
    '/?filter=%7B%22__proto__%22%3A%7B%22isAdmin%22%3Atrue%7D%7D',
  )

  expect(response.status).toBe(307)
  const location = response.headers.get('location')
  expect(location).not.toBeNull()
  expect(location).not.toContain('isAdmin=true')
  expect((Object.prototype as any).isAdmin).toBeUndefined()
  const built = router.buildLocation({ to: '/', search: true })
  expect(Object.getPrototypeOf(built.search)).toBe(Object.prototype)
  expect((built.search as any).isAdmin).toBeUndefined()
  const match = router
    .matchRoutes(router.latestLocation)
    .find((m) => m.routeId === childRoute.id)
  expect(match).toBeDefined()
  expect(Object.getPrototypeOf(match!.search)).toBe(Object.prototype)
  expect((match!.search as any).isAdmin).toBeUndefined()
})

test('SSR path parameters keep null prototypes and resist __proto__/constructor payloads', async () => {
  const rootRoute = new BaseRootRoute()
  const protoParamRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/p/$__proto__',
  })
  const ctorParamRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/c/$constructor',
  })
  const splatRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/files/$',
  })
  const parsedParamRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parsed/$id',
    params: {
      parse: () => JSON.parse('{"__proto__":{"isAdmin":true},"id":"123"}'),
    },
  })
  const routeTree = rootRoute.addChildren([
    protoParamRoute,
    ctorParamRoute,
    splatRoute,
    parsedParamRoute,
  ])

  for (const [url, route] of [
    ['/p/evil', protoParamRoute],
    ['/c/evil', ctorParamRoute],
    ['/files/__proto__/polluted', splatRoute],
    ['/parsed/123', parsedParamRoute],
  ] as const) {
    const router = createTestRouter({ routeTree, isServer: true })
    const response = await loadServerResponse(router, url)
    expect(response.status).toBe(200)
    const match = router.state.matches.find((m) => m.routeId === route.id)
    expect(match).toBeDefined()
    expect(Object.getPrototypeOf(match!.params)).toBeNull()
    expect((match!.params as any).isAdmin).toBeUndefined()
  }
  expect((Object.prototype as any).isAdmin).toBeUndefined()
  expect((Object.prototype as any).polluted).toBeUndefined()
})

test('validateSearch receives Object.prototype in matchRoutes and buildLocation while resisting __proto__ hijacking', async () => {
  const receivedPrototypes: Array<unknown> = []
  const rootRoute = new BaseRootRoute({
    validateSearch: (search: Record<string, unknown>) => {
      receivedPrototypes.push(Object.getPrototypeOf(search))
      return { ...search }
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: (search: Record<string, unknown>) => {
      receivedPrototypes.push(Object.getPrototypeOf(search))
      return {
        page:
          Object.prototype.hasOwnProperty.call(search, 'page') &&
          search.hasOwnProperty('page')
            ? Number(search.page)
            : 1,
        sort: search.hasOwnProperty('sort') ? String(search.sort) : 'asc',
        ...(search.isAdmin === true ? { isAdmin: true } : {}),
      }
    },
  })
  const routeTree = rootRoute.addChildren([childRoute])
  const history = createMemoryHistory({
    initialEntries: ['/?page=2&__proto__=%7B%22isAdmin%22%3Atrue%7D'],
  })
  const router = createTestRouter({
    routeTree,
    history,
    search: { strict: true },
    isServer: false,
  })

  await router.load()

  const built = router.buildLocation({
    to: '/',
    search: true,
    _includeValidateSearch: true,
  })
  expect(receivedPrototypes.length).toBeGreaterThanOrEqual(4)
  for (const proto of receivedPrototypes) {
    expect(proto).toBe(Object.prototype)
  }
  expect(Object.getPrototypeOf(built.search)).toBe(Object.prototype)
  expect((built.search as any).page).toBe(2)
  expect((built.search as any).sort).toBe('asc')
  expect((built.search as any).isAdmin).toBeUndefined()
  expect((Object.prototype as any).isAdmin).toBeUndefined()

  const builtLoose = router.buildLocation({
    to: '/',
    search: true,
  })
  expect(Object.getPrototypeOf(builtLoose.search)).toBe(Object.prototype)
  expect((builtLoose.search as any).page).toBe(2)
  expect((builtLoose.search as any).sort).toBe('asc')
  expect((builtLoose.search as any).isAdmin).toBeUndefined()
})

test('strict search validation without middleware and client buildLocation resist __proto__ hijacking', async () => {
  const rootRoute = new BaseRootRoute({
    validateSearch: (s: Record<string, unknown>) => ({ ...s }),
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: (s: Record<string, unknown>) =>
      s.isAdmin === true ? { isAdmin: true } : { page: 1 },
  })
  const routeTree = rootRoute.addChildren([childRoute])
  const history = createMemoryHistory({
    initialEntries: ['/?__proto__=%7B%22isAdmin%22%3Atrue%7D&page=1'],
  })
  const router = createTestRouter({
    routeTree,
    history,
    search: { strict: true },
    isServer: false,
  })

  await router.load()
  const built = router.buildLocation({
    to: '/',
    search: true,
    _includeValidateSearch: true,
  })
  expect(Object.getPrototypeOf(built.search)).toBe(Object.prototype)
  expect((built.search as any).isAdmin).toBeUndefined()
  expect((built.search as any).page).toBe(1)
  expect((Object.prototype as any).isAdmin).toBeUndefined()
})
