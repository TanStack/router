'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { ReadonlyStore, Store } from '@tanstack/store'
import { getLocationChangeInfo } from '@tanstack/router-core'
import { routerContext } from './routerContext'
import { useRouterRenderer } from './routerRenderer'
import { useLayoutEffect } from './utils'
import type {
  AnyRoute,
  AnyRouteMatch,
  AnyRouter,
  MatchRouteOptions,
  ParsedLocation,
  RegisteredRouter,
  RouterState,
  RouterStores,
} from '@tanstack/router-core'
import type { NavigationBlocker, RouterHistory } from '@tanstack/history'

export type RouterStateSnapshotStore<
  TRouter extends AnyRouter = RegisteredRouter,
> = Store<RouterState<TRouter['routeTree']>>

export type WritableRouterStateSnapshotStore<
  TRouter extends AnyRouter = RegisteredRouter,
> = RouterStateSnapshotStore<TRouter> & {
  set: (state: RouterState<TRouter['routeTree']>) => void
}

const lastRenderedLocations = new WeakMap<AnyRouter, ParsedLocation>()
const activeSnapshotStore = new Store(true)
const snapshotRenderedReporterContext =
  React.createContext<React.ReactNode>(null)

/**
 * The snapshot's render reporter. `Matches` renders it inside its Suspense
 * boundary so it reports only once the matched content commits.
 */
export function useSnapshotRenderedReporter(): React.ReactNode {
  return React.useContext(snapshotRenderedReporterContext)
}

function createProjectedStore<TValue>(
  store: RouterStateSnapshotStore<AnyRouter>,
  select: (state: RouterState<AnyRoute>) => TValue,
) {
  return new ReadonlyStore(() => select(store.get()))
}

function createSnapshotRouterStores(
  store: RouterStateSnapshotStore<AnyRouter>,
): RouterStores<AnyRoute> {
  const byRoute = new Map<string, ReadonlyStore<AnyRouteMatch | undefined>>()
  const projected = <TValue,>(
    select: (state: RouterState<AnyRoute>) => TValue,
  ) => createProjectedStore(store, select)
  const getMatchStore = (routeId: string) => {
    let matchStore = byRoute.get(routeId)
    if (!matchStore) {
      matchStore = projected((state) =>
        state.matches.find((match) => match.routeId === routeId),
      )
      byRoute.set(routeId, matchStore)
    }
    return matchStore
  }

  return {
    status: projected((state) => state.status),
    location: projected((state) => state.location),
    resolvedLocation: projected((state) => state.resolvedLocation),
    ids: projected((state) => state.matches.map((match) => match.routeId)),
    matches: projected((state) => state.matches),
    __store: store,
    byRoute,
    getMatchStore,
    setMatches() {},
  } as unknown as RouterStores<AnyRoute>
}

function createActiveHistory(
  history: RouterHistory,
  activeStore: Store<boolean>,
): RouterHistory {
  const activeHistory = Object.create(history) as RouterHistory
  activeHistory.block = (blocker: NavigationBlocker) => {
    let unblock: (() => void) | undefined
    const setActive = (active: boolean) => {
      if (active && !unblock) {
        unblock = history.block(blocker)
      } else if (!active && unblock) {
        unblock()
        unblock = undefined
      }
    }

    setActive(activeStore.get())
    const subscription = activeStore.subscribe(setActive)

    return () => {
      subscription.unsubscribe()
      unblock?.()
      unblock = undefined
    }
  }
  return activeHistory
}

export function createRouterStateSnapshotStore<TRouter extends AnyRouter>(
  initialState: RouterState<TRouter['routeTree']>,
): WritableRouterStateSnapshotStore<TRouter> {
  const store = new Store(
    initialState,
  ) as WritableRouterStateSnapshotStore<TRouter>
  store.set = (nextState) => {
    store.setState((previousState) =>
      nextState === previousState ? previousState : nextState,
    )
  }
  return store
}

export function createRouterStateSnapshotRouter<TRouter extends AnyRouter>(
  router: TRouter,
  store: RouterStateSnapshotStore<TRouter>,
  options: {
    activeStore?: Store<boolean>
    renderer?: ReturnType<typeof useRouterRenderer>
  } = {},
): TRouter {
  const snapshotStore = store as unknown as RouterStateSnapshotStore<AnyRouter>
  const snapshotRouter = Object.create(router) as TRouter
  const renderer = options.renderer
  const snapshotHistory = options.activeStore
    ? createActiveHistory(router.history, options.activeStore)
    : router.history
  let sourceOptions: TRouter['options'] | undefined
  let snapshotOptions: TRouter['options'] | undefined
  const getSnapshotOptions = () => {
    if (!renderer) {
      return router.options
    }
    if (router.options !== sourceOptions) {
      sourceOptions = router.options
      snapshotOptions = Object.assign(Object.create(sourceOptions), {
        defaultErrorComponent:
          sourceOptions.defaultErrorComponent ?? renderer.errorComponent,
        defaultNotFoundComponent:
          sourceOptions.defaultNotFoundComponent ?? renderer.notFoundComponent,
      })
    }
    return snapshotOptions
  }

  Object.defineProperties(snapshotRouter, {
    stores: {
      configurable: true,
      enumerable: true,
      value: createSnapshotRouterStores(snapshotStore),
    },
    history: {
      configurable: true,
      enumerable: true,
      value: snapshotHistory,
    },
    options: {
      configurable: true,
      enumerable: true,
      get: getSnapshotOptions,
    },
    matchRoute: {
      configurable: true,
      enumerable: true,
      value: (location: any, matchOptions?: MatchRouteOptions) => {
        if (matchOptions?.pending === true) {
          return router.matchRoute(location, matchOptions)
        }
        const state = snapshotStore.get()
        const baseLocation = state.resolvedLocation ?? state.location
        return router.matchRoute(
          { ...location, _fromLocation: baseLocation },
          { ...matchOptions, _baseLocation: baseLocation },
        )
      },
    },
    emit: {
      configurable: true,
      enumerable: true,
      value: (event: any) => {
        if (event.type !== 'onRendered') {
          router.emit(event)
        }
      },
    },
  })

  return snapshotRouter
}

export function RouterStateSnapshotProvider<TRouter extends AnyRouter>({
  router,
  store,
  activeStore,
  children,
}: {
  router: TRouter
  store: RouterStateSnapshotStore<TRouter>
  activeStore?: Store<boolean>
  children: React.ReactNode
}) {
  const renderer = useRouterRenderer()
  const snapshotRouter = React.useMemo(
    () =>
      createRouterStateSnapshotRouter(router, store, {
        activeStore,
        renderer,
      }),
    [activeStore, renderer, router, store],
  )

  const reporter = React.useMemo(
    () => (
      <SnapshotRenderedReporter
        router={router}
        store={store}
        activeStore={activeStore}
      />
    ),
    [activeStore, router, store],
  )

  return (
    <routerContext.Provider value={snapshotRouter as AnyRouter}>
      <snapshotRenderedReporterContext.Provider value={reporter}>
        {children}
      </snapshotRenderedReporterContext.Provider>
    </routerContext.Provider>
  )
}

function SnapshotRenderedReporter({
  router,
  store,
  activeStore,
}: {
  router: AnyRouter
  store: RouterStateSnapshotStore<AnyRouter>
  activeStore?: Store<boolean>
}) {
  const active = useSelector(activeStore ?? activeSnapshotStore)
  const location = useSelector(
    store,
    (state) => state.resolvedLocation ?? state.location,
  )

  useLayoutEffect(() => {
    const previousLocation = lastRenderedLocations.get(router)
    if (
      !active ||
      (previousLocation?.href === location.href &&
        previousLocation.state.__TSR_key === location.state.__TSR_key)
    ) {
      return
    }

    router.emit({
      type: 'onRendered',
      ...getLocationChangeInfo(location, previousLocation ?? location),
    })
    lastRenderedLocations.set(router, location)
  }, [active, location, router])

  return null
}
