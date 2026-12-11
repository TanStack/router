import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { createMemoryHistory } from '@tanstack/history'
import { Store } from '@tanstack/store'
import {
  Outlet,
  RouterContextProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useLoaderData,
  useLocation,
  useMatchRoute,
  useRouter,
  useSearch,
} from '../src'
import {
  Matches,
  RouterRendererProvider,
  RouterStateSnapshotProvider,
  createRouterStateSnapshotStore,
} from '../src/native'
import type { RouterState } from '@tanstack/router-core'

declare module '@tanstack/history' {
  interface HistoryState {
    snapshotMarker?: string
  }
}

afterEach(cleanup)

function cloneState(state: RouterState<any>): RouterState<any> {
  return {
    ...state,
    location: {
      ...state.location,
      state: { ...state.location.state },
    },
    resolvedLocation: state.resolvedLocation
      ? {
          ...state.resolvedLocation,
          state: { ...state.resolvedLocation.state },
        }
      : undefined,
    matches: state.matches.map((match) => ({ ...match })),
  }
}

const rootRoute = createRootRoute({
  component: () => (
    <section data-testid="layout">
      <Outlet />
    </section>
  ),
})

function Home() {
  const location = useLocation()
  const search = useSearch({ from: '/home' })
  const loaderData = useLoaderData({ from: '/home' })
  const matchRoute = useMatchRoute()

  return (
    <div data-testid="home-screen">
      {location.pathname}:{search.page}:{loaderData}:
      {String(Boolean(matchRoute({ to: '/details' })))}
    </div>
  )
}

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/home',
  validateSearch: (search) => ({ page: Number(search.page ?? 1) }),
  loader: () => 'home-loader',
  component: Home,
})

function Details() {
  const location = useLocation()
  const search = useSearch({ from: '/details' })
  const matchRoute = useMatchRoute()

  return (
    <div data-testid="details-screen">
      {location.pathname}:{search.source}:
      {String(Boolean(matchRoute({ to: '/details' })))}
    </div>
  )
}

const detailsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/details',
  validateSearch: (search) => ({ source: String(search.source ?? '') }),
  component: Details,
})

test('renders complete, independent match trees for native screens', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home?page=2'] }),
  })
  await router.load()

  const homeStore = createRouterStateSnapshotStore(cloneState(router.state))

  await router.navigate({
    to: '/details',
    search: { source: 'push' },
  })
  const detailsStore = createRouterStateSnapshotStore(cloneState(router.state))

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider router={router} store={homeStore}>
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
      <RouterStateSnapshotProvider router={router} store={detailsStore}>
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )

  expect(screen.getByTestId('home-screen')).toHaveTextContent(
    '/home:2:home-loader:false',
  )
  expect(screen.getByTestId('details-screen')).toHaveTextContent(
    '/details:push:true',
  )
  expect(screen.getAllByTestId('layout')).toHaveLength(2)
})

test('only an active native snapshot registers route blockers', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home'] }),
  })
  await router.load()

  const store = createRouterStateSnapshotStore(cloneState(router.state))
  const activeStore = new Store(false)
  const unblock = vi.fn()
  const block = vi
    .spyOn(router.history, 'block')
    .mockImplementation(() => unblock)

  function BlockingScreen() {
    useBlocker({ shouldBlockFn: () => true })
    return null
  }

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider
        router={router}
        store={store}
        activeStore={activeStore}
      >
        <BlockingScreen />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )

  expect(block).not.toHaveBeenCalled()

  act(() => activeStore.setState(() => true))
  expect(block).toHaveBeenCalledOnce()

  act(() => activeStore.setState(() => false))
  expect(unblock).toHaveBeenCalledOnce()
})

test('only the active native snapshot emits onRendered', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home'] }),
  })
  await router.load()

  const homeStore = createRouterStateSnapshotStore(cloneState(router.state))
  const homeActiveStore = new Store(false)

  await router.navigate({
    to: '/details',
    search: { source: 'push' },
  })
  const detailsStore = createRouterStateSnapshotStore(cloneState(router.state))
  const detailsActiveStore = new Store(false)
  const onRendered = vi.fn()
  const unsubscribe = router.subscribe('onRendered', onRendered)

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider
        router={router}
        store={homeStore}
        activeStore={homeActiveStore}
      >
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
      <RouterStateSnapshotProvider
        router={router}
        store={detailsStore}
        activeStore={detailsActiveStore}
      >
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )

  expect(onRendered).not.toHaveBeenCalled()

  act(() => homeActiveStore.setState(() => true))
  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(1))
  expect(onRendered.mock.calls[0]?.[0]).toMatchObject({
    fromLocation: { pathname: '/home' },
    toLocation: { pathname: '/home' },
  })

  act(() => {
    homeActiveStore.setState(() => false)
    detailsActiveStore.setState(() => true)
  })
  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(2))
  expect(onRendered.mock.calls[1]?.[0]).toMatchObject({
    fromLocation: { pathname: '/home' },
    toLocation: { pathname: '/details' },
  })

  act(() => {
    detailsActiveStore.setState(() => false)
    homeActiveStore.setState(() => true)
  })
  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(3))
  expect(onRendered.mock.calls[2]?.[0]).toMatchObject({
    fromLocation: { pathname: '/details' },
    toLocation: { pathname: '/home' },
  })

  unsubscribe()
})

test('snapshot matchRoute builds destinations from the snapshot location', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home?page=2'] }),
  })
  await router.load()
  const homeStore = createRouterStateSnapshotStore(cloneState(router.state))

  await router.navigate({ to: '/home', search: { page: 3 } })

  function MatchProbe() {
    const matchRoute = useMatchRoute()
    return (
      <div data-testid="match-probe">
        {String(Boolean(matchRoute({ to: '/home', search: true })))}
      </div>
    )
  }

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider router={router} store={homeStore}>
        <MatchProbe />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )

  expect(screen.getByTestId('match-probe')).toHaveTextContent('true')
})

test('native snapshots emit onRendered for a new entry at the same href', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home?page=1'] }),
  })
  await router.load()
  const store = createRouterStateSnapshotStore(cloneState(router.state))
  const onRendered = vi.fn()
  const unsubscribe = router.subscribe('onRendered', onRendered)

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider router={router} store={store}>
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )
  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(1))
  const firstLocation = router.state.location
  const firstKey = firstLocation.state.__TSR_key

  await router.navigate({ to: '/home', state: { snapshotMarker: 'second' } })
  const secondLocation = router.state.location
  expect(secondLocation.href).toBe(firstLocation.href)
  expect(secondLocation.state.__TSR_key).not.toBe(firstKey)
  act(() => store.set(cloneState(router.state)))

  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(2))
  expect(onRendered.mock.calls[1]?.[0]).toMatchObject({
    fromLocation: { state: { __TSR_key: firstKey } },
    toLocation: {
      href: firstLocation.href,
      state: { __TSR_key: secondLocation.state.__TSR_key },
    },
  })

  act(() => store.set(cloneState(router.state)))
  expect(onRendered).toHaveBeenCalledTimes(2)
  unsubscribe()
})

test('mounted snapshots read router options updated after mount', async () => {
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, detailsRoute]),
    history: createMemoryHistory({ initialEntries: ['/home'] }),
    defaultPreloadDelay: 50,
  })
  await router.load()
  const store = createRouterStateSnapshotStore(cloneState(router.state))

  function OptionsProbe() {
    const snapshotRouter = useRouter()
    return (
      <div data-testid="options-probe">
        {snapshotRouter.options.defaultPreloadDelay}:
        {String(Boolean(snapshotRouter.options.defaultNotFoundComponent))}
      </div>
    )
  }

  const renderer = {
    errorComponent: () => null,
    notFoundComponent: () => null,
  }
  const tree = () => (
    <RouterContextProvider router={router}>
      <RouterRendererProvider renderer={renderer}>
        <RouterStateSnapshotProvider router={router} store={store}>
          <OptionsProbe />
        </RouterStateSnapshotProvider>
      </RouterRendererProvider>
    </RouterContextProvider>
  )
  const { rerender } = render(tree())
  expect(screen.getByTestId('options-probe')).toHaveTextContent('50:true')

  router.update({ ...router.options, defaultPreloadDelay: 100 })
  rerender(tree())

  expect(screen.getByTestId('options-probe')).toHaveTextContent('100:true')
})

test('native snapshots emit onRendered once suspended root content commits', async () => {
  let contentReady = false
  let resolveContent!: () => void
  const contentPromise = new Promise<void>((resolve) => {
    resolveContent = () => {
      contentReady = true
      resolve()
    }
  })

  function SuspendingScreen() {
    if (!contentReady) {
      throw contentPromise
    }
    return <div data-testid="suspended-screen">ready</div>
  }

  const suspendingRootRoute = createRootRoute({
    loader: () => 'loaded',
    component: SuspendingScreen,
  })
  const suspendingRoute = createRoute({
    getParentRoute: () => suspendingRootRoute,
    path: '/suspending',
  })
  const router = createRouter({
    routeTree: suspendingRootRoute.addChildren([suspendingRoute]),
    history: createMemoryHistory({ initialEntries: ['/suspending'] }),
  })
  await router.load()
  const store = createRouterStateSnapshotStore(cloneState(router.state))
  const onRendered = vi.fn()
  const unsubscribe = router.subscribe('onRendered', onRendered)

  render(
    <RouterContextProvider router={router}>
      <RouterStateSnapshotProvider router={router} store={store}>
        <Matches includeTransitioner={false} />
      </RouterStateSnapshotProvider>
    </RouterContextProvider>,
  )

  expect(screen.queryByTestId('suspended-screen')).toBeNull()
  expect(onRendered).not.toHaveBeenCalled()

  await act(async () => {
    resolveContent()
    await contentPromise
  })

  await screen.findByTestId('suspended-screen')
  await waitFor(() => expect(onRendered).toHaveBeenCalledTimes(1))
  expect(onRendered.mock.calls[0]?.[0]).toMatchObject({
    toLocation: { pathname: '/suspending' },
  })
  unsubscribe()
})
