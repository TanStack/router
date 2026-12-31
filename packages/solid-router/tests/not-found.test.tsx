import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'

import {
  CatchNotFound,
  Link,
  Outlet,
  RouterProvider,
  createBrowserHistory,
  createControlledPromise,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  rootRouteId,
} from '../src'
import type { NotFoundRouteProps, RouterHistory } from '../src'

let history: RouterHistory

beforeEach(() => {
  history = createBrowserHistory()
  expect(window.location.pathname).toBe('/')
})

afterEach(() => {
  history.destroy()
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

test('a default not-found view keeps its input on revalidation and updates for a different post', async () => {
  const root = createRootRoute()
  let revision = 0
  const page = createRoute({
    getParentRoute: () => root,
    path: '/$post',
    loader: ({ params }) => notFound({ data: `${params.post}-${++revision}` }),
  })
  const router = createRouter({
    history,
    routeTree: root.addChildren([page]),
    defaultNotFoundComponent: (props) => (
      <input aria-label={String(props.data)} />
    ),
  })
  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/one' })
  const first = await screen.findByRole('textbox', { name: 'one-1' })
  await router.invalidate()
  expect(screen.getByRole('textbox', { name: 'one-2' })).toBe(first)
  await router.navigate({ to: '/two' })
  expect(screen.getByRole('textbox', { name: 'two-3' })).toBeVisible()
})

test.each([
  {
    notFoundMode: 'fuzzy' as const,
    expectedNotFoundComponent: 'settings-not-found',
  },
  {
    notFoundMode: 'root' as const,
    expectedNotFoundComponent: 'root-not-found',
  },
])(
  'correct notFoundComponent is rendered for mode=%s',
  async ({ notFoundMode, expectedNotFoundComponent }) => {
    const rootRoute = createRootRoute({
      component: () => (
        <div data-testid="root-component">
          <h1>Root Component</h1>
          <div>
            <Link data-testid="settings-link" to="/settings/">
              link to settings
            </Link>{' '}
            <Link data-testid="non-existing-link" to="/settings/does-not-exist">
              link to non-existing route
            </Link>
          </div>
          <Outlet />
        </div>
      ),
      notFoundComponent: () => (
        <span data-testid="root-not-found">Root Not Found Component</span>
      ),
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => (
        <div data-testid="index-component">
          <h2>Index Page</h2>
        </div>
      ),
    })

    const settingsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings',
      notFoundComponent: () => (
        <span data-testid="settings-not-found">
          Settings Not Found Component
        </span>
      ),
      component: () => (
        <div>
          <p>Settings Page Layout</p>
          <Outlet />
        </div>
      ),
    })

    const settingsIndexRoute = createRoute({
      getParentRoute: () => settingsRoute,
      path: '/',
      component: () => (
        <div data-testid="settings-index-component">Settings Page</div>
      ),
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        settingsRoute.addChildren([settingsIndexRoute]),
      ]),
      history,
      notFoundMode,
    })

    render(() => <RouterProvider router={router} />)
    await router.load()
    await screen.findByTestId('root-component')

    const settingsLink = screen.getByTestId('settings-link')
    settingsLink.click()

    const settingsIndexComponent = await screen.findByTestId(
      'settings-index-component',
    )
    expect(settingsIndexComponent).toBeInTheDocument()

    const nonExistingLink = screen.getByTestId('non-existing-link')
    nonExistingLink.click()

    const notFoundComponent = await screen.findByTestId(
      expectedNotFoundComponent,
      {},
      { timeout: 1000 },
    )
    expect(notFoundComponent).toBeInTheDocument()
  },
)

test('defaultNotFoundComponent and notFoundComponent receives data props via spread operator', async () => {
  const isCustomData = (data: unknown): data is typeof customData => {
    return 'message' in (data as typeof customData)
  }

  const customData = {
    message: 'Custom not found message',
  }

  const DefaultNotFoundComponentWithProps = (props: NotFoundRouteProps) => (
    <div data-testid="default-not-found-with-props">
      <span data-testid="message">
        {isCustomData(props.data) && <span>{props.data.message}</span>}
      </span>
    </div>
  )

  const rootRoute = createRootRoute({
    component: () => (
      <div data-testid="root-component">
        <h1>Root Component</h1>
        <div>
          <Link
            data-testid="default-not-found-route-link"
            to="/default-not-found-route"
          >
            link to default not found route
          </Link>
          <Link data-testid="not-found-route-link" to="/not-found-route">
            link to not found route
          </Link>
        </div>
        <Outlet />
      </div>
    ),
  })

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <div data-testid="index-component">
        <h2>Index Page</h2>
      </div>
    ),
  })

  const defaultNotFoundRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/default-not-found-route',
    loader: () => {
      throw notFound({ data: customData })
    },
    component: () => (
      <div data-testid="default-not-found-route-component">
        Should not render
      </div>
    ),
  })

  const notFoundRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/not-found-route',
    loader: () => {
      throw notFound({ data: customData })
    },
    component: () => (
      <div data-testid="not-found-route-component">Should not render</div>
    ),
    notFoundComponent: (props) => (
      <div data-testid="not-found-with-props">
        <span data-testid="message">
          {isCustomData(props.data) && <span>{props.data.message}</span>}
        </span>
      </div>
    ),
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      defaultNotFoundRoute,
      notFoundRoute,
    ]),
    history,
    defaultNotFoundComponent: DefaultNotFoundComponentWithProps,
  })

  render(() => <RouterProvider router={router} />)
  await router.load()
  await screen.findByTestId('root-component')

  const defaultNotFoundRouteLink = screen.getByTestId(
    'default-not-found-route-link',
  )
  defaultNotFoundRouteLink.click()

  const defaultNotFoundComponent = await screen.findByTestId(
    'default-not-found-with-props',
    {},
    { timeout: 1000 },
  )
  expect(defaultNotFoundComponent).toBeInTheDocument()

  const defaultNotFoundComponentMessage = await screen.findByTestId('message')
  expect(defaultNotFoundComponentMessage).toHaveTextContent(customData.message)

  const notFoundRouteLink = screen.getByTestId('not-found-route-link')
  notFoundRouteLink.click()

  const notFoundComponent = await screen.findByTestId(
    'not-found-with-props',
    {},
    { timeout: 1000 },
  )
  expect(notFoundComponent).toBeInTheDocument()

  const errorMessageComponent = await screen.findByTestId('message')
  expect(errorMessageComponent).toHaveTextContent(customData.message)
})

test.each([
  ['notFoundComponent', () => notFound(), 'Child not found', 0],
  ['errorComponent', () => new Error('broken page'), 'Child: broken page', 1],
] as const)(
  'a route with both views shows its %s for what its component throws',
  async (_view, getThrown, text, caught) => {
    const onCatch = vi.fn()
    const rootRoute = createRootRoute({ component: Outlet })
    const childRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      component: () => {
        throw getThrown()
      },
      errorComponent: ({ error }) => <span>Child: {error.message}</span>,
      notFoundComponent: () => <span>Child not found</span>,
      onCatch,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([childRoute]),
      history,
    })

    render(() => <RouterProvider router={router} />)
    await router.navigate({ to: '/child' })

    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(onCatch).toHaveBeenCalledTimes(caught)
  },
)

test('the parent route shows the error of a notFoundComponent that displays a thrown notFound', async () => {
  const rootRoute = createRootRoute({ component: Outlet })
  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    component: Outlet,
    errorComponent: ({ error }) => <span>Parent: {error.message}</span>,
  })
  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    component: () => {
      throw notFound()
    },
    notFoundComponent: () => {
      throw new Error('broken view')
    },
    errorComponent: () => <span>Child error</span>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
  })

  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByText('Parent: broken view')).toBeInTheDocument()
  expect(screen.queryByText('Child error')).not.toBeInTheDocument()
})

test('component-thrown bare notFound renders current route notFoundComponent', async () => {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => <span data-testid="root-not-found">Root</span>,
  })

  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="parent-not-found">Parent not found</span>
    ),
  })

  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    notFoundComponent: () => (
      <span data-testid="child-not-found">Child not found</span>
    ),
    component: () => {
      throw notFound()
    },
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
    notFoundMode: 'fuzzy',
  })

  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('child-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('parent-not-found')).not.toBeInTheDocument()
  expect(screen.queryByTestId('root-not-found')).not.toBeInTheDocument()
})

test.each([false, true])(
  'component-thrown bare notFound falls back to nearest ancestor notFoundComponent (child errorComponent: %s)',
  async (childHandlesErrors) => {
    const rootRoute = createRootRoute({
      component: () => <Outlet />,
      notFoundComponent: () => <span data-testid="root-not-found">Root</span>,
    })

    const parentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      component: () => <Outlet />,
      notFoundComponent: () => (
        <span data-testid="parent-not-found">Parent not found</span>
      ),
    })

    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      errorComponent: childHandlesErrors
        ? () => <span>Child error</span>
        : undefined,
      component: () => {
        throw notFound()
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history,
      notFoundMode: 'fuzzy',
    })

    render(() => <RouterProvider router={router} />)
    await router.navigate({ to: '/parent/child' })

    expect(await screen.findByTestId('parent-not-found')).toBeInTheDocument()
    expect(screen.queryByTestId('root-not-found')).not.toBeInTheDocument()
    expect(screen.queryByText('Child error')).not.toBeInTheDocument()
  },
)

// The throwing route does not show the default view itself: an application can
// put its own `CatchNotFound` around an `<Outlet />`.
test.each([
  {
    text: 'Default view of __root__',
    defaultNotFoundComponent: ({ routeId }: NotFoundRouteProps) => (
      <p>{`Default view of ${routeId}`}</p>
    ),
  },
  {
    // The view gets the ID of the route that it replaces.
    text: 'Default view of __root__',
    defaultNotFoundComponent: ({ routeId }: NotFoundRouteProps) => (
      <p>{`Default view of ${routeId}`}</p>
    ),
    indexNotFoundComponent: () => <p>Index view</p>,
    routeId: '/_layout',
  },
  {
    text: 'Root view',
    defaultNotFoundComponent: () => <p>Default view</p>,
    rootNotFoundComponent: () => <p>Root view</p>,
    indexNotFoundComponent: () => <p>Index view</p>,
    routeId: '/_layout',
  },
])(
  'the root shows "$text" for a component-thrown notFound that no other route displays (routeId: $routeId)',
  async ({
    text,
    defaultNotFoundComponent,
    rootNotFoundComponent,
    indexNotFoundComponent,
    routeId,
  }) => {
    const rootRoute = createRootRoute({
      component: () => (
        <main>
          <Outlet />
        </main>
      ),
      errorComponent: () => <p>Root error</p>,
      notFoundComponent: rootNotFoundComponent,
    })
    const layoutRoute = createRoute({
      getParentRoute: () => rootRoute,
      id: '_layout',
      component: Outlet,
    })
    const indexRoute = createRoute({
      getParentRoute: () => layoutRoute,
      path: '/',
      component: () => {
        throw notFound({ routeId: routeId as '/_layout' | undefined })
      },
      notFoundComponent: indexNotFoundComponent,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <p>Other page</p>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        layoutRoute.addChildren([indexRoute]),
        otherRoute,
      ]),
      history,
      defaultNotFoundComponent,
    })

    const { container } = render(() => <RouterProvider router={router} />)

    await waitFor(() => expect(container.textContent).toBe(text))
    expect(container.querySelector('main')).toBeNull()

    await router.navigate({ to: '/other' })
    await waitFor(() => expect(container.textContent).toBe('Other page'))
    expect(container.querySelector('main')).not.toBeNull()
  },
)

test('a CatchNotFound around an outlet wins over the default view', async () => {
  const rootRoute = createRootRoute({
    component: () => (
      <CatchNotFound fallback={() => <p>Own view</p>}>
        <Outlet />
      </CatchNotFound>
    ),
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => {
      throw notFound()
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history,
    defaultNotFoundComponent: () => <p>Default view</p>,
  })

  render(() => <RouterProvider router={router} />)

  expect(await screen.findByText('Own view')).toBeInTheDocument()
})

test('a route shows its own view for an error that another page has thrown before', async () => {
  const missing = notFound()
  const throwMissing = () => {
    throw missing
  }
  const rootRoute = createRootRoute({
    notFoundComponent: () => <p>Root view</p>,
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: throwMissing,
  })
  const editRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/edit',
    component: throwMissing,
    notFoundComponent: () => <p>Edit view</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, editRoute]),
    history,
  })

  render(() => <RouterProvider router={router} />)
  await screen.findByText('Root view')

  await router.navigate({ to: '/edit' })
  expect(await screen.findByText('Edit view')).toBeInTheDocument()
})

test('beforeLoad notFound with routeId targets parent notFoundComponent', async () => {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="root-not-found">Root not found</span>
    ),
  })

  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="parent-not-found">Parent not found</span>
    ),
  })

  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    beforeLoad: () => {
      throw notFound({ routeId: parentRoute.id })
    },
    component: () => <span data-testid="child-component">Child</span>,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
  })

  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('parent-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test('beforeLoad notFound with routeId targets parent boundary and preserves parent loader data', async () => {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="root-not-found">Root not found</span>
    ),
  })

  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => ({ message: 'ready' }),
    component: () => <Outlet />,
    notFoundComponent: () => {
      const loaderData = parentRoute.useLoaderData()
      return (
        <span data-testid="parent-not-found-with-loader-data">
          {loaderData().message}
        </span>
      )
    },
  })

  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    beforeLoad: () => {
      throw notFound({ routeId: parentRoute.id })
    },
    component: () => <span data-testid="child-component">Child</span>,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
  })

  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(
    await screen.findByTestId('parent-not-found-with-loader-data'),
  ).toHaveTextContent('ready')
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test('beforeLoad notFound with routeId targets root notFoundComponent', async () => {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="root-not-found">Root not found</span>
    ),
  })

  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="parent-not-found">Parent not found</span>
    ),
  })

  const childRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    beforeLoad: () => {
      throw notFound({ routeId: rootRouteId })
    },
    component: () => <span data-testid="child-component">Child</span>,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
  })

  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('root-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test('CatchNotFound shows its fallback until the next page is ready and passes other errors on', async () => {
  const gate = createControlledPromise<void>()
  const onCatch = vi.fn()
  const rootRoute = createRootRoute({
    component: () => (
      <CatchNotFound
        onCatch={onCatch}
        fallback={(error) => <span>Missing: {String(error.data)}</span>}
      >
        <Outlet />
      </CatchNotFound>
    ),
    errorComponent: ({ error }) => <span>Root: {error.message}</span>,
  })
  const missingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/missing',
    component: () => {
      throw notFound({ data: 'no such page' })
    },
  })
  const brokenRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/broken',
    beforeLoad: () => gate,
    component: () => {
      throw new Error('broken page')
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([missingRoute, brokenRoute]),
    history,
  })
  render(() => <RouterProvider router={router} />)
  await router.navigate({ to: '/missing' })
  expect(await screen.findByText('Missing: no such page')).toBeVisible()

  const navigation = router.navigate({ to: '/broken' })
  expect(screen.getByText('Missing: no such page')).toBeVisible()
  gate.resolve()
  await navigation

  expect(await screen.findByText('Root: broken page')).toBeVisible()
  expect(screen.queryByText('Missing: no such page')).toBeNull()
  expect(onCatch).toHaveBeenCalledTimes(1)
})
