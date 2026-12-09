import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/vue'

import {
  CatchNotFound,
  Link,
  Outlet,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  rootRouteId,
} from '../src'
import { createRequestHandler, renderRouterToString } from '../src/ssr/server'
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

    render(<RouterProvider router={router} />)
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

  render(<RouterProvider router={router} />)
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

  render(<RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('child-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('parent-not-found')).not.toBeInTheDocument()
  expect(screen.queryByTestId('root-not-found')).not.toBeInTheDocument()
})

test('component-thrown bare notFound falls back to nearest ancestor notFoundComponent', async () => {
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
    component: () => {
      throw notFound()
    },
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
    notFoundMode: 'fuzzy',
  })

  render(<RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('parent-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('root-not-found')).not.toBeInTheDocument()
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
    notFoundMode: 'fuzzy',
  })

  render(<RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('root-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test('beforeLoad notFound with routeId targets parent boundary and preserves parent loader data', async () => {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
    notFoundComponent: () => (
      <span data-testid="root-not-found">Root not found</span>
    ),
  })

  const ParentNotFoundComponent = defineComponent({
    setup() {
      const loaderData = parentRoute.useLoaderData()
      return () => (
        <span data-testid="parent-not-found-with-loader-data">
          {loaderData.value.message}
        </span>
      )
    },
  })

  const parentRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => ({ message: 'ready' }),
    component: () => <Outlet />,
    notFoundComponent: ParentNotFoundComponent,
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
    notFoundMode: 'fuzzy',
  })

  render(<RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(
    await screen.findByTestId('parent-not-found-with-loader-data'),
  ).toHaveTextContent('ready')
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test('beforeLoad notFound with non-exact routeId falls back to root notFoundComponent', async () => {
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
      throw notFound({ routeId: `${parentRoute.id}/` as never })
    },
    component: () => <span data-testid="child-component">Child</span>,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history,
    notFoundMode: 'fuzzy',
  })

  render(<RouterProvider router={router} />)
  await router.navigate({ to: '/parent/child' })

  expect(await screen.findByTestId('root-not-found')).toBeInTheDocument()
  expect(screen.queryByTestId('parent-not-found')).not.toBeInTheDocument()
  expect(screen.queryByTestId('child-component')).not.toBeInTheDocument()
})

test.each(['client', 'server'] as const)(
  'untargeted child notFound keeps parent mounted on %s while explicit routeId replaces parent',
  async (env) => {
    for (const mode of ['bare', 'parent', 'root'] as const) {
      const rootRoute = createRootRoute({
        component: () => (
          <div data-testid="root-shell">
            Root Shell
            <Outlet />
          </div>
        ),
        notFoundComponent: () => (
          <div data-testid="root-not-found">Root NF</div>
        ),
      })
      const ParentShell = defineComponent({
        setup() {
          const data = parentRoute.useLoaderData()
          return () => (
            <div data-testid="parent-shell">
              Parent Shell ({data.value.label})
              <Outlet />
            </div>
          )
        },
      })
      const parentRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        loader: () => ({ label: 'parent-ready' }),
        component: ParentShell,
        notFoundComponent: () => (
          <div data-testid="parent-not-found">Parent NF</div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          if (mode === 'parent') {
            throw notFound({ routeId: parentRoute.id })
          }
          if (mode === 'root') {
            throw notFound({ routeId: rootRouteId })
          }
          throw notFound()
        },
        component: () => <div data-testid="child">Child</div>,
      })
      const routeTree = rootRoute.addChildren([
        parentRoute.addChildren([childRoute]),
      ])

      if (env === 'client') {
        cleanup()
        const router = createRouter({
          routeTree,
          history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
        })
        render(<RouterProvider router={router} />)
        await router.load()

        if (mode === 'bare') {
          expect(await screen.findByTestId('parent-shell')).toContainElement(
            screen.getByTestId('parent-not-found'),
          )
          expect(screen.getByTestId('parent-shell')).toHaveTextContent(
            'Parent Shell (parent-ready)',
          )
        } else if (mode === 'parent') {
          expect(
            await screen.findByTestId('parent-not-found'),
          ).toBeInTheDocument()
          expect(screen.queryByTestId('parent-shell')).not.toBeInTheDocument()
        } else {
          expect(await screen.findByTestId('root-shell')).toContainElement(
            screen.getByTestId('root-not-found'),
          )
          expect(screen.queryByTestId('parent-shell')).not.toBeInTheDocument()
        }
      } else {
        const response = await createRequestHandler({
          request: new Request('http://localhost/parent/child'),
          createRouter: () => createRouter({ routeTree, isServer: true }),
        })(({ router, responseHeaders }) =>
          renderRouterToString({
            router,
            responseHeaders,
            App: RouterProvider,
          }),
        )
        expect(response.status).toBe(404)
        const html = (await response.text()).replace(/<!--[\s\S]*?-->/g, '')
        if (mode === 'bare') {
          expect(html).toContain('Parent Shell (parent-ready)')
          expect(html).toContain('Parent NF')
        } else if (mode === 'parent') {
          expect(html).toContain('Root Shell')
          expect(html).not.toContain('Parent Shell')
          expect(html).toContain('Parent NF')
        } else {
          expect(html).toContain('Root Shell')
          expect(html).not.toContain('Parent Shell')
          expect(html).toContain('Root NF')
        }
      }
    }
  },
)

test.each([
  { mode: 'bare' as const, childHasError: false, hasDefaultError: false },
  { mode: 'bare' as const, childHasError: true, hasDefaultError: false },
  { mode: 'bare' as const, childHasError: false, hasDefaultError: true },
  { mode: 'parent' as const, childHasError: true, hasDefaultError: false },
  { mode: 'root' as const, childHasError: true, hasDefaultError: false },
])(
  'render-time child throw notFound ($mode, childHasError=$childHasError, defaultError=$hasDefaultError) bubbles consistently',
  async ({ mode, childHasError, hasDefaultError }) => {
    const rootRoute = createRootRoute({
      component: () => (
        <div data-testid="root-shell">
          Root Shell
          <Outlet />
        </div>
      ),
      notFoundComponent: ({ routeId }) => (
        <div data-testid="root-not-found">Root Render NF ({routeId})</div>
      ),
    })
    const parentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      component: () => (
        <div data-testid="parent-shell">
          Parent Shell
          <Outlet />
        </div>
      ),
      notFoundComponent: ({ routeId }) => (
        <div data-testid="parent-not-found">Parent Render NF ({routeId})</div>
      ),
    })
    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      errorComponent: childHasError
        ? ({ error }) => <div data-testid="child-error">{String(error)}</div>
        : undefined,
      component: () => {
        if (mode === 'parent') {
          throw notFound({ routeId: parentRoute.id })
        }
        if (mode === 'root') {
          throw notFound({ routeId: rootRouteId })
        }
        throw notFound()
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history,
      defaultErrorComponent: hasDefaultError
        ? ({ error }) => <div data-testid="default-error">{String(error)}</div>
        : undefined,
    })

    render(<RouterProvider router={router} />)
    await router.navigate({ to: '/parent/child' })

    expect(screen.queryByTestId('child-error')).not.toBeInTheDocument()
    expect(screen.queryByTestId('default-error')).not.toBeInTheDocument()
    if (mode === 'bare') {
      const parentNotFound = await screen.findByTestId('parent-not-found')
      expect(screen.getByTestId('parent-shell')).toContainElement(
        parentNotFound,
      )
      expect(parentNotFound).toHaveTextContent(
        `Parent Render NF (${parentRoute.id})`,
      )
    } else if (mode === 'parent') {
      expect(await screen.findByTestId('parent-not-found')).toHaveTextContent(
        `Parent Render NF (${parentRoute.id})`,
      )
      expect(screen.queryByTestId('parent-shell')).not.toBeInTheDocument()
    } else {
      const rootNotFound = await screen.findByTestId('root-not-found')
      expect(screen.getByTestId('root-shell')).toContainElement(rootNotFound)
      expect(rootNotFound).toHaveTextContent(`Root Render NF (${rootRouteId})`)
      expect(screen.queryByTestId('parent-shell')).not.toBeInTheDocument()
    }
  },
)

test.each(['loader', 'render'] as const)(
  'explicit routeId targeting a parent without notFoundComponent bubbles to grandparent Outlet (%s)',
  async (phase) => {
    const rootRoute = createRootRoute({
      component: () => (
        <div data-testid="root-shell">
          <Outlet />
        </div>
      ),
    })
    const gpRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/gp',
      component: () => (
        <div data-testid="gp-shell">
          GP Shell
          <Outlet />
        </div>
      ),
      notFoundComponent: ({ routeId }) => (
        <div data-testid="gp-not-found">GP NF ({routeId})</div>
      ),
    })
    const parentRoute = createRoute({
      getParentRoute: () => gpRoute,
      path: '/parent',
      component: () => (
        <div data-testid="parent-shell">
          Parent Shell
          <Outlet />
        </div>
      ),
    })
    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader:
        phase === 'loader'
          ? () => {
              throw notFound({ routeId: parentRoute.id })
            }
          : undefined,
      component: () => {
        if (phase === 'render') {
          throw notFound({ routeId: parentRoute.id })
        }
        return <div data-testid="child">Child</div>
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        gpRoute.addChildren([parentRoute.addChildren([childRoute])]),
      ]),
      history,
    })

    render(<RouterProvider router={router} />)
    await router.navigate({ to: '/gp/parent/child' })

    const gpNotFound = await screen.findByTestId('gp-not-found')
    expect(screen.getByTestId('gp-shell')).toContainElement(gpNotFound)
    expect(gpNotFound).toHaveTextContent(`GP NF (${gpRoute.id})`)
    expect(screen.queryByTestId('parent-shell')).not.toBeInTheDocument()
  },
)

test('CatchNotFound captures synchronous notFound() throws directly inside its default slot and supports legacy children prop', async () => {
  const throwNotFoundDirectly = (): never => {
    throw notFound({ data: 'direct-slot' })
  }
  const ThrowingChild = defineComponent({
    setup() {
      return () => {
        throw notFound({ data: 'legacy-children' })
      }
    },
  })

  const rootRoute = createRootRoute({
    component: () => (
      <div>
        {h(
          CatchNotFound,
          {
            fallback: (error) => (
              <div data-testid="direct-slot-nf">
                Direct slot NF: {String(error.data)}
              </div>
            ),
          },
          {
            default: () => [throwNotFoundDirectly()],
          },
        )}
        {h(CatchNotFound, {
          fallback: (error) => (
            <div data-testid="legacy-children-nf">
              Legacy children NF: {String(error.data)}
            </div>
          ),
          children: h(ThrowingChild),
        })}
      </div>
    ),
  })

  const router = createRouter({
    routeTree: rootRoute,
    history,
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByTestId('direct-slot-nf')).toHaveTextContent(
    'Direct slot NF: direct-slot',
  )
  expect(await screen.findByTestId('legacy-children-nf')).toHaveTextContent(
    'Legacy children NF: legacy-children',
  )
})
