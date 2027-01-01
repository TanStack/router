import { afterEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, retainSearchParams } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRoute } from '../src'

afterEach(() => vi.restoreAllMocks())

function setup(isServer: boolean) {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const root = new BaseRootRoute({})
  const tenant = new BaseRoute({
    getParentRoute: () => root,
    path: '/$tenant',
  })
  const legacy = new BaseRoute({
    getParentRoute: () => tenant,
    path: '/404',
    loader: ({ params }) => params.tenant,
    staleTime: Infinity,
  })
  const history = createMemoryHistory({ initialEntries: ['/a/missing'] })
  const router = createTestRouter({
    routeTree: root.addChildren([tenant]),
    notFoundRoute: legacy,
    history,
    isServer,
    scrollRestoration: false,
  })
  return { router, history, legacy }
}

test.each([false, true])(
  'interpolates standalone fallback match IDs (server: %s)',
  (isServer) => {
    const { router, history, legacy } = setup(isServer)
    try {
      expect(legacy.originalIndex).toBe(99999999999)
      const first = router.matchRoutes('/a/missing', {}).at(-1)!
      const second = router.matchRoutes('/b/missing', {}).at(-1)!
      expect(first.routeId).toBe(legacy.id)
      expect(first.pathname).toBe('/a/404')
      expect(second.pathname).toBe('/b/404')
      expect(second.id).not.toBe(first.id)
      expect(second._strictParams).toEqual({ tenant: 'b' })
    } finally {
      history.destroy()
    }
  },
)

test.each([false, true])(
  'does not interpolate inherited properties on a miss (server: %s)',
  (isServer) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const root = new BaseRootRoute({})
    const fallback = new BaseRoute({
      getParentRoute: () => root,
      path: '/404/{-$constructor}',
    })
    const history = createMemoryHistory()
    const router = createTestRouter({
      routeTree: root,
      notFoundRoute: fallback,
      history,
      isServer,
    })
    try {
      const match = router.matchRoutes('/missing', {}).at(-1)!
      expect(match.routeId).toBe(fallback.id)
      expect(match.pathname).toBe('/404')
      expect(match.params).toEqual({})
    } finally {
      history.destroy()
    }
  },
)

test('does not reuse fallback params or loader data across tenants', async () => {
  const { router, history, legacy } = setup(false)
  try {
    await router.load()
    const first = router.state.matches.find(
      (match) => match.routeId === legacy.id,
    )!
    expect(first.params).toEqual({ tenant: 'a' })
    expect(first.loaderData).toBe('a')
    await router.navigate({ href: '/b/missing' })
    const second = router.state.matches.find(
      (match) => match.routeId === legacy.id,
    )!
    expect(second.id).not.toBe(first.id)
    expect(second.params).toEqual({ tenant: 'b' })
    expect(second.loaderData).toBe('b')
  } finally {
    history.destroy()
  }
})

test('the fallback stays for an unknown URL at another depth', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const root = new BaseRootRoute({})
  const posts = new BaseRoute({ getParentRoute: () => root, path: '/posts' })
  const loader = vi.fn(() => 'fallback data')
  const legacy = new BaseRoute({
    getParentRoute: () => root,
    path: '/404',
    loader,
    staleTime: Infinity,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([posts]),
    notFoundRoute: legacy,
    history: createMemoryHistory({ initialEntries: ['/missing'] }),
  })
  await router.load()
  expect(router.state.matches.map((match) => match.routeId)).toEqual([
    root.id,
    legacy.id,
  ])
  await router.navigate({ href: '/posts/missing' })
  expect(router.state.matches.map((match) => match.routeId)).toEqual([
    root.id,
    posts.id,
    legacy.id,
  ])
  expect(router.state.matches.at(-1)).toMatchObject({
    cause: 'stay',
    loaderData: 'fallback data',
  })
  expect(loader).toHaveBeenCalledTimes(1)
})

test('a fallback that is also a layout stays when its page changes', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const loader = vi.fn(() => ({}))
  const root = new BaseRootRoute({})
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
    loader,
    staleTime: Infinity,
    gcTime: 0,
  })
  const a = new BaseRoute({ getParentRoute: () => layout, path: '/a' })
  const b = new BaseRoute({ getParentRoute: () => layout, path: '/b' })
  const router = createTestRouter({
    routeTree: root.addChildren([layout.addChildren([a, b])]),
    notFoundRoute: layout as any,
    history: createMemoryHistory({ initialEntries: ['/layout/a'] }),
  })
  await router.load()
  await router.navigate({ to: '/layout/b' })
  expect(loader).toHaveBeenCalledTimes(1)
  expect(router.state.matches.map((match) => match.cause)).toEqual([
    'stay',
    'stay',
    'enter',
  ])
})

test('a link to an unknown URL follows the search rules of the fallback', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const root = new BaseRootRoute({
    validateSearch: (search: { lang?: string }) => search,
  })
  const posts = new BaseRoute({ getParentRoute: () => root, path: '/posts' })
  const legacy = new BaseRoute({
    getParentRoute: () => root,
    path: '/404',
    search: { middlewares: [retainSearchParams<{ lang?: string }>(['lang'])] },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([posts]),
    notFoundRoute: legacy,
    history: createMemoryHistory({ initialEntries: ['/posts?lang=de'] }),
  })
  await router.load()

  expect(router.buildLocation({ to: '/posts' }).href).toBe('/posts')
  expect(router.buildLocation({ to: '/missing' }).href).toBe('/missing?lang=de')
  expect(router.buildLocation({ to: '/posts/missing' }).href).toBe(
    '/posts/missing?lang=de',
  )
})

test('refreshes fallback segments when the route tree is replaced', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const root = new BaseRootRoute({})
  let parent: AnyRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/$tenant',
  })
  const legacy = new BaseRoute({
    getParentRoute: () => parent,
    path: '/404',
  })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createTestRouter<AnyRoute>({
    routeTree: root.addChildren([parent]),
    notFoundRoute: legacy,
    history,
    scrollRestoration: false,
  })
  try {
    expect(router.matchRoutes('/a/missing', {}).at(-1)?.pathname).toBe('/a/404')
    const nextRoot = new BaseRootRoute({})
    parent = new BaseRoute({
      getParentRoute: () => nextRoot,
      path: '/$org',
    })
    router.update({ routeTree: nextRoot.addChildren([parent]) })
    const match = router.matchRoutes('/b/missing', {}).at(-1)!
    expect(match.pathname).toBe('/b/404')
    expect(match._strictParams).toEqual({ org: 'b' })
  } finally {
    history.destroy()
  }
})
