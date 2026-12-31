import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, expect, test, vi } from 'vitest'
import * as Solid from 'solid-js'
import { createControlledPromise } from '@tanstack/router-core'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '../src'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1))

function setup() {
  const data = createControlledPromise<string>()

  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const aRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div data-testid="route-a">A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/b',
    component: () => {
      const value = Solid.createMemo(() => data)
      return <div data-testid="route-b">{value()}</div>
    },
  })
  const cRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/c',
    component: () => <div data-testid="route-c">C</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([aRoute, bRoute, cRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return { router, data }
}

test('status and onRendered wait for the held swap to commit', async () => {
  const { router, data } = setup()
  const { container } = render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  // Record navigation-bearing renders (Rendered re-emits for the unchanged
  // location on unrelated settlements) and whether route B's DOM had
  // committed by the time each fired.
  const rendersTo: Array<[pathname: string, routeBCommitted: boolean]> = []
  const unsubscribe = router.subscribe('onRendered', (event) => {
    if (event.pathChanged) {
      rendersTo.push([
        event.toLocation.pathname,
        container.querySelector('[data-testid="route-b"]') !== null,
      ])
    }
  })

  const navigation = router.navigate({ to: '/b' })
  await tick()
  await tick()

  expect(screen.getByTestId('route-a')).toBeInTheDocument()
  expect(rendersTo).toEqual([])
  expect(router.stores.status.get()).not.toBe('idle')

  data.resolve('route b data')
  await navigation
  await waitFor(() => {
    expect(screen.getByTestId('route-b')).toHaveTextContent('route b data')
  })

  expect(rendersTo).toEqual([['/b', true]])
  expect(router.stores.status.get()).toBe('idle')
  unsubscribe()
})

test('a superseding navigation resolves the held ack without late side effects', async () => {
  const { router, data } = setup()
  render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  const rendersTo: Array<string> = []
  const unsubscribe = router.subscribe('onRendered', (event) => {
    if (event.pathChanged) {
      rendersTo.push(event.toLocation.pathname)
    }
  })

  const navigationB = router.navigate({ to: '/b' })
  await tick()
  expect(screen.getByTestId('route-a')).toBeInTheDocument()
  expect(rendersTo).toEqual([])

  const navigationC = router.navigate({ to: '/c' })
  await navigationC
  await waitFor(() => {
    expect(screen.getByTestId('route-c')).toBeInTheDocument()
  })
  expect(screen.queryByTestId('route-a')).not.toBeInTheDocument()
  expect(screen.queryByTestId('route-b')).not.toBeInTheDocument()

  // The superseded ack resolves (no hang) but must not emit against C's DOM.
  await navigationB
  expect(rendersTo).toEqual(['/c'])
  expect(router.stores.status.get()).toBe('idle')

  data.resolve('late')
  await tick()
  expect(screen.getByTestId('route-c')).toBeInTheDocument()
  expect(screen.queryByTestId('route-b')).not.toBeInTheDocument()
  expect(rendersTo).toEqual(['/c'])
  unsubscribe()
})

test('a synchronous navigation acks within the same flush and microtask budget', async () => {
  const { router } = setup()
  render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  const rendersTo: Array<string> = []
  const unsubscribe = router.subscribe('onRendered', (event) => {
    if (event.pathChanged) {
      rendersTo.push(event.toLocation.pathname)
    }
  })

  // A macrotask loses to a microtask-only pipeline: the navigation must
  // settle before a 0ms timer if the ack added no latency.
  const winner = await Promise.race([
    router.navigate({ to: '/c' }).then(() => 'navigation'),
    new Promise<string>((resolve) => setTimeout(() => resolve('timer'), 0)),
  ])
  expect(winner).toBe('navigation')
  expect(screen.getByTestId('route-c')).toBeInTheDocument()
  expect(rendersTo).toEqual(['/c'])
  expect(router.stores.status.get()).toBe('idle')
  unsubscribe()
})

function setupLayoutWithErrorBoundaries(opts?: {
  cLoader?: () => Promise<string> | string
  bLoader?:
    | (() => Promise<string> | string)
    | {
        staleReloadMode: 'blocking'
        handler: () => Promise<string> | string
      }
}) {
  const data = createControlledPromise<string>()
  const boundaryErrors: Array<Error> = []

  const rootRoute = createRootRoute({
    errorComponent: ({ error }) => {
      boundaryErrors.push(error)
      return <div data-testid="root-error">{error.message}</div>
    },
    component: () => <Outlet />,
  })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/layout',
    errorComponent: ({ error }) => {
      boundaryErrors.push(error)
      return <div data-testid="layout-error">{error.message}</div>
    },
    component: () => (
      <div data-testid="layout">
        <Outlet />
      </div>
    ),
  })
  const aRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/a',
    component: () => <div data-testid="route-a">A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/b',
    loader: opts?.bLoader,
    component: () => {
      const value = Solid.createMemo(() => data)
      return <div data-testid="route-b">{value()}</div>
    },
  })
  const cRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/c',
    loader: opts?.cLoader,
    component: () => <div data-testid="route-c">C</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([aRoute, bRoute, cRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/layout/a'] }),
  })
  return { router, data, boundaryErrors }
}

test('superseding a held commit with an async navigation keeps matches defined and error boundaries healthy', async () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const cLoader = createControlledPromise<string>()
  const { router, data, boundaryErrors } = setupLayoutWithErrorBoundaries({
    cLoader: () => cLoader,
  })

  render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  const navigationB = router.navigate({ to: '/layout/b' })
  await tick()
  expect(screen.getByTestId('route-a')).toBeInTheDocument()

  // Starting /c bumps status/location while /b is still held by Solid.
  const navigationC = router.navigate({ to: '/layout/c' })
  await tick()

  // Neither imperative reads nor reactive CatchBoundary reset keys may see
  // an undefined match entry.
  expect(router.stores.matches.get().every((m) => m !== undefined)).toBe(true)
  expect(boundaryErrors).toEqual([])
  expect(screen.getByTestId('route-a')).toBeInTheDocument()

  cLoader.resolve('c data')
  await navigationC
  await navigationB

  await waitFor(() => {
    expect(screen.getByTestId('route-c')).toBeInTheDocument()
  })
  expect(boundaryErrors).toEqual([])
  expect(errorSpy).not.toHaveBeenCalled()
  expect(warnSpy).not.toHaveBeenCalled()

  data.resolve('late')
  await tick()
  expect(screen.getByTestId('route-c')).toBeInTheDocument()
  expect(router.stores.status.get()).toBe('idle')
})

test('calling router.invalidate() while a commit is held does not throw or corrupt matches', async () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  let bLoaderCalls = 0
  const bReload = createControlledPromise<string>()
  const { router, data, boundaryErrors } = setupLayoutWithErrorBoundaries({
    bLoader: {
      staleReloadMode: 'blocking',
      handler: () => {
        bLoaderCalls++
        if (bLoaderCalls > 1) {
          return bReload
        }
        return 'initial b'
      },
    },
  })

  render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  const navigationB = router.navigate({ to: '/layout/b' })
  await tick()
  expect(screen.getByTestId('route-a')).toBeInTheDocument()

  // First invalidation bumps status/location while /b is held; a second
  // invalidation (or loadClientRoute reading presented matches) hits the
  // stale-epoch window.
  const invalidation1 = router.invalidate()
  await tick()
  expect(router.stores.matches.get().every((m) => m !== undefined)).toBe(true)

  const invalidation2 = router.invalidate()
  await tick()
  expect(router.stores.matches.get().every((m) => m !== undefined)).toBe(true)

  bReload.resolve('reloaded b')
  data.resolve('route b data')
  await Promise.all([navigationB, invalidation1, invalidation2])

  await waitFor(() => {
    expect(screen.getByTestId('route-b')).toHaveTextContent('route b data')
  })
  expect(boundaryErrors).toEqual([])
  expect(errorSpy).not.toHaveBeenCalled()
  expect(warnSpy).not.toHaveBeenCalled()
  expect(router.stores.status.get()).toBe('idle')
})

test('navigating back to the committed route while a commit is held clears the held route and settles', async () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { router, data, boundaryErrors } = setupLayoutWithErrorBoundaries()

  render(() => <RouterProvider router={router} />)
  expect(await screen.findByTestId('route-a')).toBeInTheDocument()
  await tick()

  const navigationB = router.navigate({ to: '/layout/b' })
  await tick()
  expect(screen.getByTestId('route-a')).toBeInTheDocument()

  const navigationA = router.navigate({ to: '/layout/a' })
  await navigationA
  await navigationB

  expect(screen.getByTestId('route-a')).toBeInTheDocument()
  expect(router.stores.byRoute.get('/layout/b')?.get()).toBeUndefined()
  expect(router.stores.status.get()).toBe('idle')

  data.resolve('late')
  await tick()
  expect(screen.getByTestId('route-a')).toBeInTheDocument()
  expect(screen.queryByTestId('route-b')).not.toBeInTheDocument()
  expect(boundaryErrors).toEqual([])
  expect(errorSpy).not.toHaveBeenCalled()
})

test('isPending() without an observer detects a held navigation through useRouterState()', async () => {
  const data = createControlledPromise<string>()
  let pendingFromUnselected: boolean | undefined
  let pendingFromSelected: boolean | undefined
  let pendingFromIds: boolean | undefined
  let pendingFromMatches: boolean | undefined

  const rootRoute = createRootRoute({
    component: () => {
      const state = useRouterState()
      const selectedMatches = useRouterState({ select: (s) => s.matches })
      return (
        <div>
          <button
            data-testid="probe"
            onClick={() => {
              pendingFromUnselected = Solid.isPending(() => state().matches)
              pendingFromSelected = Solid.isPending(() => selectedMatches())
              pendingFromIds = Solid.isPending(() =>
                probeRouter.stores.ids.get(),
              )
              pendingFromMatches = Solid.isPending(() =>
                probeRouter.stores.matches.get(),
              )
            }}
          >
            Probe
          </button>
          <Outlet />
        </div>
      )
    },
  })
  const aRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div data-testid="route-a">A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/b',
    component: () => {
      const value = Solid.createMemo(() => data)
      return <div data-testid="route-b">{value()}</div>
    },
  })
  const probeRouter = createRouter({
    routeTree: rootRoute.addChildren([aRoute, bRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(() => <RouterProvider router={probeRouter} />)
  const probeButton = await screen.findByTestId('probe')
  await tick()

  const navigation = probeRouter.navigate({ to: '/b' })
  await tick()

  // First click in an event handler (no reactive observer).
  probeButton.click()
  expect({
    pendingFromSelected,
    pendingFromUnselected,
    pendingFromIds,
    pendingFromMatches,
  }).toEqual({
    pendingFromSelected: true,
    pendingFromUnselected: true,
    pendingFromIds: true,
    pendingFromMatches: true,
  })

  // Second click checks when the epoch cache is already populated.
  pendingFromUnselected = undefined
  pendingFromSelected = undefined
  pendingFromIds = undefined
  pendingFromMatches = undefined
  probeButton.click()
  expect({
    pendingFromSelected,
    pendingFromUnselected,
    pendingFromIds,
    pendingFromMatches,
  }).toEqual({
    pendingFromSelected: true,
    pendingFromUnselected: true,
    pendingFromIds: true,
    pendingFromMatches: true,
  })

  data.resolve('done')
  await navigation
  await waitFor(() => {
    expect(screen.getByTestId('route-b')).toHaveTextContent('done')
  })
  expect(Solid.isPending(() => probeRouter.stores.__store.get().matches)).toBe(
    false,
  )
  expect(Solid.isPending(() => probeRouter.stores.ids.get())).toBe(false)
})
