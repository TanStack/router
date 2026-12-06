import { expect, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import { benchLifecycle } from '../cpu-simulation'
import {
  benchName,
  consumeBenchValue,
  coreBenchOptions,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'
import type { AnyRouter } from '@tanstack/router-core'

function createNavigationRouteTree(staleTime: number) {
  const root = new BaseRootRoute({
    beforeLoad: () => ({ tenant: 'acme' }),
  })

  const itemRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/items/$itemId',
    staleTime,
    validateSearch: (search: Record<string, unknown>) => ({
      page: Number(search.page ?? 1),
      tab: typeof search.tab === 'string' ? search.tab : 'overview',
    }),
    loaderDeps: ({ search }: { search: { page: number; tab: string } }) => ({
      page: search.page,
      tab: search.tab,
    }),
    beforeLoad: ({ params }: { params: { itemId: string } }) => ({
      itemKey: `item:${params.itemId}`,
    }),
    loader: ({
      params,
      deps,
    }: {
      params: { itemId: string }
      deps: { page: number; tab: string }
    }) => ({
      id: params.itemId,
      page: deps.page,
      tab: deps.tab,
    }),
  } as any)

  const projectRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/orgs/$orgId/projects/$projectId',
    staleTime,
    beforeLoad: ({
      params,
    }: {
      params: { orgId: string; projectId: string }
    }) => ({
      scope: `${params.orgId}/${params.projectId}`,
    }),
    loader: ({ params }: { params: { orgId: string; projectId: string } }) => ({
      orgId: params.orgId,
      projectId: params.projectId,
    }),
  } as any)

  return root.addChildren([itemRoute, projectRoute])
}

const navigateTargets = [
  {
    to: '/items/$itemId',
    params: { itemId: '1' },
    search: { page: 1, tab: 'overview' },
  },
  {
    to: '/orgs/$orgId/projects/$projectId',
    params: { orgId: 'acme', projectId: 'alpha' },
  },
  {
    to: '/items/$itemId',
    params: { itemId: '2' },
    search: { page: 2, tab: 'specs' },
  },
  {
    to: '/orgs/$orgId/projects/$projectId',
    params: { orgId: 'acme', projectId: 'beta' },
  },
  {
    to: '/items/$itemId',
    params: { itemId: '3' },
    search: { page: 3, tab: 'reviews' },
  },
  {
    to: '/orgs/$orgId/projects/$projectId',
    params: { orgId: 'globex', projectId: 'gamma' },
  },
  {
    to: '/items/$itemId',
    params: { itemId: '4' },
    search: { page: 4, tab: 'overview' },
  },
  {
    to: '/orgs/$orgId/projects/$projectId',
    params: { orgId: 'globex', projectId: 'delta' },
  },
] as const

const NAVIGATIONS_PER_CALL = 16

function createNavigateScenario() {
  let router: AnyRouter | undefined

  return {
    before: async () => {
      const history = createBenchHistory('/items/1?page=1&tab=overview')
      router = createCoreBenchRouter({
        routeTree: createNavigationRouteTree(0),
        history,
      })
      await router.load()
      // Deterministic 1-step warm-up so initial state and caches are initialized.
      await router.navigate({
        ...(navigateTargets[1] as any),
        replace: true,
      })
      expect(router.state.location.pathname).toBe('/orgs/acme/projects/alpha')
      expect(router.history.length).toBe(1)
    },
    after: () => {
      if (router) {
        expect(router.history.length).toBe(1)
        router.history.destroy()
        router = undefined
      }
    },
    run: async () => {
      const currentRouter = router!
      let matchCount = 0
      for (let i = 0; i < NAVIGATIONS_PER_CALL; i++) {
        const target = navigateTargets[i % navigateTargets.length]!
        await currentRouter.navigate({
          ...(target as any),
          replace: true,
        })
        matchCount += currentRouter.state.matches.length
      }
      consumeBenchValue(matchCount)
    },
  }
}

function createPreloadScenario() {
  let router: AnyRouter | undefined

  return {
    before: async () => {
      const history = createBenchHistory('/items/0?page=1&tab=overview')
      router = createCoreBenchRouter({
        routeTree: createNavigationRouteTree(60_000),
        history,
        defaultPreloadStaleTime: 60_000,
      })
      await router.load()
    },
    after: () => {
      if (router) {
        router.history.destroy()
        router = undefined
      }
    },
    run: async () => {
      const currentRouter = router!
      currentRouter.clearCache()
      let preloadedMatches = 0
      // First pass populates cache (8 fresh preloads); second pass hits cache (8 cached preloads).
      for (let pass = 0; pass < 2; pass++) {
        for (const target of navigateTargets) {
          const matches = await currentRouter.preloadRoute(target as any)
          preloadedMatches += matches?.length ?? 0
        }
      }
      consumeBenchValue(preloadedMatches)
    },
  }
}

const navigateScenario = createNavigateScenario()
const preloadScenario = createPreloadScenario()

test('navigation: headless navigate replace + load cycle (16 navigations)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'navigation: headless navigate replace + load cycle (16 navigations)',
    ),
    benchLifecycle(navigateScenario),
    navigateScenario.run,
  ).run(coreBenchOptions)
})

test('navigation: headless preloadRoute fresh + cache hit (16 preloads)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'navigation: headless preloadRoute fresh + cache hit (16 preloads)',
    ),
    benchLifecycle(preloadScenario),
    preloadScenario.run,
  ).run(coreBenchOptions)
})
