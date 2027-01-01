import type { AnyRouteMatch, MatchRouteOptions } from './Matches'
import type { AnyRouter, RouterState } from './router'
import type { RouterReadableStore } from './stores'

/** What a page of `useOutlet` has. */
interface PageView {
  /** Whether the router is at the page. */
  isCurrent: boolean
  /** The matches that the router had published when it was asked last. */
  seen: Array<AnyRouteMatch>
  /** The last matches that the router has published for this page. */
  matches: Array<AnyRouteMatch>
  /** The state of a router that shows them and loads nothing. */
  state: RouterState<any>
  /** What the page has once the router leaves it. */
  settled: PageView
}

/**
 * Names what the outlet of a route shows: the route below with its path params,
 * or the view of a failure.
 */
export function getOutletKey(
  matches: Array<AnyRouteMatch>,
  routeId: string | undefined,
): string | undefined {
  const parent = matches.find((match) => match.routeId === routeId)
  const child = parent && matches[parent.index + 1]
  if (parent?._outlet) {
    return parent.routeId + parent._outlet
  }
  // A route that failed itself gives up the pages below it.
  return child && !(parent.error && child.status === 'pending')
    ? child.routeId + child.pathname
    : undefined
}

/**
 * A store of a page for React and Vue. It can change when `source` does. A
 * computed atom would do the same, but its source keeps it once it was read
 * without a subscriber. Then the router would never let go of the pages that an
 * app has removed.
 */
export function createPageStore<TValue>(
  read: (last?: TValue) => TValue,
  source: any,
): RouterReadableStore<TValue> {
  let last: TValue | undefined
  const get = () => (last = read(last))
  return {
    get,
    subscribe: (listener: (value: TValue) => void) => {
      let heard = get()
      return source.subscribe(() => {
        const value = get()
        if (value !== heard) {
          heard = value
          listener(value)
        }
      })
    },
  } as RouterReadableStore<TValue>
}

/**
 * The router that the page `key` below a route reads. It follows `router` while
 * the router is at the page. After that it keeps what the page had last.
 *
 * With `keepsState`, the framework keeps the state of a page behind its pending
 * UI. If the router leaves the page then, it goes back to what it had before.
 */
export function createPageRouter(
  router: AnyRouter,
  routeId: string | undefined,
  key: string,
  createStore: typeof createPageStore,
  keepsState?: boolean,
): AnyRouter {
  const { published, __store } = router.stores
  const view = createStore<PageView>((last) => {
    const seen = published.get()
    if (last?.seen === seen) {
      return last
    }
    const isCurrent = getOutletKey(seen, routeId) === key
    if (last && !isCurrent) {
      return { ...last.settled, isCurrent, seen }
    }
    // Taken now, because the next load changes it before the page is left.
    const { location, matches } = __store.get()
    const next = {
      isCurrent,
      seen,
      matches: isCurrent ? seen : [],
      state: {
        status: 'idle',
        isLoading: false,
        matches: matches.map((match) =>
          match.isFetching ? { ...match, isFetching: false } : match,
        ),
        location,
        resolvedLocation: location,
      },
    } as PageView
    // Pending UI is published, but not committed.
    next.settled =
      keepsState && last && seen !== router._committed ? last.settled : next
    return next
  }, published)
  const getState = () => {
    const { isCurrent, state } = view.get()
    return isCurrent ? __store.get() : state
  }

  const stores: Record<string, RouterReadableStore<any>> = {
    __store: createStore(getState, __store),
    published: createStore(() => view.get().matches, published),
  }
  // The whole state changes with each of its parts, and when a page is left.
  for (const name of [
    'matches',
    'location',
    'resolvedLocation',
    'status',
  ] as const) {
    stores[name] = createStore(() => getState()[name], __store)
  }

  const page: AnyRouter = Object.create(router, {
    stores: { value: stores },
    latestLocation: { get: () => getState().location },
    matchRoute: {
      value: (to: any, opts?: MatchRouteOptions) =>
        // A page inside of this one comes with a router of its own.
        router.matchRoute(to, { _router: page, ...opts }),
    },
    // Links ask whether the load that shows a location removes their route. The
    // page hears of a location when it returns, and that load is over then.
    _tx: {
      get: () =>
        router._tx?.[3 /* matches */].length ? router._tx : undefined,
    },
    // The page around this one can be left, too.
    _isLeft: { get: () => !view.get().isCurrent || router._isLeft },
  })
  return page
}
