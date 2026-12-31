import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createControlledPromise } from '@tanstack/router-core'

import {
  CatchBoundary,
  ErrorComponent,
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  createLazyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  useMatch,
  useMatches,
} from '../src'
import type { ErrorComponentProps } from '../src'

function MyErrorComponent(props: ErrorComponentProps) {
  return <div>Error: {getErrorMessage(props.error)}</div>
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

async function asyncToThrowFn() {
  await new Promise((resolve) => setTimeout(resolve, 100))
  throw new Error('error thrown')
}

function throwFn() {
  throw new Error('error thrown')
}

afterEach(() => {
  vi.resetAllMocks()
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe.each([true, false])(
  'with lazy errorComponent=%s',
  (isUsingLazyError) => {
    describe.each([{ preload: false }, { preload: 'intent' }] as const)(
      'errorComponent is rendered when the preload=$preload',
      (options) => {
        describe.each([true, false])('with async=%s', (isAsync) => {
          const throwableFn = isAsync ? asyncToThrowFn : throwFn

          const callers = [
            { caller: 'beforeLoad', testFn: throwableFn },
            { caller: 'loader', testFn: throwableFn },
          ]

          test.each(callers)(
            'an Error is thrown on navigate in the route $caller function',
            async ({ caller, testFn }) => {
              const rootRoute = createRootRoute()
              const indexRoute = createRoute({
                getParentRoute: () => rootRoute,
                path: '/',
                component: function Home() {
                  return (
                    <div>
                      <Link to="/about">link to about</Link>
                    </div>
                  )
                },
              })
              const aboutRoute = createRoute({
                getParentRoute: () => rootRoute,
                path: '/about',
                beforeLoad: caller === 'beforeLoad' ? testFn : undefined,
                loader: caller === 'loader' ? testFn : undefined,
                component: function Home() {
                  return <div>About route content</div>
                },
                errorComponent: isUsingLazyError ? undefined : MyErrorComponent,
              })

              if (isUsingLazyError) {
                aboutRoute.lazy(() =>
                  Promise.resolve(
                    createLazyRoute('/about')({
                      errorComponent: MyErrorComponent,
                    }),
                  ),
                )
              }

              const routeTree = rootRoute.addChildren([indexRoute, aboutRoute])

              const router = createRouter({
                routeTree,
                defaultPreload: options.preload,
              })

              render(() => <RouterProvider router={router} />)

              const linkToAbout = await screen.findByRole('link', {
                name: 'link to about',
              })

              expect(linkToAbout).toBeInTheDocument()
              fireEvent.mouseEnter(linkToAbout)
              fireEvent.focus(linkToAbout)
              fireEvent.click(linkToAbout)

              const errorComponent = await screen.findByText(
                `Error: error thrown`,
                undefined,
                { timeout: 1500 },
              )
              await vi.waitFor(() => expect(router.state.status).toBe('idle'))
              expect(
                screen.queryByText('About route content'),
              ).not.toBeInTheDocument()
              expect(errorComponent).toBeInTheDocument()
            },
          )

          test.each(callers)(
            'an Error is thrown on first load in the route $caller function',
            async ({ caller, testFn }) => {
              const rootRoute = createRootRoute()
              const indexRoute = createRoute({
                getParentRoute: () => rootRoute,
                path: '/',
                beforeLoad: caller === 'beforeLoad' ? testFn : undefined,
                loader: caller === 'loader' ? testFn : undefined,
                component: function Home() {
                  return <div>Index route content</div>
                },
                errorComponent: isUsingLazyError ? undefined : MyErrorComponent,
              })

              if (isUsingLazyError) {
                indexRoute.lazy(() =>
                  Promise.resolve(
                    createLazyRoute('/')({
                      errorComponent: MyErrorComponent,
                    }),
                  ),
                )
              }

              const routeTree = rootRoute.addChildren([indexRoute])

              const router = createRouter({
                routeTree,
                defaultPreload: options.preload,
              })

              render(() => <RouterProvider router={router} />)

              const errorComponent = await screen.findByText(
                `Error: error thrown`,
                undefined,
                { timeout: 750 },
              )
              await vi.waitFor(() => expect(router.state.status).toBe('idle'))
              expect(
                screen.queryByText('Index route content'),
              ).not.toBeInTheDocument()
              expect(errorComponent).toBeInTheDocument()
            },
          )
        })
      },
    )
  },
)

test('the built-in fallback displays the latest error on revalidation', async () => {
  let attempt = 0
  const root = createRootRoute({
    loader: () => {
      throw new Error(`attempt ${++attempt}`)
    },
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory(),
  })
  render(() => <RouterProvider router={router} />)
  await screen.findByText('attempt 1')
  await router.invalidate()
  expect(screen.getByText('attempt 2')).toBeVisible()
})

test.each(['beforeLoad', 'loader'] as const)(
  'a layout stays mounted while a failing %s is retried',
  async (hook) => {
    let attempt = 0
    const root = createRootRoute()
    const layout = createRoute({
      getParentRoute: () => root,
      path: '/posts',
      component: () => (
        <div data-testid="layout">
          <Outlet />
        </div>
      ),
      errorComponent: (props) => <p>{getErrorMessage(props.error)}</p>,
    })
    const post = createRoute({
      getParentRoute: () => layout,
      path: '$id',
      [hook]: () => {
        if (++attempt < 3) {
          throw new Error(`attempt ${attempt}`)
        }
      },
      component: () => <p data-testid="post">Post</p>,
    })
    const router = createRouter({
      routeTree: root.addChildren([layout.addChildren([post])]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
    })
    render(() => <RouterProvider router={router} />)
    expect(await screen.findByText('attempt 1')).toBeVisible()
    const page = screen.getByTestId('layout')

    await router.invalidate()
    expect(await screen.findByText('attempt 2')).toBeVisible()

    await router.invalidate()
    expect(await screen.findByTestId('post')).toBeVisible()
    expect(screen.queryByText('attempt 2')).not.toBeInTheDocument()
    expect(screen.getByTestId('layout')).toBe(page)
  },
)

test.each(['route', 'layout'] as const)(
  'an errorComponent that reads its props once shows every new failure (errorComponent on the %s)',
  async (handler) => {
    let attempt = 0
    // Solid components run once: destructured props keep their first value.
    const ErrorView = ({ error }: ErrorComponentProps) => (
      <p>{getErrorMessage(error)}</p>
    )
    const root = createRootRoute()
    const layout = createRoute({
      getParentRoute: () => root,
      path: '/posts',
      component: () => (
        <div data-testid="layout">
          <Outlet />
        </div>
      ),
      errorComponent: handler === 'layout' ? ErrorView : undefined,
    })
    const post = createRoute({
      getParentRoute: () => layout,
      path: '$id',
      loader: () => {
        throw new Error(`attempt ${++attempt}`)
      },
      errorComponent: handler === 'route' ? ErrorView : undefined,
    })
    const router = createRouter({
      routeTree: root.addChildren([layout.addChildren([post])]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
    })
    render(() => <RouterProvider router={router} />)
    expect(await screen.findByText('attempt 1')).toBeVisible()
    const page = screen.getByTestId('layout')

    // The same match fails again.
    await router.invalidate()
    expect(await screen.findByText('attempt 2')).toBeVisible()

    // Another match of the same route fails.
    await router.navigate({ to: '/posts/$id', params: { id: '2' } })
    expect(await screen.findByText('attempt 3')).toBeVisible()
    expect(screen.getByTestId('layout')).toBe(page)
  },
)

test('global catch boundary resets when a background child generation recovers', async () => {
  const refresh = createControlledPromise<number>()
  let loaderCalls = 0
  const rootRoute = createRootRoute({ component: Outlet })
  const childRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: {
      staleReloadMode: 'background',
      handler: () => (++loaderCalls === 1 ? 1 : refresh),
    },
    component: () => {
      const revision = childRoute.useLoaderData()
      if (revision() === 1) {
        throw new Error('stale child render failed')
      }
      return <div>Recovered child revision {revision()}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([childRoute]),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  render(() => <RouterProvider router={router} />)
  expect(
    await screen.findByText('stale child render failed'),
  ).toBeInTheDocument()

  const invalidation = router.invalidate()
  await vi.waitFor(() => expect(loaderCalls).toBe(2))
  expect(screen.getByText('stale child render failed')).toBeInTheDocument()
  expect(screen.queryByText(/Recovered child revision/)).not.toBeInTheDocument()
  refresh.resolve(2)
  await invalidation

  expect(
    await screen.findByText('Recovered child revision 2'),
  ).toBeInTheDocument()
  expect(
    screen.queryByText('stale child render failed'),
  ).not.toBeInTheDocument()
})

test('ancestor route errorComponent resets when a background child generation recovers', async () => {
  const refresh = createControlledPromise<number>()
  let loaderCalls = 0
  const rootRoute = createRootRoute({
    component: Outlet,
    errorComponent: ({ error }) => (
      <div>Ancestor error: {getErrorMessage(error)}</div>
    ),
  })
  const childRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: {
      staleReloadMode: 'background',
      handler: () => (++loaderCalls === 1 ? 1 : refresh),
    },
    component: () => {
      const revision = childRoute.useLoaderData()
      if (revision() === 1) {
        throw new Error('stale child render failed')
      }
      return <div>Recovered child revision {revision()}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([childRoute]),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  render(() => <RouterProvider router={router} />)
  expect(
    await screen.findByText('Ancestor error: stale child render failed'),
  ).toBeInTheDocument()

  const invalidation = router.invalidate({
    filter: (match) => match.routeId === childRoute.id,
  })
  onTestFinished(async () => {
    refresh.resolve(2)
    await Promise.allSettled([invalidation])
  })

  await vi.waitFor(() => expect(loaderCalls).toBe(2))
  expect(
    screen.getByText('Ancestor error: stale child render failed'),
  ).toBeInTheDocument()
  refresh.resolve(2)
  await invalidation

  expect(
    await screen.findByText('Recovered child revision 2'),
  ).toBeInTheDocument()
})

test.each([
  ['false', false],
  ['zero', 0],
  ['negative zero', -0],
  ['bigint zero', 0n],
  ['empty string', ''],
  ['null', null],
  ['undefined', undefined],
  ['NaN', NaN],
] as const)('CatchBoundary renders falsy thrown value %s', (_, thrown) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  let caught: unknown

  function ThrowFalsy(): never {
    throw thrown
  }

  render(() => (
    <CatchBoundary
      getResetKey={() => 0}
      errorComponent={({ error }) => (
        <div>
          {error instanceof Error && Object.is(error.cause, thrown)
            ? 'Caught value'
            : 'Wrong value'}
        </div>
      )}
      onCatch={(error) => {
        caught = error
      }}
    >
      <ThrowFalsy />
    </CatchBoundary>
  ))

  expect(screen.getByText('Caught value')).toBeInTheDocument()
  expect(screen.queryByText('Wrong value')).not.toBeInTheDocument()
  expect(caught).toBeInstanceOf(Error)
  expect(Object.is((caught as Error).cause, thrown)).toBe(true)
})

test.each([
  [new Error('Error message'), 'Error message'],
  [new Error('Wrapped error', { cause: false }), 'Wrapped error'],
  [new Error(''), ''],
])('default error details render %s', (error, expected) => {
  const { container } = render(() => <ErrorComponent error={error} />)

  expect(screen.getByText('Something went wrong!')).toBeInTheDocument()
  expect(container.querySelector('pre')?.textContent).toBe(expected)
})

test('staying beforeLoad does not prematurely reset CatchBoundary while useMatch and useMatches observe isFetching', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rootGate = createControlledPromise<void>()
  const layoutGate = createControlledPromise<void>()
  let gateBeforeLoad = false
  const onCatch = vi.fn()

  const rootRoute = createRootRoute({
    beforeLoad: () => (gateBeforeLoad ? rootGate : undefined),
    component: function Root() {
      const rootFetching = useMatch({
        strict: false,
        select: (match) => match.isFetching,
      })
      const layoutFetching = useMatch({
        from: layoutRoute.id,
        select: (match) => match.isFetching,
      })
      const matchesFetching = useMatches({
        select: (matches) =>
          matches.find((match) => match.routeId === layoutRoute.id)?.isFetching,
      })
      return (
        <>
          <div data-testid="root-fetching">{String(rootFetching())}</div>
          <div data-testid="layout-fetching">{String(layoutFetching())}</div>
          <div data-testid="matches-fetching">{String(matchesFetching())}</div>
          <Outlet />
        </>
      )
    },
  })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad: () => (gateBeforeLoad ? layoutGate : undefined),
    errorComponent: () => <div>Layout failed</div>,
    onCatch,
    component: Outlet,
  })
  const aRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/a',
    component: () => {
      throw new Error('page a failed')
    },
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

  render(() => <RouterProvider router={router} />)
  expect(await screen.findByText('Layout failed')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)

  gateBeforeLoad = true
  const navigation = router.navigate({ to: '/b' })
  await vi.waitFor(() => {
    expect(screen.getByTestId('root-fetching')).toHaveTextContent('beforeLoad')
  })
  expect(screen.getByText('Layout failed')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)

  rootGate.resolve()
  await vi.waitFor(() => {
    expect(screen.getByTestId('layout-fetching')).toHaveTextContent(
      'beforeLoad',
    )
    expect(screen.getByTestId('matches-fetching')).toHaveTextContent(
      'beforeLoad',
    )
  })
  expect(screen.getByText('Layout failed')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)

  layoutGate.resolve()
  await navigation
  expect(await screen.findByText('Page B')).toBeInTheDocument()
  expect(screen.getByTestId('root-fetching')).toHaveTextContent('false')
  expect(screen.getByTestId('layout-fetching')).toHaveTextContent('false')
  expect(screen.getByTestId('matches-fetching')).toHaveTextContent('false')
})

const down = new Error('down')
test.each([
  ['an Error', down, down],
  ['a string', 'down', new Error('down', { cause: 'down' })],
])(
  'onCatch gets %s of a loader once, as an Error',
  async (_, thrown, error) => {
    const defaultOnCatch = vi.fn()
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      loader: () => {
        throw thrown
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      defaultErrorComponent: () => <div>Error view</div>,
      defaultOnCatch,
    })

    render(() => <RouterProvider router={router} />)

    expect(await screen.findByText('Error view')).toBeInTheDocument()
    await vi.waitFor(() => expect(defaultOnCatch).toHaveBeenCalledTimes(1))
    expect(defaultOnCatch.mock.calls[0]![0]).toEqual(error)
  },
)

test('onCatch finds the failed page in the state of a router that still waits for code', async () => {
  const seen = vi.fn()
  const guard = createControlledPromise<void>()
  const pendingCode = createControlledPromise<void>()
  const loadPending = vi.fn(async () => {
    await pendingCode
    return { default: () => <div>Pending</div> }
  })
  const rootRoute = createRootRoute({
    beforeLoad: () => guard,
    pendingMs: 0,
    pendingComponent: lazyRouteComponent(loadPending),
  })
  const onError = vi.fn()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => {
      throw new Error('down')
    },
    onError,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultErrorComponent: () => <div>Error view</div>,
    defaultOnCatch: () => seen(router.state.matches.at(-1)?.status),
  })

  render(() => <RouterProvider router={router} />)
  await vi.waitFor(() => expect(loadPending).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve, 20))
  guard.resolve()
  await vi.waitFor(() => expect(onError).toHaveBeenCalled())
  await new Promise((resolve) => setTimeout(resolve, 20))
  pendingCode.resolve()

  expect(await screen.findByText('Error view')).toBeInTheDocument()
  await vi.waitFor(() => expect(seen).toHaveBeenCalledExactlyOnceWith('error'))
})

test('onCatch gets a load error whose view navigates at once', async () => {
  const defaultOnCatch = vi.fn()
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => {
      throw new Error('signed out')
    },
    errorComponent: () => <Navigate to="/login" />,
  })
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    component: () => <div>Login</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, loginRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultOnCatch,
  })

  render(() => <RouterProvider router={router} />)

  expect(await screen.findByText('Login')).toBeInTheDocument()
  expect(defaultOnCatch).toHaveBeenCalledTimes(1)
})
