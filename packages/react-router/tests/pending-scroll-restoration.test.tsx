import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

function createDeferred() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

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
  test('resets window scroll to top when pendingComponent renders instead of waiting for loader completion', async () => {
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

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/slow',
      loader: () => loaderGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Slow skeleton</div>,
      component: () => <div>Slow content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    // Simulate user scrolling down on the home page
    currentScrollY = 1200
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/slow' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Slow skeleton')).toBeInTheDocument()
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
    expect(currentScrollY).toBe(0)

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('Slow content')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)
  })

  test('does not reset scroll before pendingMs elapses while the previous route is still shown', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 800)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/delayed-pending',
      loader: () => loaderGate.promise,
      pendingMs: 100,
      pendingMinMs: 0,
      pendingComponent: () => <div>Delayed skeleton</div>,
      component: () => <div>Delayed content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/delayed-pending' })
      await vi.advanceTimersByTimeAsync(50)
    })

    // Previous route is still visible; scroll must not have jumped yet.
    expect(screen.getByText('Home page')).toBeInTheDocument()
    expect(screen.queryByText('Delayed skeleton')).not.toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50)
    })

    // Now the pending component has rendered; scroll should reset to top.
    expect(screen.getByText('Delayed skeleton')).toBeInTheDocument()
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('Delayed content')).toBeInTheDocument()
  })

  test('respects resetScroll: false during pending and final render', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 600)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/no-reset',
      loader: () => loaderGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>No-reset skeleton</div>,
      component: () => <div>No-reset content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/no-reset', resetScroll: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('No-reset skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('No-reset content')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()
  })

  test('respects scrollRestoration predicate returning false during pending', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 600)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/opted-out',
      loader: () => loaderGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Opted-out skeleton</div>,
      component: () => <div>Opted-out content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: ({ location }) => location.pathname !== '/opted-out',
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/opted-out' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Opted-out skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('Opted-out content')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()
  })

  test('resets scrollToTopSelectors on child pendingComponent render while preserving unconfigured nested scrollers', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollTo', windowScrollTo)

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const mainScrollTo = vi.fn((options?: ScrollToOptions | number) => {
      const mainEl = document.getElementById('main-scroller')
      if (mainEl && typeof options === 'object' && options.top !== undefined) {
        mainEl.scrollTop = options.top
      }
    })

    const rootRoute = createRootRoute({
      component: () => (
        <div>
          <div id="sidebar-scroller" data-scroll-restoration-id="sidebar">
            Sidebar
          </div>
          <div
            id="main-scroller"
            data-scroll-restoration-id="main"
            ref={(el) => {
              if (el) {
                el.scrollTo = mainScrollTo as typeof el.scrollTo
              }
            }}
          >
            <Outlet />
          </div>
        </div>
      ),
    })
    const tabARoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/tab-a',
      component: () => <div>Tab A</div>,
    })
    const tabBRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/tab-b',
      loader: () => loaderGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Tab B skeleton</div>,
      component: () => <div>Tab B content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([tabARoute, tabBRoute]),
      history: createMemoryHistory({ initialEntries: ['/tab-a'] }),
      scrollRestoration: true,
      scrollToTopSelectors: ['#main-scroller'],
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Tab A')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    const sidebar = document.getElementById('sidebar-scroller')!
    const main = document.getElementById('main-scroller')!

    sidebar.scrollTop = 180
    sidebar.dispatchEvent(new Event('scroll', { bubbles: true }))
    main.scrollTop = 900
    main.dispatchEvent(new Event('scroll', { bubbles: true }))
    windowScrollTo.mockClear()
    mainScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/tab-b' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Tab B skeleton')).toBeInTheDocument()
    expect(main.scrollTop).toBe(0)
    expect(mainScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
    expect(sidebar.scrollTop).toBe(180)

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('Tab B content')).toBeInTheDocument()
    expect(main.scrollTop).toBe(0)
    expect(sidebar.scrollTop).toBe(180)
  })

  test('restores saved scroll position during pending on back navigation and preserves it on final render', async () => {
    let currentScrollY = 0
    let maxScrollY = Infinity
    const windowScrollTo = vi.fn((options?: ScrollToOptions | number) => {
      if (typeof options === 'object' && options.top !== undefined) {
        currentScrollY = Math.min(options.top, maxScrollY)
        vi.stubGlobal('scrollY', currentScrollY)
      }
    })
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', currentScrollY)
    vi.stubGlobal('scrollTo', windowScrollTo)

    let gateFirst = false
    const firstGate = createDeferred()
    onTestFinished(() => firstGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      gcTime: 0,
      staleTime: 0,
      loader: async () => {
        if (gateFirst) {
          await firstGate.promise
        }
      },
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>First skeleton</div>,
      component: () => <div>First page</div>,
    })
    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <div>Second page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, secondRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('First page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    // Scroll down on /first, then navigate to /second
    currentScrollY = 950
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByText('Second page')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)

    // Scroll down on /second, then go back to /first while its loader is slow
    currentScrollY = 300
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    // Simulate a short pending skeleton clamping scrollY to 200 during pending
    maxScrollY = 200
    gateFirst = true
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('First skeleton')).toBeInTheDocument()
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 950,
      left: 0,
      behavior: undefined,
    })
    expect(currentScrollY).toBe(200)

    // Full content mounts with full height, so final render retries 950
    maxScrollY = Infinity
    windowScrollTo.mockClear()

    await act(async () => {
      firstGate.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('First page')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 950,
      left: 0,
      behavior: undefined,
    })
    expect(currentScrollY).toBe(950)
  })

  test('going back while pending does not overwrite the previous route saved scroll position', async () => {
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

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/slow',
      loader: () => slowGate.promise,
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

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    // Scroll down on home page
    currentScrollY = 1100
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    await act(async () => {
      void router.navigate({ to: '/slow' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Slow skeleton')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)

    // Real browsers dispatch the scroll event from window.scrollTo asynchronously
    // after restoreScroll finishes; it must not corrupt the previous route's cache.
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    // Navigate back before /slow finishes loading
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('Home page')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 1100,
      left: 0,
      behavior: undefined,
    })
    expect(currentScrollY).toBe(1100)
  })

  test('hash navigation with pendingComponent still scrolls target into view on final render', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 800)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const loaderGate = createDeferred()
    onTestFinished(() => loaderGate.resolve())

    const scrollIntoView = vi.fn()

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const docRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/doc',
      loader: () => loaderGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Doc skeleton</div>,
      component: () => (
        <div>
          <section
            id="details"
            ref={(el) => {
              if (el) {
                el.scrollIntoView = scrollIntoView
              }
            }}
          >
            Details section
          </section>
        </div>
      ),
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, docRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/doc', hash: 'details' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Doc skeleton')).toBeInTheDocument()
    // Cross-page pending skeleton without #details resets window to top first
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
    expect(scrollIntoView).not.toHaveBeenCalled()

    await act(async () => {
      loaderGate.resolve()
      await navigation
    })

    expect(screen.getByText('Details section')).toBeInTheDocument()
    expect(scrollIntoView).toHaveBeenCalledWith(true)
  })

  test('pagehide while pending does not overwrite the previous route saved scroll position', async () => {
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

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/slow-pagehide',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Slow skeleton</div>,
      component: () => <div>Slow content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 1350
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    await act(async () => {
      void router.navigate({ to: '/slow-pagehide' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Slow skeleton')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)

    dispatchEvent(new PageTransitionEvent('pagehide'))

    const saved = JSON.parse(
      window.sessionStorage.getItem('tsr-scroll-restoration-v1_3') ?? '{}',
    )
    expect(saved['/']?.window).toEqual({ scrollX: 0, scrollY: 1350 })
  })

  test('interrupted resetScroll: false pending navigation still restores scroll on back navigation', async () => {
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

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      component: () => <div>First page</div>,
    })
    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <div>Second page</div>,
    })
    const thirdRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/third',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Third skeleton</div>,
      component: () => <div>Third page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, secondRoute, thirdRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('First page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 750
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByText('Second page')).toBeInTheDocument()

    currentScrollY = 250
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    await act(async () => {
      void router.navigate({ to: '/third', resetScroll: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Third skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      router.history.go(-2)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('First page')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 750,
      left: 0,
      behavior: undefined,
    })
    expect(currentScrollY).toBe(750)
  })

  test('applies scrollRestorationBehavior and default scroll-to-top without scrollRestoration option', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 500)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/smooth-slow',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Smooth skeleton</div>,
      component: () => <div>Smooth content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestorationBehavior: 'smooth',
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/smooth-slow' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Smooth skeleton')).toBeInTheDocument()
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: 'smooth',
    })

    await act(async () => {
      slowGate.resolve()
      await navigation
    })

    expect(screen.getByText('Smooth content')).toBeInTheDocument()
  })

  test('preserves manual user scrolling during pending skeleton instead of yanking back to top on final render', async () => {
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

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const articleRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/article',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Article skeleton</div>,
      component: () => <div>Article content</div>,
    })
    const nextRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/next',
      component: () => <div>Next page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, articleRoute, nextRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 1200
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/article' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Article skeleton')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)
    windowScrollTo.mockClear()

    // User scrolls down while the skeleton is displayed
    currentScrollY = 350
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      slowGate.resolve()
      await navigation
    })

    expect(screen.getByText('Article content')).toBeInTheDocument()
    // Must not yank the user back to top: 0
    expect(windowScrollTo).not.toHaveBeenCalled()
    expect(currentScrollY).toBe(350)

    // Navigating away and coming back must remember the 350 offset from /article
    await act(async () => {
      await router.navigate({ to: '/next' })
    })
    expect(screen.getByText('Next page')).toBeInTheDocument()
    expect(currentScrollY).toBe(0)
    windowScrollTo.mockClear()

    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('Article content')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 350,
      left: 0,
      behavior: undefined,
    })
  })

  test('unmounting RouterProvider before pending resolves does not leave scroll tracking stuck disabled', async () => {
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

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/unmount-mid-pending',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Unmounting skeleton</div>,
      component: () => <div>Resolved after unmount</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })

    const view = render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/unmount-mid-pending' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Unmounting skeleton')).toBeInTheDocument()

    // Unmount before commit so startTransition cannot emit onRendered
    view.unmount()
    router.startTransition = (fn) => {
      fn()
      return Promise.resolve(false)
    }

    await act(async () => {
      slowGate.resolve()
      await navigation
    })
    expect(router.state.status).toBe('idle')
    expect(router.state.resolvedLocation?.pathname).toBe('/unmount-mid-pending')

    // Subsequent scrolling on the resolved page must still be tracked and saved
    currentScrollY = 640
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))
    dispatchEvent(new PageTransitionEvent('pagehide'))

    const saved = JSON.parse(
      window.sessionStorage.getItem('tsr-scroll-restoration-v1_3') ?? '{}',
    )
    expect(saved['/unmount-mid-pending']?.window).toEqual({
      scrollX: 0,
      scrollY: 640,
    })
  })

  test('a blocked resetScroll: false navigation does not leak onto a subsequent navigation', async () => {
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

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>Other page</div>,
    })

    const history = createMemoryHistory({ initialEntries: ['/'] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, otherRoute]),
      history,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 500
    vi.stubGlobal('scrollY', currentScrollY)
    windowScrollTo.mockClear()

    const unblock = history.block({
      blockerFn: () => true,
      enableBeforeUnload: false,
    })

    await act(async () => {
      void router.navigate({ to: '/other', resetScroll: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(router.state.location.pathname).toBe('/')

    unblock()

    // A subsequent invalidate (which loads without a history action) must still reset scroll
    await act(async () => {
      await router.invalidate()
    })

    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('same-pathname hash navigation and hashScrollIntoView: false do not reset pending scroll to top', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 700)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const docGate = createDeferred()
    const noHashScrollGate = createDeferred()
    onTestFinished(() => {
      docGate.resolve()
      noHashScrollGate.resolve()
    })

    const rootRoute = createRootRoute({ component: Outlet })
    const docRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/doc',
      validateSearch: (search: Record<string, unknown>) => ({
        v: Number(search.v ?? 1),
      }),
      loaderDeps: ({ search }) => search,
      loader: async ({ deps }) => {
        if (deps.v === 2) {
          await docGate.promise
        }
      },
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Doc reload skeleton</div>,
      component: () => <div>Doc page</div>,
    })
    const otherDocRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other-doc',
      loader: () => noHashScrollGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Other doc skeleton</div>,
      component: () => <div>Other doc page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([docRoute, otherDocRoute]),
      history: createMemoryHistory({ initialEntries: ['/doc?v=1#intro'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Doc page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    // Same-pathname reload with new hash: pending skeleton must not jump to top
    let samePathNav!: Promise<void>
    await act(async () => {
      samePathNav = router.navigate({
        to: '/doc',
        search: { v: 2 },
        hash: 'section-2',
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Doc reload skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      docGate.resolve()
      await samePathNav
    })

    // Cross-pathname hash navigation with hashScrollIntoView: false must not scroll
    windowScrollTo.mockClear()
    let crossPathOptOut!: Promise<void>
    await act(async () => {
      crossPathOptOut = router.navigate({
        to: '/other-doc',
        hash: 'target',
        hashScrollIntoView: false,
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Other doc skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      noHashScrollGate.resolve()
      await crossPathOptOut
    })
  })

  test('honors resetScroll: false when router is configured with a basepath', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 550)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Basepath home</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/slow',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Basepath skeleton</div>,
      component: () => <div>Basepath slow</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      basepath: '/app',
      history: createMemoryHistory({ initialEntries: ['/app/'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Basepath home')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/slow', resetScroll: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Basepath skeleton')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()

    await act(async () => {
      slowGate.resolve()
      await navigation
    })

    expect(screen.getByText('Basepath slow')).toBeInTheDocument()
    expect(windowScrollTo).not.toHaveBeenCalled()
  })

  test('a blocked resetScroll: false navigation does not suppress a later raw history.push after invalidate', async () => {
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

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>Other page</div>,
    })

    const history = createMemoryHistory({ initialEntries: ['/'] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, otherRoute]),
      history,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    const unblock = history.block({
      blockerFn: () => true,
      enableBeforeUnload: false,
    })

    await act(async () => {
      void router.navigate({ to: '/other', resetScroll: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    unblock()

    await act(async () => {
      await router.invalidate()
    })

    currentScrollY = 420
    vi.stubGlobal('scrollY', currentScrollY)
    windowScrollTo.mockClear()

    await act(async () => {
      history.push('/other')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('Other page')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('catches and logs scroll callback exceptions during pending without rejecting render acknowledgement', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const unhandled = vi.fn()
    window.addEventListener('unhandledrejection', unhandled)
    onTestFinished(() =>
      window.removeEventListener('unhandledrejection', unhandled),
    )

    const slowGate = createDeferred()
    onTestFinished(() => slowGate.resolve())

    let shouldThrow = false
    const keyError = new Error('custom key failed during pending')

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/throwing-key',
      loader: () => slowGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Throwing key skeleton</div>,
      component: () => <div>Throwing key content</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, slowRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: true,
      getScrollRestorationKey: (location) => {
        if (shouldThrow && location.pathname === '/throwing-key') {
          throw keyError
        }
        return location.pathname
      },
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    shouldThrow = true
    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/throwing-key' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(screen.getByText('Throwing key skeleton')).toBeInTheDocument()
    expect(errorSpy).toHaveBeenCalledWith(keyError)

    shouldThrow = false
    await act(async () => {
      slowGate.resolve()
      await navigation
    })

    expect(screen.getByText('Throwing key content')).toBeInTheDocument()
    expect(unhandled).not.toHaveBeenCalled()
  })

  test('aborts stale pending scroll restore when scrollRestoration callback navigates synchronously', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 700)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const gateA = createDeferred()
    onTestFinished(() => gateA.resolve())
    let redirected = false

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const routeA = createRoute({
      getParentRoute: () => rootRoute,
      path: '/a',
      loader: () => gateA.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>A skeleton</div>,
      component: () => <div>A page</div>,
    })
    const routeB = createRoute({
      getParentRoute: () => rootRoute,
      path: '/b',
      component: () => <div>B page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, routeA, routeB]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      scrollRestoration: ({ location }) => {
        if (!redirected && location.pathname === '/a') {
          redirected = true
          void router.navigate({ to: '/b', resetScroll: false })
        }
        return true
      },
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    await act(async () => {
      void router.navigate({ to: '/a' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('B page')).toBeInTheDocument()
    })
    expect(windowScrollTo).not.toHaveBeenCalled()
  })

  test('preserves manual scroll after an unclamped pending cache restore and on shared nested scrollers', async () => {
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

    let gateFirst = false
    const firstGate = createDeferred()
    const thirdGate = createDeferred()
    onTestFinished(() => {
      firstGate.resolve()
      thirdGate.resolve()
    })

    const rootRoute = createRootRoute({
      component: () => (
        <div>
          <div id="shared-sidebar" data-scroll-restoration-id="shared-sidebar">
            Sidebar
          </div>
          <Outlet />
        </div>
      ),
    })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      gcTime: 0,
      staleTime: 0,
      loader: async () => {
        if (gateFirst) {
          await firstGate.promise
        }
      },
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Tall first skeleton</div>,
      component: () => <div>First page</div>,
    })
    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <div>Second page</div>,
    })
    const thirdRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/third',
      loader: () => thirdGate.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Third skeleton</div>,
      component: () => <div>Third page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, secondRoute, thirdRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('First page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    const sidebar = document.getElementById('shared-sidebar')!
    sidebar.scrollTop = 180
    sidebar.dispatchEvent(new Event('scroll', { bubbles: true }))
    currentScrollY = 950
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByText('Second page')).toBeInTheDocument()

    // Navigate forward to /third, scroll shared sidebar during pending, then resolve
    let thirdNav!: Promise<void>
    await act(async () => {
      thirdNav = router.navigate({ to: '/third' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Third skeleton')).toBeInTheDocument()

    sidebar.scrollTop = 260
    sidebar.dispatchEvent(new Event('scroll', { bubbles: true }))

    await act(async () => {
      thirdGate.resolve()
      await thirdNav
    })
    expect(screen.getByText('Third page')).toBeInTheDocument()
    expect(sidebar.scrollTop).toBe(260)

    // Go back twice to /first where tall skeleton restores 950 without clamping,
    // then user scrolls manually to 350 before /first finishes loading
    gateFirst = true
    windowScrollTo.mockClear()
    await act(async () => {
      router.history.go(-2)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Tall first skeleton')).toBeInTheDocument()
    expect(currentScrollY).toBe(950)
    windowScrollTo.mockClear()

    currentScrollY = 350
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      firstGate.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('First page')).toBeInTheDocument()
    })
    expect(windowScrollTo).not.toHaveBeenCalled()
    expect(currentScrollY).toBe(350)
  })

  test('preserves manual window scroll after a clamped pending restore', async () => {
    let currentScrollY = 0
    let maxScrollY = Infinity
    const windowScrollTo = vi.fn((options?: ScrollToOptions | number) => {
      if (typeof options === 'object' && options.top !== undefined) {
        currentScrollY = Math.min(options.top, maxScrollY)
        vi.stubGlobal('scrollY', currentScrollY)
      }
    })
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', currentScrollY)
    vi.stubGlobal('scrollTo', windowScrollTo)

    let gateFirst = false
    const firstGate = createDeferred()
    onTestFinished(() => firstGate.resolve())

    const rootRoute = createRootRoute({ component: Outlet })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      gcTime: 0,
      staleTime: 0,
      loader: async () => {
        if (gateFirst) {
          await firstGate.promise
        }
      },
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Short first skeleton</div>,
      component: () => <div>First page</div>,
    })
    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <div>Second page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, secondRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      scrollRestoration: true,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('First page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    currentScrollY = 950
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByText('Second page')).toBeInTheDocument()

    // Short skeleton clamps 950 -> 200 during pending
    maxScrollY = 200
    gateFirst = true
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Short first skeleton')).toBeInTheDocument()
    expect(currentScrollY).toBe(200)

    // User manually scrolls from clamped 200 -> 100 while skeleton is visible
    currentScrollY = 100
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    maxScrollY = Infinity
    windowScrollTo.mockClear()

    await act(async () => {
      firstGate.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('First page')).toBeInTheDocument()
    })
    expect(windowScrollTo).not.toHaveBeenCalled()
    expect(currentScrollY).toBe(100)
  })

  test('retries a clamped nested element restore after async CSSOM scroll event unless user scrolled it', async () => {
    vi.stubGlobal('scrollTo', vi.fn())

    let gateFirst = false
    let firstGate = createDeferred()
    onTestFinished(() => firstGate.resolve())

    let maxElementScroll = Infinity
    let backingScrollTop = 0

    const rootRoute = createRootRoute({
      component: () => (
        <div>
          <div
            id="clamped-scroller"
            data-scroll-restoration-id="clamped-scroller"
            ref={(el) => {
              if (el && !Object.getOwnPropertyDescriptor(el, 'scrollTop')) {
                Object.defineProperty(el, 'scrollTop', {
                  configurable: true,
                  get: () => backingScrollTop,
                  set: (val: number) => {
                    backingScrollTop = Math.min(val, maxElementScroll)
                  },
                })
                el.scrollTo = ((options?: ScrollToOptions | number) => {
                  if (
                    typeof options === 'object' &&
                    options.top !== undefined
                  ) {
                    backingScrollTop = Math.min(options.top, maxElementScroll)
                  }
                }) as typeof el.scrollTo
              }
            }}
          >
            <Outlet />
          </div>
        </div>
      ),
    })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      gcTime: 0,
      staleTime: 0,
      loader: async () => {
        if (gateFirst) {
          await firstGate.promise
        }
      },
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Short nested skeleton</div>,
      component: () => <div>First nested page</div>,
    })
    const secondRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/second',
      component: () => <div>Second nested page</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, secondRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
      scrollRestoration: true,
      scrollToTopSelectors: ['#clamped-scroller'],
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('First nested page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    const scroller = document.getElementById('clamped-scroller')!
    scroller.scrollTop = 950
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }))

    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByText('Second nested page')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(0)

    // Back #1: short skeleton clamps 950 -> 200 and queues an async CSSOM scroll event
    maxElementScroll = 200
    gateFirst = true
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Short nested skeleton')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(200)

    // Async CSSOM scroll event arrives while pending without any user scroll
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }))

    maxElementScroll = Infinity
    await act(async () => {
      firstGate.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('First nested page')).toBeInTheDocument()
    })
    expect(scroller.scrollTop).toBe(950)

    // Back #2: clamped 950 -> 200, then user manually scrolls to 110 -> preserve 110
    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    firstGate = createDeferred()
    maxElementScroll = 200
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Short nested skeleton')).toBeInTheDocument()
    expect(scroller.scrollTop).toBe(200)
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }))

    scroller.scrollTop = 110
    scroller.dispatchEvent(new Event('scroll', { bubbles: true }))

    maxElementScroll = Infinity
    await act(async () => {
      firstGate.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('First nested page')).toBeInTheDocument()
    })
    expect(scroller.scrollTop).toBe(110)
  })

  test('does not interpret or delete application state fields on raw history.push', async () => {
    const windowScrollTo = vi.fn()
    vi.stubGlobal('scrollX', 0)
    vi.stubGlobal('scrollY', 500)
    vi.stubGlobal('scrollTo', windowScrollTo)

    const rootRoute = createRootRoute({ component: Outlet })
    const homeRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home page</div>,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>Other page</div>,
    })

    const history = createMemoryHistory({ initialEntries: ['/'] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([homeRoute, otherRoute]),
      history,
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    windowScrollTo.mockClear()

    await act(async () => {
      history.push('/other', { __TSR_s: false })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await waitFor(() => {
      expect(screen.getByText('Other page')).toBeInTheDocument()
    })
    expect((router.state.location.state as any).__TSR_s).toBe(false)
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: undefined,
    })
  })

  test('saves pending scroll offset when a navigation starts inside onResolved', async () => {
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

    const gateB = createDeferred()
    onTestFinished(() => gateB.resolve())
    let forwardedFromB = false

    const rootRoute = createRootRoute({ component: Outlet })
    const routeA = createRoute({
      getParentRoute: () => rootRoute,
      path: '/a',
      component: () => <div>Route A</div>,
    })
    const routeB = createRoute({
      getParentRoute: () => rootRoute,
      path: '/b',
      loader: () => gateB.promise,
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => <div>Route B skeleton</div>,
      component: () => <div>Route B</div>,
    })
    const routeC = createRoute({
      getParentRoute: () => rootRoute,
      path: '/c',
      component: () => <div>Route C</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([routeA, routeB, routeC]),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
      scrollRestoration: true,
    })

    const unsub = router.subscribe('onResolved', (event) => {
      if (!forwardedFromB && event.toLocation.pathname === '/b') {
        forwardedFromB = true
        void router.navigate({ to: '/c' })
      }
    })
    onTestFinished(() => unsub())

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Route A')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    let navB!: Promise<void>
    await act(async () => {
      navB = router.navigate({ to: '/b' })
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByText('Route B skeleton')).toBeInTheDocument()

    // User scrolls Route B's pending skeleton to 320 before Route B resolves
    currentScrollY = 320
    vi.stubGlobal('scrollY', currentScrollY)
    document.dispatchEvent(new Event('scroll'))

    await act(async () => {
      gateB.resolve()
      await navB
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('Route C')).toBeInTheDocument()
    })
    expect(currentScrollY).toBe(0)
    windowScrollTo.mockClear()

    // Going back to Route B must restore 320
    await act(async () => {
      router.history.back()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await waitFor(() => {
      expect(screen.getByText('Route B')).toBeInTheDocument()
    })
    expect(windowScrollTo).toHaveBeenCalledWith({
      top: 320,
      left: 0,
      behavior: undefined,
    })
  })
})
