import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import { Suspense, defineComponent, onMounted, ref } from 'vue'
import { createControlledPromise } from '@tanstack/router-core'

import {
  CatchBoundary,
  ErrorComponent,
  Link,
  Outlet,
  RouterProvider,
  createLazyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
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

              render(<RouterProvider router={router} />)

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

              render(<RouterProvider router={router} />)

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

test('a render error after a failed setup stays in the same boundary', async () => {
  const caught = vi.fn()
  const Broken = defineComponent({
    setup() {
      throw new Error('setup failed')
    },
    render() {
      throw new Error('missing setup data')
    },
  })
  const root = createRootRoute({
    errorComponent: () => <div>Unexpected outer error</div>,
  })
  const child = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: Broken,
    errorComponent: MyErrorComponent,
    onCatch: caught,
  })
  const router = createRouter({ routeTree: root.addChildren([child]) })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Error: setup failed')).toBeVisible()
  expect(caught).toHaveBeenCalledOnce()
})

test.each([
  ['error', () => new Error('second failed')],
  ['notFound()', () => notFound()],
])(
  'a late %s of a removed sibling stays out of the outer boundaries',
  async (_, lateFailure) => {
    const first = createControlledPromise<void>()
    const second = createControlledPromise<void>()
    const Pending = defineComponent({
      props: { gate: { type: Object, required: true } },
      async setup(props) {
        await props.gate
        return () => <div>ready</div>
      },
    })
    const root = createRootRoute({
      errorComponent: () => <div>Unexpected outer error</div>,
      notFoundComponent: () => <div>Unexpected outer not found</div>,
    })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/',
      component: () => (
        <Suspense>
          <div>
            <Pending gate={first} />
            <Pending gate={second} />
          </div>
        </Suspense>
      ),
      errorComponent: MyErrorComponent,
    })
    const router = createRouter({ routeTree: root.addChildren([child]) })
    render(<RouterProvider router={router} />)
    await router.load()

    first.reject(new Error('first failed'))
    expect(await screen.findByText('Error: first failed')).toBeVisible()
    second.reject(lateFailure())
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(screen.queryByText(/Unexpected outer/)).not.toBeInTheDocument()
    expect(screen.getByText('Error: first failed')).toBeVisible()
  },
)

test.each([
  ['notFound()', () => notFound(), 0],
  ['error', () => new Error('too late'), 1],
] as const)(
  'a late %s of a page that the user has left does not replace the next page',
  async (_, lateFailure, reports) => {
    const request = createControlledPromise<void>()
    const errorHandler = vi.fn()
    const root = createRootRoute({
      errorComponent: () => <div>Unexpected error</div>,
      notFoundComponent: () => <div>Unexpected not found</div>,
    })
    const slowRoute = createRoute({
      getParentRoute: () => root,
      path: '/',
      component: defineComponent({
        setup() {
          onMounted(async () => {
            await request
            throw lateFailure()
          })
          return () => <div>Slow page</div>
        },
      }),
    })
    const nextRoute = createRoute({
      getParentRoute: () => root,
      path: '/next',
      component: () => <div>Next page</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([slowRoute, nextRoute]),
    })
    render(<RouterProvider router={router} />, {
      global: { config: { errorHandler } },
    })
    expect(await screen.findByText('Slow page')).toBeVisible()
    await router.navigate({ to: '/next' })
    expect(await screen.findByText('Next page')).toBeVisible()

    request.resolve()
    await new Promise((resolve) => setTimeout(resolve))

    expect(screen.queryByText(/Unexpected/)).not.toBeInTheDocument()
    expect(screen.getByText('Next page')).toBeVisible()
    expect(errorHandler).toHaveBeenCalledTimes(reports)
  },
)

test('a load failure bypasses the application catch until the selected fallback throws', async () => {
  const caught = vi.fn()
  const root = createRootRoute({
    component: () => (
      <CatchBoundary
        getResetKey={() => 0}
        errorComponent={MyErrorComponent}
        onCatch={caught}
        children={<Outlet />}
      />
    ),
    errorComponent: () => {
      throw new Error('fallback failed')
    },
  })
  const child = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: throwFn,
  })
  const router = createRouter({ routeTree: root.addChildren([child]) })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Error: fallback failed')).toBeVisible()
  expect(caught).toHaveBeenCalledOnce()
})

test.each(['beforeLoad', 'loader'] as const)(
  'a layout and the error it displays stay mounted while a failing %s is retried',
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
      errorComponent: (props: ErrorComponentProps) => (
        <p>{getErrorMessage(props.error)}</p>
      ),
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
    render(<RouterProvider router={router} />)
    const failure = await screen.findByText('attempt 1')
    const page = screen.getByTestId('layout')

    await router.invalidate()
    expect(await screen.findByText('attempt 2')).toBe(failure)

    await router.invalidate()
    expect(await screen.findByTestId('post')).toBeVisible()
    expect(screen.queryByText('attempt 2')).not.toBeInTheDocument()
    expect(screen.getByTestId('layout')).toBe(page)
  },
)

test('global catch boundary resets when a background child generation recovers', async () => {
  const refresh = createControlledPromise<number>()
  let loaderCalls = 0
  const rootRoute = createRootRoute({ component: Outlet })
  const ChildComponent = defineComponent({
    setup() {
      const revision = childRoute.useLoaderData()
      return () => {
        if (revision.value === 1) {
          throw new Error('stale child render failed')
        }

        return <div>Recovered child revision {revision.value}</div>
      }
    },
  })

  const childRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: {
      staleReloadMode: 'background',
      handler: () => (++loaderCalls === 1 ? 1 : refresh),
    },
    component: ChildComponent,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([childRoute]),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  render(<RouterProvider router={router} />)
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
  const ChildComponent = defineComponent({
    setup() {
      const revision = childRoute.useLoaderData()
      return () => {
        if (revision.value === 1) {
          throw new Error('stale child render failed')
        }

        return <div>Recovered child revision {revision.value}</div>
      }
    },
  })

  const childRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: {
      staleReloadMode: 'background',
      handler: () => (++loaderCalls === 1 ? 1 : refresh),
    },
    component: ChildComponent,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([childRoute]),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  let invalidation: Promise<void> | undefined
  try {
    render(<RouterProvider router={router} />)
    expect(
      await screen.findByText('Ancestor error: stale child render failed'),
    ).toBeInTheDocument()

    invalidation = router.invalidate({
      filter: (match) => match.routeId === childRoute.id,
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
  } finally {
    refresh.resolve(2)
    if (invalidation) {
      await Promise.allSettled([invalidation])
    }
  }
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
] as const)(
  'CatchBoundary renders falsy thrown value %s',
  async (_, thrown) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let caught: unknown

    function ThrowFalsy(): never {
      throw thrown
    }

    const rootRoute = createRootRoute({
      component: ThrowFalsy,
      errorComponent: ({ error }) => (
        <div>{Object.is(error, thrown) ? 'Caught value' : 'Wrong value'}</div>
      ),
      onCatch: (error) => {
        caught = error
      },
    })
    const router = createRouter({ routeTree: rootRoute })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Caught value')).toBeInTheDocument()
    expect(screen.queryByText('Wrong value')).not.toBeInTheDocument()
    expect(Object.is(caught, thrown)).toBe(true)
  },
)

test.each([
  [new Error('Error message'), 'Error message'],
  [{ message: 'Serialized message' }, 'Serialized message'],
  [{ message: 0 }, '0'],
  ['Thrown string', ''],
  [false, ''],
  [0, ''],
  [0n, ''],
  ['', ''],
  [null, ''],
  [undefined, ''],
  [NaN, ''],
  [Symbol('error'), ''],
  [Object.create(null), ''],
])('default error details render %s', (error, expected) => {
  const { container } = render(<ErrorComponent error={error} />)

  expect(screen.getByText('Something went wrong!')).toBeInTheDocument()
  expect(container.querySelector('pre')?.textContent).toBe(expected)
})

test.each([false, 0, -0, 0n, '', null, undefined, NaN, { message: 'object' }])(
  'CatchBoundary retains the original value and resets after throwing %s',
  async (thrown) => {
    const shouldThrow = ref(true)
    const resetKey = ref(0)
    const onCatch = vi.fn()
    const Child = defineComponent(() => () => {
      if (shouldThrow.value) {
        throw thrown
      }
      return <div>Recovered child</div>
    })
    const App = defineComponent(() => () => (
      <CatchBoundary
        getResetKey={() => resetKey.value}
        onCatch={onCatch}
        errorComponent={({ error, reset }: ErrorComponentProps) => (
          <button onClick={reset}>
            {Object.is(error, thrown) ? 'Reset' : 'Wrong value'}
          </button>
        )}
        children={<Child />}
      />
    ))

    render(<App />)
    await screen.findByText('Reset')
    shouldThrow.value = false
    await fireEvent.click(screen.getByText('Reset'))
    expect(await screen.findByText('Recovered child')).toBeInTheDocument()

    shouldThrow.value = true
    await screen.findByText('Reset')
    shouldThrow.value = false
    resetKey.value++
    expect(await screen.findByText('Recovered child')).toBeInTheDocument()
    expect(onCatch).toHaveBeenCalledTimes(2)
    expect(onCatch).toHaveBeenLastCalledWith(thrown)
  },
)

test('staying beforeLoad does not prematurely reset CatchBoundary while useMatch and useMatches observe isFetching', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const rootGate = createControlledPromise<void>()
  const layoutGate = createControlledPromise<void>()
  let gateBeforeLoad = false
  const onCatch = vi.fn()

  const rootRoute = createRootRoute({
    beforeLoad: () => (gateBeforeLoad ? rootGate : undefined),
    component: defineComponent({
      setup() {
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
            matches.find((match) => match.routeId === layoutRoute.id)
              ?.isFetching,
        })
        return () => (
          <>
            <div data-testid="root-fetching">{String(rootFetching.value)}</div>
            <div data-testid="layout-fetching">
              {String(layoutFetching.value)}
            </div>
            <div data-testid="matches-fetching">
              {String(matchesFetching.value)}
            </div>
            <Outlet />
          </>
        )
      },
    }),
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

  render(<RouterProvider router={router} />)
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

test('onCatch runs once for an error of a route that also has a notFoundComponent', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const onCatch = vi.fn()
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => {
      throw new Error('page failed')
    },
    errorComponent: () => <div>Error view</div>,
    notFoundComponent: () => <div>Not-found view</div>,
    onCatch,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Error view')).toBeInTheDocument()
  expect(onCatch).toHaveBeenCalledTimes(1)
})

test('onCatch gets a load error once', async () => {
  const defaultOnCatch = vi.fn()
  const error = new Error('down')
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => {
      throw error
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultErrorComponent: () => <div>Error view</div>,
    defaultOnCatch,
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Error view')).toBeInTheDocument()
  await vi.waitFor(() => expect(defaultOnCatch).toHaveBeenCalledTimes(1))
  expect(defaultOnCatch.mock.calls[0]![0]).toBe(error)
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
    errorComponent: defineComponent({
      setup() {
        onMounted(() => {
          void router.navigate({ to: '/login' })
        })
        return () => null
      },
    }),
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

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Login')).toBeInTheDocument()
  expect(defaultOnCatch).toHaveBeenCalledTimes(1)
})
