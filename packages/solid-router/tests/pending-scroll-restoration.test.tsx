import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  window.sessionStorage.clear()
  window.history.scrollRestoration = 'auto'
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.scrollTo = vi.fn()
})

describe('pending component scroll restoration (#7749)', () => {
  test('resets window scroll to top when pendingComponent renders and preserves previous scroll on back navigation', async () => {
    let currentScrollY = 0
    const windowScrollTo = vi.fn((options?: ScrollToOptions | number) => {
      if (typeof options === 'object' && options.top !== undefined) {
        currentScrollY = options.top
        vi.stubGlobal('scrollY', currentScrollY)
      }
    })
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', currentScrollY)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const slowLoader = createControlledPromise<void>()
    onTestFinished(() => slowLoader.resolve())

    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/slow',
      loader: () => slowLoader,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Slow skeleton</div>,
      component: () => <div>Slow content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(() => <RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 1000
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    void router.navigate({ to: '/slow' })

    expect(await screen.findByText('Slow skeleton')).toBeInTheDocument()
    await waitFor(() => {
      expect(windowScrollTo).toHaveBeenCalledWith({
        top: 0,
        left: 0,
        behavior: undefined,
      })
    })
    expect(currentScrollY).toBe(0)

    // Asynchronous scroll event while pending must not overwrite home's saved scroll
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    router.history.back()
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => {
      expect(windowScrollTo).toHaveBeenCalledWith({
        top: 1000,
        left: 0,
        behavior: undefined,
      })
    })
    expect(currentScrollY).toBe(1000)
  })
})
