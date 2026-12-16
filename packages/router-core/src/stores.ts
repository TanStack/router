import { isServer } from '@tanstack/router-core/isServer'
import { functionalUpdate } from './utils'

import type { AnyRoute } from './route'
import type { AnyRouter, RouterState } from './router'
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
  matches: ReadableStore<Array<AnyRouteMatch>>
  /** Exact array offered to the renderer, independent of fetching updates. */
  published: ReadableStore<Array<AnyRouteMatch>>
  __store: RouterReadableStore<RouterState<TRouteTree>>

  byRoute: Map<string, MatchStore>

  /**
   * Get the stable atom for a route's presented match. The atom remains in the
   * pool when the route leaves and contains `undefined` until it re-enters.
   */
  getMatchStore: (
    routeId: string,
  ) => RouterReadableStore<AnyRouteMatch | undefined>

  setMatches: (nextMatches: Array<AnyRouteMatch>) => void
}

export function createRouterStores<TRouteTree extends AnyRoute>(
  initialLocation: RouterState<TRouteTree>['location'],
  config: StoreConfig & { router?: AnyRouter },
): RouterStores<TRouteTree> {
  const { createMutableStore, createReadonlyStore, batch } = config

  // non reactive utilities
  const byRoute = new Map<string, MatchStore>()

  // atoms
  const status = createMutableStore<RouterState<TRouteTree>['status']>('idle')
  const location = createMutableStore(initialLocation)
  const resolvedLocation =
    createMutableStore<RouterState<TRouteTree>['resolvedLocation']>(undefined)
  const ids = createMutableStore<Array<string>>([])

  const published = createMutableStore<Array<AnyRouteMatch>>([])
  // Only the client publishes fetching progress between snapshots.
  let legacyMatches: Array<AnyRouteMatch> | undefined
  const matches = createReadonlyStore(() =>
    (isServer ?? config.router?.isServer)
      ? (legacyMatches ?? published.get())
      : ids.get().map((id) => byRoute.get(id)!.get()!),
  )

  // compatibility "big" state store
  const __store = createReadonlyStore(() => ({
    status: status.get(),
    isLoading: status.get() === 'pending',
    matches: matches.get(),
    location: location.get(),
    resolvedLocation: resolvedLocation.get(),
  }))

  function getMatchStore(routeId: string): MatchStore {
    let matchStore = byRoute.get(routeId)
    if (!matchStore) {
      matchStore = createMutableStore<AnyRouteMatch | undefined>(undefined)
      byRoute.set(routeId, matchStore)
    }
    return matchStore
  }

  const store = {
    // atoms
    status,
    location,
    resolvedLocation,
    ids,

    matches,
    published,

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
    if (isServer ?? config.router?.isServer) {
      // A fresh request publishes once, so there are no departures.
      const nextIds = new Array<string>(nextMatches.length)
      const last = nextMatches[nextMatches.length - 1]!
      for (const match of nextMatches) {
        nextIds[match.index] = match.routeId
        getMatchStore(match.routeId).set(match)
        // A legacy notFoundRoute can append a route already in the branch.
        // Public readers see the last occurrence; the renderer needs both.
        if (match.routeId === last.routeId && match !== last) {
          legacyMatches = nextMatches.slice()
          legacyMatches[match.index] = last
        }
      }
      ids.set(nextIds)
      published.set(nextMatches)
      return
    }
    batch(() => {
      // Reconcile membership before releasing departing matches.
      const previousIds = ids.get()
      if (
        previousIds.length !== nextMatches.length ||
        nextMatches.some((match, i) => match.routeId !== previousIds[i])
      ) {
        const nextIds = nextMatches.map((match) => match.routeId)
        ids.set(nextIds)
        for (const id of previousIds) {
          if (!nextIds.includes(id)) {
            byRoute.get(id)!.set(() => undefined)
          }
        }
      }

      for (const nextMatch of nextMatches) {
        getMatchStore(nextMatch.routeId).set(nextMatch)
      }
      // A synchronous state or match observer can replace this offer before
      // the framework queues the render.
      published.set(nextMatches)
    })
  }

  return store
}
