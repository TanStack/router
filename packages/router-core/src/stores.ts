import { functionalUpdate } from './utils'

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
  /** The matches on screen, with the progress of their guards and loaders. */
  matches: RouterWritableStore<Array<AnyRouteMatch>>
  /** Exact array offered to the renderer, independent of fetching updates. */
  published: RouterWritableStore<Array<AnyRouteMatch>>
  /** The match that renders a route. Only set on the server. */
  byRoute?: Map<string, AnyRouteMatch>
  __store: RouterReadableStore<RouterState<TRouteTree>>

  setMatches: (nextMatches: Array<AnyRouteMatch>) => void
}

export function createRouterStores<TRouteTree extends AnyRoute>(
  initialLocation: RouterState<TRouteTree>['location'],
  { createMutableStore, createReadonlyStore, batch }: StoreConfig,
): RouterStores<TRouteTree> {
  const status = createMutableStore<RouterState<TRouteTree>['status']>('idle')
  const location = createMutableStore(initialLocation)
  const resolvedLocation =
    createMutableStore<RouterState<TRouteTree>['resolvedLocation']>(undefined)
  const matches = createMutableStore<Array<AnyRouteMatch>>([])
  const published = createMutableStore<Array<AnyRouteMatch>>([])

  return {
    status,
    location,
    resolvedLocation,
    matches,
    published,

    // compatibility "big" state store
    __store: createReadonlyStore(() => ({
      status: status.get(),
      isLoading: status.get() === 'pending',
      matches: matches.get(),
      location: location.get(),
      resolvedLocation: resolvedLocation.get(),
    })),

    setMatches(nextMatches) {
      batch(() => {
        // Users can change this list, the router keeps its own.
        matches.set([...nextMatches])
        // A synchronous state or match observer can replace this offer before
        // the framework queues the render.
        published.set(nextMatches)
      })
    },
  }
}
