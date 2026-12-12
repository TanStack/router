import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import {
  CatchNotFound,
  HeadContent,
  MatchRoute,
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  useBlocker,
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

test('staying layouts with notFoundComponent, shellComponent, data hooks, and MatchRoute avoid extra commits', async () => {
  const beforeLoadGate = createControlledPromise<void>()
  let gateBeforeLoad = false
  const shellRenders = vi.fn()
  const layoutRenders = vi.fn()
  const matchRouteRenders = vi.fn()
  const standaloneBoundaryRenders = vi.fn()

  function Shell({ children }: { children: React.ReactNode }) {
    shellRenders()
    return <div data-testid="shell">{children}</div>
  }

  const rootRoute = createRootRoute({
    shellComponent: Shell,
    notFoundComponent: () => <div>Root not found</div>,
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    component: Outlet,
  })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    staleTime: Infinity,
    loader: () => 'data',
    notFoundComponent: () => <div>Layout not found</div>,
    component: function Layout() {
      layoutRenders()
      const value = layoutRoute.useLoaderData()
      return (
        <div>
          <div>{value}</div>
          <React.Profiler id="match-route" onRender={matchRouteRenders}>
            <MatchRoute to="/other">
              <div>Matched other</div>
            </MatchRoute>
          </React.Profiler>
          <React.Profiler
            id="standalone-not-found"
            onRender={standaloneBoundaryRenders}
          >
            <CatchNotFound fallback={() => <div>Standalone not found</div>}>
              <div>Healthy boundary child</div>
            </CatchNotFound>
          </React.Profiler>
          <Outlet />
        </div>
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
  const otherRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/other',
    component: () => <div>Page Other</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([aRoute, bRoute, otherRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Page A')).toBeInTheDocument()
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))

  shellRenders.mockClear()
  layoutRenders.mockClear()
  matchRouteRenders.mockClear()
  standaloneBoundaryRenders.mockClear()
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
  expect(shellRenders).not.toHaveBeenCalled()
  expect(layoutRenders).not.toHaveBeenCalled()
  expect(matchRouteRenders).not.toHaveBeenCalled()
  expect(standaloneBoundaryRenders).not.toHaveBeenCalled()

  gateBeforeLoad = false
  await act(async () => {
    beforeLoadGate.resolve()
    await navigation
  })
  expect(screen.getByText('Page B')).toBeInTheDocument()
  expect(shellRenders).not.toHaveBeenCalled()
  expect(layoutRenders).not.toHaveBeenCalled()
  expect(matchRouteRenders).not.toHaveBeenCalled()
  expect(standaloneBoundaryRenders).not.toHaveBeenCalled()

  // MatchRoute commits when its own match state changes.
  await act(() => router.navigate({ to: '/other' }))
  expect(screen.getByText('Matched other')).toBeInTheDocument()
  expect(matchRouteRenders).toHaveBeenCalledTimes(1)
})

test('standalone CatchNotFound catches notFound and resets on navigation', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const rootRoute = createRootRoute({
    component: () => (
      <CatchNotFound fallback={() => <div>Standalone caught</div>}>
        <Outlet />
      </CatchNotFound>
    ),
  })
  const missingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/missing',
    component: () => {
      throw notFound()
    },
  })
  const okRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/ok',
    component: () => <div>OK</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([missingRoute, okRoute]),
    history: createMemoryHistory({ initialEntries: ['/missing'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Standalone caught')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/ok' }))
  expect(screen.getByText('OK')).toBeInTheDocument()
})

test('HeadContent keeps staying script elements intact when a child navigation changes title', async () => {
  const rootRoute = createRootRoute({
    head: () => ({
      scripts: [{ src: '/staying-analytics.js' }],
    }),
    component: () => (
      <>
        <HeadContent />
        <Outlet />
      </>
    ),
  })
  const aRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a',
    head: () => ({ meta: [{ title: 'Title A' }] }),
    component: () => <div>Page A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/b',
    head: () => ({ meta: [{ title: 'Title B' }] }),
    component: () => <div>Page B</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([aRoute, bRoute]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })

  const appendSpy = vi.spyOn(document.head, 'appendChild')
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Page A')).toBeInTheDocument()

  const scriptEl = document.head.querySelector(
    'script[src="/staying-analytics.js"]',
  )
  expect(scriptEl).not.toBeNull()
  appendSpy.mockClear()

  await act(() => router.navigate({ to: '/b' }))
  expect(screen.getByText('Page B')).toBeInTheDocument()
  expect(
    document.head.querySelector('script[src="/staying-analytics.js"]'),
  ).toBe(scriptEl)
  expect(appendSpy).not.toHaveBeenCalled()
})

test('useBlocker with inline callbacks does not re-register on rerender and RouterProvider context avoids router.update', async () => {
  let blockNav = false
  let triggerRerender!: () => void
  const shouldBlockSpy = vi.fn(() => blockNav)
  const rootRoute = createRootRoute({ component: Outlet })
  const aRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a',
    component: function PageA() {
      const [, setTick] = React.useState(0)
      triggerRerender = () => setTick((n) => n + 1)
      useBlocker({
        shouldBlockFn: () => shouldBlockSpy(),
        enableBeforeUnload: () => blockNav,
      })
      return <div>Page A</div>
    },
  })
  const bRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/b',
    component: () => <div>Page B</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([aRoute, bRoute]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })
  const blockSpy = vi.spyOn(router.history, 'block')
  const updateSpy = vi.spyOn(router, 'update')

  const view = render(<RouterProvider router={router} context={{ v: 1 }} />)
  expect(await screen.findByText('Page A')).toBeInTheDocument()
  expect(blockSpy).toHaveBeenCalledTimes(1)
  expect(updateSpy).not.toHaveBeenCalled()

  blockNav = true
  await act(() => {
    triggerRerender()
  })
  view.rerender(<RouterProvider router={router} context={{ v: 2 }} />)
  expect(blockSpy).toHaveBeenCalledTimes(1)
  expect(updateSpy).not.toHaveBeenCalled()

  // Inline callback still reads the updated `blockNav = true`.
  void router.navigate({ to: '/b' })
  await vi.waitFor(() => expect(shouldBlockSpy).toHaveBeenCalledTimes(1))
  expect(screen.getByText('Page A')).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/a')
})

test('data hooks with unmemoized select do not re-render on staying isFetching flips', async () => {
  const beforeLoadGate = createControlledPromise<void>()
  let gateBeforeLoad = false
  const childRenders = vi.fn()

  const rootRoute = createRootRoute({ component: Outlet })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    loader: () => 'data',
    staleTime: Infinity,
    component: function Layout() {
      childRenders()
      const wrapped = layoutRoute.useLoaderData({
        select: (value) => ({ value }),
      })
      return (
        <div>
          <span>{wrapped.value}</span>
          <Outlet />
        </div>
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
  childRenders.mockClear()

  gateBeforeLoad = true
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/b' })
  })
  await vi.waitFor(() =>
    expect(
      router.state.matches.find((match) => match.routeId === layoutRoute.id)
        ?.isFetching,
    ).toBe('beforeLoad'),
  )
  // Even without structuralSharing, useLoaderData reads the published store and never wakes on isFetching.
  expect(childRenders).not.toHaveBeenCalled()

  gateBeforeLoad = false
  await act(async () => {
    beforeLoadGate.resolve()
    await navigation
  })
  expect(screen.getByText('Page B')).toBeInTheDocument()
})

test('match.context is frozen in development to catch unsupported mutations', async () => {
  const rootRoute = createRootRoute({
    beforeLoad: () => ({ role: 'user' }),
    component: Outlet,
  })
  let caughtError: unknown
  const pageRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: ({ context }) => {
      try {
        ;(context as any).role = 'admin'
      } catch (err) {
        caughtError = err
      }
      return 'ok'
    },
    component: () => <div>Home</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([pageRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  await router.load()
  expect(caughtError).toBeInstanceOf(TypeError)
})

test('faulted route CatchBoundary resets atomically without torn renders or premature onRendered, and picks up route.update', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const observedErrorParams: Array<string> = []
  let onRenderedText: string | null = null

  const rootRoute = createRootRoute({ component: Outlet })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    errorComponent: function PostError({ error }) {
      const { id } = postRoute.useParams()
      observedErrorParams.push(`${(error as Error).message}@${id}`)
      return (
        <div>
          Err:{(error as Error).message}@{id}
        </div>
      )
    },
    component: function Post() {
      const { id } = postRoute.useParams()
      if (id === '1') {
        throw new Error('fail-1')
      }
      return <div>Post {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Err:fail-1@1')).toBeInTheDocument()
  observedErrorParams.length = 0

  const unsub = router.subscribe('onRendered', () => {
    onRenderedText = document.body.textContent
  })
  await act(() => router.navigate({ to: '/posts/$id', params: { id: '2' } }))
  unsub()

  // Must never render old error with new params, and onRendered must see recovered DOM.
  expect(observedErrorParams).toEqual([])
  expect(onRenderedText).toBe('Post 2')

  // In-place route.update({ errorComponent }) must be picked up by <Match>.
  postRoute.update({
    errorComponent: () => <div>Updated error UI</div>,
  })
  await act(() => router.navigate({ to: '/posts/$id', params: { id: '1' } }))
  expect(await screen.findByText('Updated error UI')).toBeInTheDocument()
})

test('faulted CatchBoundary still resets atomically after a suspended startTransition(reset)', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const suspendGate = createControlledPromise<void>()
  let suspendPost1 = false
  let triggerReset!: () => void
  const observedErrorParams: Array<string> = []
  let onRenderedText: string | null = null

  const rootRoute = createRootRoute({ component: Outlet })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    wrapInSuspense: true,
    errorComponent: function PostError({ error, reset }) {
      const { id } = postRoute.useParams()
      triggerReset = () => React.startTransition(() => reset())
      observedErrorParams.push(`${(error as Error).message}@${id}`)
      return (
        <div>
          Err:{(error as Error).message}@{id}
        </div>
      )
    },
    component: function Post() {
      const { id } = postRoute.useParams()
      if (id === '1') {
        if (suspendPost1) {
          throw suspendGate
        }
        throw new Error('boom-1')
      }
      return <div>Post {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Err:boom-1@1')).toBeInTheDocument()

  // Retry inside startTransition while the child suspends: error UI stays committed.
  suspendPost1 = true
  await act(() => {
    triggerReset()
  })
  expect(screen.getByText('Err:boom-1@1')).toBeInTheDocument()
  observedErrorParams.length = 0

  const unsub = router.subscribe('onRendered', () => {
    onRenderedText = document.body.textContent
  })
  await act(() => router.navigate({ to: '/posts/$id', params: { id: '2' } }))
  unsub()
  suspendGate.resolve()

  expect(observedErrorParams).toEqual([])
  expect(onRenderedText).toBe('Post 2')
})

test('manual reset from errorComponent into inner notFoundComponent still recovers on navigation', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  let mode: 'error' | 'notFound' = 'error'
  let triggerReset!: () => void

  const rootRoute = createRootRoute({ component: Outlet })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    errorComponent: ({ reset }) => {
      triggerReset = reset
      return <div>Route error</div>
    },
    notFoundComponent: () => <div>Route not found</div>,
    component: function Post() {
      const { id } = postRoute.useParams()
      if (id === '1') {
        if (mode === 'error') {
          throw new Error('boom')
        }
        throw notFound()
      }
      return <div>Post {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Route error')).toBeInTheDocument()

  mode = 'notFound'
  await act(() => {
    triggerReset()
  })
  expect(screen.getByText('Route not found')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/posts/$id', params: { id: '2' } }))
  expect(screen.getByText('Post 2')).toBeInTheDocument()
})

test('initial-mount component suspension and lazy errorComponent suspension both recover on navigation', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const post1Suspend = createControlledPromise<void>()
  const lazyErrChunk = createControlledPromise<{
    default: () => React.ReactElement
  }>()
  const LazyErr = React.lazy(() => lazyErrChunk)

  const rootRoute = createRootRoute({ component: Outlet })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    pendingComponent: () => <div>Loading post</div>,
    component: function Post() {
      const { id } = postRoute.useParams()
      if (id === '1') {
        throw post1Suspend
      }
      return <div>Post {id}</div>
    },
  })
  const errRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/err/$id',
    wrapInSuspense: true,
    pendingComponent: () => <div>Loading err</div>,
    errorComponent: () => <LazyErr />,
    component: function ErrPage() {
      const { id } = errRoute.useParams()
      if (id === '1') {
        throw new Error('err-1')
      }
      return <div>Err OK {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute, errRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Loading post')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/posts/$id', params: { id: '2' } }))
  expect(screen.getByText('Post 2')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/err/$id', params: { id: '1' } }))
  expect(await screen.findByText('Loading err')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/err/$id', params: { id: '2' } }))
  expect(screen.getByText('Err OK 2')).toBeInTheDocument()

  post1Suspend.resolve()
  lazyErrChunk.resolve({ default: () => <div>Lazy err</div> })
})

test('MatchRoute does not re-evaluate router.matchRoute on staying isFetching flips', async () => {
  const beforeLoadGate = createControlledPromise<void>()
  let gateBeforeLoad = false

  const rootRoute = createRootRoute({
    beforeLoad: () => (gateBeforeLoad ? beforeLoadGate : undefined),
    component: () => (
      <div>
        <MatchRoute to="/other">
          <div>Other active</div>
        </MatchRoute>
        <Outlet />
      </div>
    ),
  })
  const aRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a',
    component: () => <div>Page A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/b',
    component: () => <div>Page B</div>,
  })
  const otherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
    component: () => <div>Page Other</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([aRoute, bRoute, otherRoute]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Page A')).toBeInTheDocument()
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))

  const matchRouteSpy = vi.spyOn(router, 'matchRoute')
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
  // Once for location/status change at navigation start; zero extra calls from isFetching.
  const callsDuringBeforeLoad = matchRouteSpy.mock.calls.length
  expect(callsDuringBeforeLoad).toBe(1)

  gateBeforeLoad = false
  await act(async () => {
    beforeLoadGate.resolve()
    await navigation
  })
  expect(screen.getByText('Page B')).toBeInTheDocument()
  // Exactly one more evaluation when navigation finishes (resolvedLocation/status -> idle).
  expect(matchRouteSpy.mock.calls.length).toBe(2)
})

test('preserves React useId parity across SSR and hydration when scrollRestoration is enabled', async () => {
  const makeTree = () => {
    const rootRoute = createRootRoute({ component: Outlet })
    const childRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function Home() {
        const id = React.useId()
        return <span id={id}>hydrated</span>
      },
    })
    return rootRoute.addChildren([childRoute])
  }

  const serverRouter = createRouter({
    routeTree: makeTree(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    scrollRestoration: true,
    isServer: true,
  })
  await serverRouter.load()

  const html = renderToString(<RouterProvider router={serverRouter} />)
  const ssrId = /<span id="([^"]+)">hydrated<\/span>/.exec(html)?.[1]
  expect(ssrId).toBeTruthy()

  // Strip the SSR-only <script> injected by <ScrollRestoration /> only if
  // checking client parity via container hydration directly.
  const clientRouter = createRouter({
    routeTree: makeTree(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    scrollRestoration: true,
    isServer: false,
  })
  clientRouter.ssr = {} as any
  await clientRouter.load()

  const clientHtml = renderToString(<RouterProvider router={clientRouter} />)
  const clientId = /<span id="([^"]+)">hydrated<\/span>/.exec(clientHtml)?.[1]
  expect(clientId).toBe(ssrId)

  const container = document.createElement('div')
  container.innerHTML = clientHtml
  document.body.appendChild(container)
  const onRecoverableError = vi.fn()
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => {
      root = hydrateRoot(container, <RouterProvider router={clientRouter} />, {
        onRecoverableError,
      })
    })
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(container.querySelector('span')?.id).toBe(ssrId)
  } finally {
    await act(async () => {
      root?.unmount()
    })
    container.remove()
  }
})
