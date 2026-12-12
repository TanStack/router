import { batch, createAtom } from '@tanstack/store'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { benchName, benchRunOptions } from '../cpu-simulation'
import type { RouterHistory } from '@tanstack/history'
import type {
  AnyRoute,
  GetStoreConfig,
  RouterConstructorOptions,
  TrailingSlashOption,
} from '@tanstack/router-core'

export { benchName }

const getStoreConfig: GetStoreConfig = (opts) => {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (isServer ?? opts.isServer) {
    return {
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }
  }

  return {
    createMutableStore: createAtom,
    createReadonlyStore: createAtom,
    batch,
  }
}

/**
 * Creates a headless TanStack Router `RouterCore` instance for pure-JS client benchmarks.
 *
 * Supplies `origin: 'http://localhost'` (avoiding `window.origin` lookup in Node)
 * and `scrollRestoration: false`, while preserving the default `startTransition`
 * so `onRendered` never triggers DOM scroll restoration.
 */
export function createCoreBenchRouter<
  TRouteTree extends AnyRoute,
  TTrailingSlashOption extends TrailingSlashOption = 'never',
  TDefaultStructuralSharingOption extends boolean = false,
  TRouterHistory extends RouterHistory = RouterHistory,
  TDehydrated extends Record<string, any> = Record<string, any>,
>(
  options: RouterConstructorOptions<
    TRouteTree,
    TTrailingSlashOption,
    TDefaultStructuralSharingOption,
    TRouterHistory,
    TDehydrated
  >,
) {
  return new RouterCore(
    {
      ...options,
      origin: options.origin ?? 'http://localhost',
      scrollRestoration: options.scrollRestoration ?? false,
    },
    getStoreConfig,
  )
}

export const coreBenchOptions = benchRunOptions(
  {
    warmupTime: 250,
    time: 1_500,
    throws: true,
  },
  {
    warmupTime: 500,
    warmupIterations: 10,
    time: 1_500,
    iterations: 30,
  },
)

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
