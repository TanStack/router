import { batch, createAtom } from '@tanstack/store'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, RouterCore } from '@tanstack/router-core'
import type { RouterHistory } from '@tanstack/history'
import type {
  AnyRoute,
  GetStoreConfig,
  RouterConstructorOptions,
} from '@tanstack/router-core'

const getStoreConfig: GetStoreConfig = () => ({
  createMutableStore: createAtom,
  createReadonlyStore: createAtom,
  batch,
})

export function createCoreBenchRouter<TRouteTree extends AnyRoute>(
  options: RouterConstructorOptions<
    TRouteTree,
    'never',
    false,
    RouterHistory,
    Record<string, unknown>
  >,
) {
  return new RouterCore(
    {
      ...options,
      origin: 'http://localhost',
      scrollRestoration: false,
    },
    getStoreConfig,
  )
}

export const coreBenchOptions = {
  warmupTime: 250,
  time: 1_500,
  throws: true,
}

// Module-scoped sink prevents V8/TurboFan dead-code elimination of pure calls.
let benchmarkSink = 0

export function consumeBenchValue(value: number) {
  benchmarkSink = (benchmarkSink + value) | 0
  return benchmarkSink
}

export function createMixedRouteTree(count = 100) {
  const root = new BaseRootRoute({
    validateSearch: (search: Record<string, unknown>) => ({
      page: Number(search.page ?? 1),
      filter: typeof search.filter === 'string' ? search.filter : 'all',
    }),
  })

  const children: Array<AnyRoute> = []
  for (let index = 0; index < count; index++) {
    const bucket = index % 4
    const path =
      bucket === 0
        ? `/static-${index}/overview`
        : bucket === 1
          ? `/orgs/$orgId/items-${index}/$itemId`
          : bucket === 2
            ? `/catalog-${index}/{-$locale}/pre{$slug}post`
            : `/files-${index}/prefix{$}.txt`

    children.push(
      new BaseRoute({
        getParentRoute: () => root,
        path,
      }),
    )
  }

  return root.addChildren(children)
}

export function createNestedRouteTree(groups = 10, childrenPerGroup = 9) {
  const root = new BaseRootRoute({})
  const groupRoutes: Array<AnyRoute> = []

  for (let group = 0; group < groups; group++) {
    const parent = new BaseRoute({
      getParentRoute: () => root,
      path: `/orgs/group-${group}/$orgId`,
    })
    const leafRoutes: Array<AnyRoute> = []
    for (let index = 0; index < childrenPerGroup; index++) {
      leafRoutes.push(
        new BaseRoute({
          getParentRoute: () => parent,
          path: `/items/section-${index}/$itemId`,
        }),
      )
    }
    groupRoutes.push(parent.addChildren(leafRoutes))
  }

  return root.addChildren(groupRoutes)
}

export function createBenchHistory(initialEntry = '/') {
  return createMemoryHistory({ initialEntries: [initialEntry] })
}
