import assert from 'node:assert/strict'
import {
  BaseRootRoute,
  BaseRoute,
  isNotFound,
  notFound,
} from '@tanstack/router-core'
import { createBenchHistory, createCoreBenchRouter } from './helpers.ts'
import type { AnyRouteMatch } from '@tanstack/router-core'

function createNavigationRouter(initialEntry: string) {
  const loads = { count: 0 }
  const root = new BaseRootRoute({
    beforeLoad: () => ({ tenant: 'acme' }),
  })

  const itemRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/items/$itemId',
    validateSearch: (search: Record<string, unknown>) => ({
      page: Number(search.page ?? 1),
      tab: typeof search.tab === 'string' ? search.tab : 'overview',
    }),
    loaderDeps: ({ search }) => ({
      page: search.page,
      tab: search.tab,
    }),
    beforeLoad: ({ params }) => ({
      itemKey: `item:${params.itemId}`,
    }),
    loader: ({ params, deps }) => ({
      load: ++loads.count,
      id: params.itemId,
      page: deps.page,
      tab: deps.tab,
    }),
  })

  const projectRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/orgs/$orgId/projects/$projectId',
    beforeLoad: ({ params }) => ({
      scope: `${params.orgId}/${params.projectId}`,
    }),
    loader: ({ params }) => ({
      load: ++loads.count,
      orgId: params.orgId,
      projectId: params.projectId,
    }),
  })

  const router = createCoreBenchRouter({
    routeTree: root.addChildren([itemRoute, projectRoute]),
    history: createBenchHistory(initialEntry),
    defaultGcTime: Infinity,
    defaultStaleTime: 0,
    defaultStaleReloadMode: 'blocking',
    defaultPreloadStaleTime: Infinity,
  })
  return { router, loads }
}

export const targets = [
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

const lap = [...targets, ...targets]
const end = '/orgs/globex/projects/delta'

export async function setupNavigation() {
  const { router, loads } = createNavigationRouter(end)
  await router.load()
  for (const target of targets) {
    await router.navigate({ ...target, replace: true })
  }
  for (const target of targets) {
    const location = router.buildLocation(target)
    assert.equal(router.matchRoutes(location)[1]?.status, 'success')
  }
  assert.equal(router.state.location.href, end)
  let start = 0

  return {
    router,
    hooks: {
      async: true,
      beforeEach() {
        start = loads.count
      },
      afterEach() {
        const { location, matches } = router.state
        assert.equal(location.href, end)
        assert.equal(router.history.length, 1)
        assert.equal(loads.count - start, 16)
        assert.equal(matches[1]?.status, 'success')
        assert.deepEqual(matches[1]?.loaderData, {
          orgId: 'globex',
          projectId: 'delta',
          load: start + 16,
        })
      },
    },
    async run() {
      for (const target of lap) {
        await router.navigate({ ...target, replace: true })
      }
    },
  }
}

export async function setupPreload() {
  const { router, loads } = createNavigationRouter('/items/0')
  await router.load()
  const results: Array<Array<AnyRouteMatch> | undefined> = []
  let start = 0

  return {
    router,
    hooks: {
      async: true,
      beforeEach() {
        router.clearCache()
        start = loads.count
        results.length = 0
      },
      afterEach() {
        assert.equal(results.length, 16)
        assert.equal(loads.count - start, 8)
        for (const [index, matches] of results.entries()) {
          const leaf = matches?.[1]
          assert.equal(matches?.[0]?.status, 'success')
          assert.equal(leaf?.status, 'success')
          // Each hit must return the corresponding first-pass loader result.
          assert.equal(
            leaf.loaderData.load,
            start + (index % targets.length) + 1,
          )
        }
      },
    },
    async run() {
      for (const target of lap) {
        results.push(await router.preloadRoute(target))
      }
    },
  }
}

export async function setupNotFound() {
  const root = new BaseRootRoute({})
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts',
    loader: () => 'posts',
    staleTime: Infinity,
    notFoundComponent: () => null,
  })
  const post = new BaseRoute({
    getParentRoute: () => posts,
    path: '$id',
    beforeLoad: ({ params }) => {
      if (params.id === 'guard') {
        throw notFound({ data: params.id })
      }
    },
    loader: ({ params }) => {
      if (params.id === 'missing') {
        throw notFound({ data: params.id })
      }
      return params.id
    },
  })
  const router = createCoreBenchRouter({
    routeTree: root.addChildren([posts.addChildren([post])]),
    history: createBenchHistory('/posts/valid'),
    defaultStaleReloadMode: 'blocking',
  })
  await router.load()
  const results: Array<AnyRouteMatch> = []
  const destinations = ['guard', 'valid', 'missing', 'valid']
  return {
    router,
    hooks: {
      async: true,
      beforeEach() {
        results.length = 0
      },
      afterEach() {
        assert.equal(results.length, 16)
        for (const [index, layout] of results.entries()) {
          const id = destinations[index % destinations.length]
          assert.equal(layout.loaderData, 'posts')
          if (id === 'valid') {
            assert.equal(layout.status, 'success')
            assert.equal(layout.error, undefined)
          } else {
            assert.ok(isNotFound(layout.error))
            assert.equal(layout.error.data, id)
          }
        }
      },
    },
    async run() {
      for (let i = 0; i < 4; i++) {
        for (const id of destinations) {
          await router.navigate({
            to: '/posts/$id',
            params: { id },
            replace: true,
          })
          results.push(router.state.matches[1]!)
        }
      }
    },
  }
}
