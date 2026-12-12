import { arraysEqual, functionalUpdate } from './utils'

import type { AnyRoute } from './route'
import type { RouterState } from './router'
import type { FullSearchSchema } from './routeInfo'
import type { ParsedLocation } from './location'
import type { AnyRouteMatch } from './Matches'

export interface RouterReadableStore<TValue> {
  get: () => TValue
}

export interface RouterWritableStore<
  TValue,
> extends RouterReadableStore<TValue> {
  set: ((updater: (prev: TValue) => TValue) => void) & ((value: TValue) => void)
}

export type RouterBatchFn = (fn: () => void) => void

export type MutableStoreFactory = <TValue>(
  initialValue: TValue,
) => RouterWritableStore<TValue>

export type ReadonlyStoreFactory = <TValue>(
  read: () => TValue,
) => RouterReadableStore<TValue>

export type GetStoreConfig = (opts: { isServer?: boolean }) => StoreConfig

export type StoreConfig = {
  createMutableStore: MutableStoreFactory
  createReadonlyStore: ReadonlyStoreFactory
  batch: RouterBatchFn
}

type MatchStore = RouterWritableStore<AnyRouteMatch | undefined>
type ReadableStore<TValue> = RouterReadableStore<TValue>

/** SSR non-reactive createMutableStore */
export function createNonReactiveMutableStore<TValue>(
  initialValue: TValue,
): RouterWritableStore<TValue> {
  let value = initialValue

  return {
    get() {
      return value
    },
    set(nextOrUpdater: TValue | ((prev: TValue) => TValue)) {
      value = functionalUpdate(nextOrUpdater, value)
    },
  }
}

/** SSR non-reactive createReadonlyStore */
export function createNonReactiveReadonlyStore<TValue>(
  read: () => TValue,
): RouterReadableStore<TValue> {
  return {
    get() {
      return read()
    },
  }
}

export interface RouterStores<in out TRouteTree extends AnyRoute> {
  status: RouterWritableStore<RouterState<TRouteTree>['status']>
  location: RouterWritableStore<ParsedLocation<FullSearchSchema<TRouteTree>>>
  resolvedLocation: RouterWritableStore<
    ParsedLocation<FullSearchSchema<TRouteTree>> | undefined
  >
  ids: RouterWritableStore<Array<string>>
  /**
   * Published lane array — updates only on `setMatches`, never on `setFetching`.
   * Holds the exact array reference passed to `setMatches`.
   */
  matches: ReadableStore<Array<AnyRouteMatch>>
  /** Public live matches array including transient `isFetching` updates. */
  liveMatches: ReadableStore<Array<AnyRouteMatch>>
  __store: RouterReadableStore<RouterState<TRouteTree>>

  /**
   * Published per-route match atoms — update only on `setMatches`, never on
   * `setFetching`.
   */
  byRoute: Map<string, MatchStore>

  /**
   * Get the stable atom for a route's match. By default returns the published
   * atom (`byRoute`, excluding out-of-band `isFetching` flips); pass
   * `live = true` for the lazy live atom that includes `isFetching` updates.
   * The atom remains in the pool when the route leaves and contains `undefined`
   * until it re-enters.
   */
  getMatchStore: (routeId: string, live?: boolean) => MatchStore

  setMatches: (nextMatches: Array<AnyRouteMatch>) => void
}

export function createRouterStores<TRouteTree extends AnyRoute>(
  initialLocation: RouterState<TRouteTree>['location'],
  config: StoreConfig,
): RouterStores<TRouteTree> {
  const { createMutableStore, createReadonlyStore, batch } = config

  // Published per-route match atoms — written only by `setMatches`.
  const byRoute = new Map<string, MatchStore>()
  // TODO(v2): Move `isFetching` off `RouteMatch` into a dedicated fetching
  // store/hook in TanStack Router v2 so `liveByRoute` and `liveMatches` can
  // be removed completely.
  const liveByRoute = new Map<string, MatchStore>()

  // atoms
  const status = createMutableStore<RouterState<TRouteTree>['status']>('idle')
  const location = createMutableStore(initialLocation)
  const resolvedLocation =
    createMutableStore<RouterState<TRouteTree>['resolvedLocation']>(undefined)
  const ids = createMutableStore<Array<string>>([])
  const matches = createMutableStore<Array<AnyRouteMatch>>([])

  function getMatchStore(routeId: string, live?: boolean): MatchStore {
    const pool = live ? liveByRoute : byRoute
    let matchStore = pool.get(routeId)
    if (!matchStore) {
      matchStore = createMutableStore<AnyRouteMatch | undefined>(
        live ? byRoute.get(routeId)?.get() : undefined,
      )
      pool.set(routeId, matchStore)
    }
    return matchStore
  }

  // 1st order derived live matches (includes transient `isFetching` updates)
  const liveMatches = createReadonlyStore(() =>
    ids.get().map((id) => getMatchStore(id, true).get()!),
  )

  // compatibility "big" state store
  const __store = createReadonlyStore(() => ({
    status: status.get(),
    isLoading: status.get() === 'pending',
    matches: liveMatches.get(),
    location: location.get(),
    resolvedLocation: resolvedLocation.get(),
  }))

  const store = {
    // atoms
    status,
    location,
    resolvedLocation,
    ids,
    matches,

    // derived
    liveMatches,

    // non-reactive state
    byRoute,

    // compatibility "big" state
    __store,

    // stable per-route presentation atoms
    getMatchStore,

    // methods
    setMatches,
  }

  // setters to update non-reactive utilities in sync with the reactive stores
  function setMatches(nextMatches: Array<AnyRouteMatch>) {
    const previousIds = ids.get()
    const nextIds = nextMatches.map((match) => match.routeId)
    const setRoute = (id: string, value: any) => {
      getMatchStore(id).set(value)
      liveByRoute.get(id)?.set(value)
    }

    batch(() => {
      // Publish lane membership first so framework trees reconcile departures
      // before observers of a leaving route receive its tombstone.
      if (!arraysEqual(previousIds, nextIds)) {
        ids.set(nextIds)
      }

      matches.set(nextMatches)

      for (const id of previousIds) {
        if (!nextIds.includes(id)) {
          setRoute(id, () => undefined)
        }
      }

      for (const nextMatch of nextMatches) {
        setRoute(nextMatch.routeId, nextMatch)
      }
    })
  }

  return store
}
