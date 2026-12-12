import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useMatch,
  useMatches,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

test('staying routes running async beforeLoad do not commit the route tree', async () => {
  const beforeLoadGate = createControlledPromise<void>()
  let gateBeforeLoad = false

  const rootRoute = createRootRoute({
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    component: Outlet,
  })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    component: () => (
      <>
        <div>Layout</div>
        <Outlet />
      </>
    ),
  })
  const aRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/a',
    component: () => <div>Page A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/b',
    component: () => <div>Page B</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([aRoute, bRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })

  const onRender = vi.fn()
  render(
    <React.Profiler id="router" onRender={onRender}>
      <RouterProvider router={router} />
    </React.Profiler>,
  )

  expect(await screen.findByText('Page A')).toBeInTheDocument()
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  onRender.mockClear()
  gateBeforeLoad = true

  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/b' })
  })
  await vi.waitFor(() =>
    expect(
      router.state.matches.find((match) => match.routeId === rootRoute.id)
        ?.isFetching,
    ).toBe('beforeLoad'),
  )
  expect(onRender).not.toHaveBeenCalled()

  await act(async () => {
    beforeLoadGate.resolve()
    await navigation
  })
  expect(screen.getByText('Page B')).toBeInTheDocument()
})

test('useMatch and useMatches observe async fetching phases and skip synchronous beforeLoad churn', async () => {
  const beforeLoadGate = createControlledPromise<void>()
  const loaderGate = createControlledPromise<string>()
  let mode: 'sync' | 'async' = 'sync'
  const syncObserved: Array<unknown> = []

  const rootRoute = createRootRoute({ component: Outlet })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => (mode === 'async' ? beforeLoadGate : { ok: true }),
    loader: () => (mode === 'async' ? loaderGate : 'initial'),
    shouldReload: () => mode === 'async',
    component: function Layout() {
      const nearestFetching = useMatch({
        strict: false,
        select: (match) => {
          if (mode === 'sync') {
            syncObserved.push(match.isFetching)
          }
          return match.isFetching
        },
      })
      const matchesFetching = useMatches({
        select: (matches) =>
          matches.find((match) => match.routeId === layoutRoute.id)?.isFetching,
      })
      return (
        <>
          <div>Layout {layoutRoute.useLoaderData()}</div>
          <div data-testid="match-fetching">{String(nearestFetching)}</div>
          <div data-testid="matches-fetching">{String(matchesFetching)}</div>
          <Outlet />
        </>
      )
    },
  })
  const aRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/a',
    component: () => <div>Page A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/b',
    component: () => <div>Page B</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([aRoute, bRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Page A')).toBeInTheDocument()
  syncObserved.length = 0

  await act(() => router.navigate({ to: '/b' }))
  expect(screen.getByText('Page B')).toBeInTheDocument()
  expect(syncObserved).not.toContain('beforeLoad')

  mode = 'async'
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/a' })
  })
  await vi.waitFor(() => {
    expect(screen.getByTestId('match-fetching')).toHaveTextContent('beforeLoad')
    expect(screen.getByTestId('matches-fetching')).toHaveTextContent(
      'beforeLoad',
    )
  })

  await act(() => {
    beforeLoadGate.resolve()
  })
  expect(await screen.findByText('Page A')).toBeInTheDocument()
  expect(screen.getByTestId('match-fetching')).toHaveTextContent('loader')
  expect(screen.getByTestId('matches-fetching')).toHaveTextContent('loader')

  await act(async () => {
    loaderGate.resolve('revalidated')
    await navigation
  })
  expect(await screen.findByText('Layout revalidated')).toBeInTheDocument()
  await vi.waitFor(() => {
    expect(screen.getByTestId('match-fetching')).toHaveTextContent('false')
    expect(screen.getByTestId('matches-fetching')).toHaveTextContent('false')
  })
})

test('error boundaries stay intact during staying beforeLoad and reset on navigation and invalidation', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const beforeLoadGate = createControlledPromise<void>()
  let gateBeforeLoad = false
  let failFirstPost = true
  const onCatch = vi.fn()

  const rootRoute = createRootRoute({
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    errorComponent: () => <div>Post failed</div>,
    onCatch,
    component: Outlet,
  })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    component: function Post() {
      const { id } = postRoute.useParams()
      if (failFirstPost && id === '1') {
        throw new Error('render failed')
      }
      return <div>Post {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Post failed')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)

  gateBeforeLoad = true
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/posts/$id', params: { id: '2' } })
  })
  await vi.waitFor(() =>
    expect(
      router.state.matches.find((match) => match.routeId === rootRoute.id)
        ?.isFetching,
    ).toBe('beforeLoad'),
  )
  // Staying beforeLoad must not prematurely reset the caught error boundary.
  expect(screen.getByText('Post failed')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)

  gateBeforeLoad = false
  await act(async () => {
    beforeLoadGate.resolve()
    await navigation
  })
  expect(screen.getByText('Post 2')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/posts/$id', params: { id: '1' } }))
  expect(await screen.findByText('Post failed')).toBeInTheDocument()

  failFirstPost = false
  await act(() => router.invalidate())
  expect(screen.getByText('Post 1')).toBeInTheDocument()
})
