import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/vue'
import { createMemoryHistory } from '@tanstack/history'
import { createControlledPromise, notFound } from '@tanstack/router-core'
import {
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

const outletWarning = (
  component: 'pendingComponent' | 'errorComponent' | 'notFoundComponent',
) =>
  `Warning: An <Outlet /> was rendered inside a ${component}. <Outlet /> should only be rendered inside a route component.`

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('renders nothing inside a router but outside a route match', async () => {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <span>Root</span> }),
    history: createMemoryHistory(),
  })
  await router.load()

  const { container } = render(
    <RouterContextProvider router={router}>
      <span>Shell</span>
      <Outlet />
    </RouterContextProvider>,
  )

  expect(container.textContent).toBe('Shell')
})

test('does not warn when Outlet is rendered inside a route component', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <span>Root route</span>
        <Outlet />
      </>
    ),
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <span>Index route</span>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Index route')).toBeInTheDocument()
  expect(warn).not.toHaveBeenCalled()
})

test('warns when Outlet is rendered inside a pendingComponent', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const pending = createControlledPromise<void>()
  const rootRoute = createRootRoute({ component: Outlet })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <span>Index route</span>,
  })
  const pendingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/pending',
    loader: () => pending,
    pendingMs: 0,
    pendingComponent: () => (
      <>
        <span>Pending route</span>
        <Outlet />
      </>
    ),
    component: () => <span>Resolved route</span>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, pendingRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)
  await screen.findByText('Index route')

  const navigation = router.navigate({ to: '/pending' })
  expect(await screen.findByText('Pending route')).toBeInTheDocument()
  pending.resolve()
  await navigation

  expect(warn).toHaveBeenCalledWith(outletWarning('pendingComponent'))
})

test('warns when Outlet is rendered inside an errorComponent', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rootRoute = createRootRoute({ component: Outlet })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => {
      throw new Error('Loader failed')
    },
    errorComponent: () => (
      <>
        <span>Error route</span>
        <Outlet />
      </>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Error route')).toBeInTheDocument()
  expect(warn).toHaveBeenCalledWith(outletWarning('errorComponent'))
})

test.each([new Error('Loader failed'), false, 0, '', null, undefined])(
  'warns with the current component after a fallback transition with %s',
  async (error) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const pending = createControlledPromise<void>()
    const FallbackComponent = (props: { error?: unknown }) => (
      <>
        <span>{'error' in props ? 'Error route' : 'Pending route'}</span>
        <Outlet />
      </>
    )
    const rootRoute = createRootRoute({ component: Outlet })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <span>Index route</span>,
    })
    const transitionRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/transition',
      loader: () => pending,
      pendingMs: 0,
      pendingComponent: FallbackComponent,
      errorComponent: FallbackComponent,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, transitionRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    render(<RouterProvider router={router} />)
    await screen.findByText('Index route')

    const navigation = router.navigate({ to: '/transition' })
    expect(await screen.findByText('Pending route')).toBeInTheDocument()
    pending.reject(error)
    await navigation

    expect(await screen.findByText('Error route')).toBeInTheDocument()
    expect(warn).toHaveBeenCalledWith(outletWarning('pendingComponent'))
    expect(warn).toHaveBeenCalledWith(outletWarning('errorComponent'))
  },
)

test('warns when Outlet is rendered inside a notFoundComponent', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rootRoute = createRootRoute({ component: Outlet })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <span>Index route</span>,
  })
  const notFoundRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/not-found',
    component: () => {
      throw notFound()
    },
    notFoundComponent: () => (
      <>
        <span>Not found route</span>
        <Outlet />
      </>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, notFoundRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)
  await screen.findByText('Index route')
  await router.navigate({ to: '/not-found' })

  expect(await screen.findByText('Not found route')).toBeInTheDocument()
  expect(warn).toHaveBeenCalledWith(outletWarning('notFoundComponent'))
})

test.each([
  [
    'an error',
    '/layout/page',
    () => {
      throw new Error('Loader failed')
    },
  ],
  [
    'a notFound()',
    '/layout/page',
    () => {
      throw notFound()
    },
  ],
  ['an unknown URL', '/layout/unknown', () => {}],
])(
  'an Outlet inside the view that a layout displays for %s stays empty',
  async (_, url, loader) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let renders = 0
    const FailureView = () => (
      <div>
        <span>Failure</span>
        {/* The limit ends a view that renders itself again and again. */}
        {++renders < 20 ? <Outlet /> : null}
      </div>
    )
    const rootRoute = createRootRoute()
    const layoutRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/layout',
      component: () => (
        <div>
          <span>Layout</span>
          <Outlet />
        </div>
      ),
      errorComponent: FailureView,
      notFoundComponent: FailureView,
    })
    const pageRoute = createRoute({
      getParentRoute: () => layoutRoute,
      path: '/page',
      loader,
      component: () => <span>Page</span>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
      history: createMemoryHistory({ initialEntries: [url] }),
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findAllByText('Failure')).toHaveLength(1)
    expect(screen.getByText('Layout')).toBeInTheDocument()
    expect(screen.queryByText('Page')).not.toBeInTheDocument()
  },
)

test('a router inside the view that a layout displays shows its own failures', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const innerRoot = createRootRoute({
    notFoundComponent: () => <span>Inner not found</span>,
  })
  const innerRouter = createRouter({
    routeTree: innerRoot.addChildren([
      createRoute({
        getParentRoute: () => innerRoot,
        path: '/',
        component: () => <span>Inner page</span>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const rootRoute = createRootRoute({
    notFoundComponent: () => <RouterProvider router={innerRouter} />,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: '/' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/unknown'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Inner page')).toBeInTheDocument()
  await innerRouter.navigate({ to: '/unknown' as any })
  expect(await screen.findByText('Inner not found')).toBeInTheDocument()
})

const fail = () => {
  throw new Error('Loader failed')
}

async function renderFailedLayout(
  layoutLoader: () => void,
  pageLoader: () => void,
) {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const FailureView = () => (
    <div>
      <span>Failure</span>
      <Outlet />
    </div>
  )
  const rootRoute = createRootRoute()
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/layout',
    loader: layoutLoader,
    component: Outlet,
    errorComponent: FailureView,
    notFoundComponent: FailureView,
  })
  const pageRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/page',
    loader: pageLoader,
    component: () => <span>Page</span>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
    history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
    defaultPendingComponent: () => <span>Loading</span>,
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Failure')).toBeInTheDocument()
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
}

test('an Outlet inside the view that replaces a layout shows a page that has loaded', async () => {
  await renderFailedLayout(fail, () => {})

  expect(screen.getByText('Page')).toBeInTheDocument()
})

test.each([
  ['failed, too', fail, fail],
  [
    'thrown a notFound() for the layout',
    () => {},
    () => {
      throw notFound({ routeId: '/layout' })
    },
  ],
])(
  'an Outlet inside the view that replaces a layout does not wait for a page that has %s',
  async (_, layoutLoader, pageLoader) => {
    await renderFailedLayout(layoutLoader, pageLoader)

    expect(screen.queryByText('Loading')).not.toBeInTheDocument()
  },
)
