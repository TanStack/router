import { afterEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useLocation,
  useNavigate,
} from '../src'

afterEach(() => {
  cleanup()
})

function setup() {
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: function Index() {
      const dialog = useLocation({
        select: (location) => (location.state as any).dialog,
      })
      return <div>{dialog ? 'Index with a dialog' : 'Index'}</div>
    },
  })
  const nextRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/next',
    component: () => <div>Next</div>,
  })
  const slowData = createControlledPromise<string>()
  const slowRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/slow',
    loader: () => slowData,
    component: () => <div>Slow</div>,
  })
  const history = createMemoryHistory({ initialEntries: ['/'] })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, nextRoute, slowRoute]),
    history,
  })
  return { history, router, slowData }
}

describe('Transitioner remount', () => {
  // Zombie-router pin: once the provider unmounts, the history subscription
  // must be torn down so a later history change never re-drives the router.
  it('does not load after the provider unmounts', async () => {
    const { history, router } = setup()
    const loadSpy = vi.spyOn(router, 'load')

    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    first.unmount()
    loadSpy.mockClear()

    // A history change while unmounted must not reach the router.
    history.push('/next')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(loadSpy).not.toHaveBeenCalled()
    // Raw history advanced...
    expect(router.history.location.pathname).toBe('/next')
    // ...but the router never processed it, so its committed state stayed put.
    expect(router.state.location.pathname).toBe('/')

    loadSpy.mockRestore()
  })

  // Remounting the same router instance must re-establish the subscription so
  // navigation keeps working, without leaving a stale duplicate behind.
  it('re-subscribes and loads on remount with the same router', async () => {
    const { history, router } = setup()
    // Spy before the first mount so the subscription captures the spy by
    // reference - both the first and second mounts subscribe with it.
    const loadSpy = vi.spyOn(router, 'load')

    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    first.unmount()

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    // A push on the remounted provider must drive exactly one load, proving
    // the subscription was re-established (and is singular).
    loadSpy.mockClear()
    history.push('/next')
    expect(await screen.findByText('Next')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/next')
    await waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1))

    loadSpy.mockRestore()
  })

  it('loads the URL that changed while the provider was not mounted', async () => {
    const { history, router } = setup()
    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    first.unmount()

    history.push('/next')
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Next')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/next')
  })

  it('opens the URL of the mount, not the page that was still loading', async () => {
    const { history, router, slowData } = setup()
    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    act(() => void router.navigate({ to: '/slow' }))
    await waitFor(() => expect(router.state.status).toBe('pending'))
    first.unmount()

    history.back()
    render(<RouterProvider router={router} />)
    slowData.resolve('data')

    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    expect(router.state.location.pathname).toBe('/')
    expect(screen.queryByText('Slow')).toBeNull()
  })

  // For example a dialog that is open as long as its history entry is current.
  it('opens another history entry of the same URL', async () => {
    const { history, router } = setup()
    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await act(() =>
      router.navigate({ to: '/', state: { dialog: true } as any }),
    )
    expect(await screen.findByText('Index with a dialog')).toBeInTheDocument()
    first.unmount()

    history.back()
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Index')).toBeInTheDocument()
    expect(screen.queryByText('Index with a dialog')).toBeNull()
  })

  it('shows a cached page at once and loads its data again', async () => {
    const { history, router, slowData } = setup()
    const first = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Index')).toBeInTheDocument()
    slowData.resolve('data')
    await act(() => router.navigate({ to: '/slow' }))
    expect(screen.getByText('Slow')).toBeInTheDocument()
    await act(() => router.navigate({ to: '/' }))
    first.unmount()

    const reload = createControlledPromise<string>()
    const loader = vi.fn(() => reload)
    router.routesByPath['/slow'].options.loader = loader
    history.back()
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Slow')).toBeInTheDocument()
    expect(loader).toHaveBeenCalledTimes(1)
    await act(async () => reload.resolve('new data'))
  })

  it('opens the URL that changed while an <Activity> hid the app', async () => {
    const { history, router } = setup()
    const app = (mode: 'visible' | 'hidden') => (
      <React.Activity mode={mode}>
        <RouterProvider router={router} />
      </React.Activity>
    )
    const { rerender } = render(app('visible'))
    expect(await screen.findByText('Index')).toBeVisible()

    rerender(app('hidden'))
    history.push('/next')
    rerender(app('visible'))

    expect(await screen.findByText('Next')).toBeVisible()
    expect(router.state.location.pathname).toBe('/next')
  })

  // For example a page that opens its dialog when it is mounted. StrictMode runs
  // the effects of the router again after those of the page.
  it('leaves a navigation of the page to the blocker that holds it up', async () => {
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function Index() {
        const navigate = useNavigate()
        useBlocker({ shouldBlockFn: () => true, enableBeforeUnload: false })
        React.useEffect(() => {
          void navigate({ to: '/', hash: 'dialog' })
        }, [navigate])
        return <div>Index</div>
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()

    render(<RouterProvider router={router} />, { reactStrictMode: true })
    expect(await screen.findByText('Index')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    expect(router.history.location.href).toBe('/')
  })
})
