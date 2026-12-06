import { expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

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

test('dev SSR parity: isServer router skips structural sharing in parseLocation', () => {
  const rootRoute = new BaseRootRoute()
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const routeTree = rootRoute.addChildren([indexRoute])

  for (const entry of ['/?a=1', '/a b?a=1']) {
    const serverRouter = createTestRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [entry] }),
      isServer: true,
    })
    const firstServer = serverRouter.parseLocation(
      serverRouter.history.location,
    )
    const secondServer = serverRouter.parseLocation(
      {
        ...serverRouter.history.location,
        state: { ...firstServer.state },
      },
      firstServer,
    )
    expect(secondServer.search).not.toBe(firstServer.search)
    expect(secondServer.search).toEqual(firstServer.search)
    expect(secondServer.state).not.toBe(firstServer.state)
    expect(secondServer.state).toEqual(firstServer.state)

    const clientRouter = createTestRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [entry] }),
      isServer: false,
    })
    const firstClient = clientRouter.parseLocation(
      clientRouter.history.location,
    )
    const secondClient = clientRouter.parseLocation(
      {
        ...clientRouter.history.location,
        state: { ...firstClient.state },
      },
      firstClient,
    )
    expect(secondClient.search).toBe(firstClient.search)
    expect(secondClient.state).toBe(firstClient.state)
  }
})

test('dev SSR parity: isServer router skips structural sharing in matchRoutes for stay and new matches', async () => {
  const rootRoute = new BaseRootRoute()
  const itemRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$id',
    loaderDeps: ({ search }) => ({ ...search }),
  })
  const routeTree = rootRoute.addChildren([itemRoute])

  const serverRouter = createTestRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/items/42?tab=info'] }),
    isServer: true,
  })
  await serverRouter.load()
  const firstServerMatch = serverRouter.state.matches.find(
    (m) => m.routeId === itemRoute.id,
  )!

  const clientRouter = createTestRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/items/42?tab=info'] }),
    isServer: false,
  })
  await clientRouter.load()
  const firstClientMatch = clientRouter.state.matches.find(
    (m) => m.routeId === itemRoute.id,
  )!

  // Same matchId (`existingMatch` path): `search` skips nullReplaceEqualDeep on SSR.
  const serverStayExisting = serverRouter
    .matchRoutes(serverRouter.state.location)
    .find((m) => m.routeId === itemRoute.id)!
  expect(serverStayExisting.cause).toBe('stay')
  expect(serverStayExisting.search).not.toBe(firstServerMatch.search)
  expect(serverStayExisting.search).toEqual(firstServerMatch.search)

  const clientStayExisting = clientRouter
    .matchRoutes(clientRouter.state.location)
    .find((m) => m.routeId === itemRoute.id)!
  expect(clientStayExisting.cause).toBe('stay')
  expect(clientStayExisting.search).toBe(firstClientMatch.search)

  // Different matchId via changed `loaderDeps` (`!existingMatch && previousMatch`,
  // same `params`): `params` skips nullReplaceEqualDeep on SSR.
  const changedDepsLocation = serverRouter.parseLocation({
    href: '/items/42?tab=details',
    pathname: '/items/42',
    search: '?tab=details',
    hash: '',
    state: {} as any,
  })
  const serverStayNewDeps = serverRouter
    .matchRoutes(changedDepsLocation)
    .find((m) => m.routeId === itemRoute.id)!
  expect(serverStayNewDeps.cause).toBe('stay')
  expect(serverStayNewDeps.params).not.toBe(firstServerMatch.params)
  expect(serverStayNewDeps.params).toEqual(firstServerMatch.params)

  const clientStayNewDeps = clientRouter
    .matchRoutes(changedDepsLocation)
    .find((m) => m.routeId === itemRoute.id)!
  expect(clientStayNewDeps.cause).toBe('stay')
  expect(clientStayNewDeps.params).toBe(firstClientMatch.params)

  // Different matchId via changed path param (`!existingMatch && previousMatch`,
  // equal `search` and `loaderDeps`): both skip structural sharing on SSR.
  const changedParamLocation = serverRouter.parseLocation({
    href: '/items/43?tab=info',
    pathname: '/items/43',
    search: '?tab=info',
    hash: '',
    state: {} as any,
  })
  const serverStayNewParam = serverRouter
    .matchRoutes(changedParamLocation)
    .find((m) => m.routeId === itemRoute.id)!
  expect(serverStayNewParam.cause).toBe('stay')
  expect(serverStayNewParam.search).not.toBe(firstServerMatch.search)
  expect(serverStayNewParam.search).toEqual(firstServerMatch.search)
  expect(serverStayNewParam.loaderDeps).not.toBe(firstServerMatch.loaderDeps)
  expect(serverStayNewParam.loaderDeps).toEqual(firstServerMatch.loaderDeps)

  const clientStayNewParam = clientRouter
    .matchRoutes(changedParamLocation)
    .find((m) => m.routeId === itemRoute.id)!
  expect(clientStayNewParam.cause).toBe('stay')
  expect(clientStayNewParam.search).toBe(firstClientMatch.search)
  expect(clientStayNewParam.loaderDeps).toBe(firstClientMatch.loaderDeps)
})
