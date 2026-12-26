import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { ErrorBoundary, createEffect, createSignal } from 'solid-js'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createLazyRoute,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../src'
import type { JSX } from 'solid-js'

function ThrowingComponent() {
  throw new Error('Test error')
}

// Custom error boundary to catch errors that bubble up
function TestErrorBoundary(props: { children: JSX.Element }) {
  return (
    <ErrorBoundary
      fallback={(err) => (
        <div>External Error Boundary Caught: {err.message}</div>
      )}
    >
      {props.children}
    </ErrorBoundary>
  )
}

function createTestRouter(disableGlobalCatchBoundary: boolean) {
  const rootRoute = createRootRoute({})
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: ThrowingComponent,
  })

  const routeTree = rootRoute.addChildren([indexRoute])
  return createRouter({
    routeTree,
    disableGlobalCatchBoundary,
  })
}

afterEach(() => {
  vi.resetAllMocks()
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe('disableGlobalCatchBoundary option', () => {
  test('catches errors in global boundary when disableGlobalCatchBoundary is false', async () => {
    const router = createTestRouter(false)

    render(() => <RouterProvider router={router} />)

    // The global CatchBoundary shows "Something went wrong!" by default
    const errorElement = await screen.findByText('Something went wrong!')
    expect(errorElement).toBeInTheDocument()
  })

  test('errors bubble up to external error boundary when disableGlobalCatchBoundary is true', async () => {
    const router = createTestRouter(true)

    // Wrap RouterProvider in an external error boundary
    render(() => (
      <TestErrorBoundary>
        <RouterProvider router={router} />
      </TestErrorBoundary>
    ))

    // Error should bubble up and be caught by the external error boundary
    const externalErrorElement = await screen.findByText(
      'External Error Boundary Caught: Test error',
    )
    expect(externalErrorElement).toBeInTheDocument()
  })

  test('a component-thrown notFound bubbles up as well, although there is a default view', async () => {
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        throw notFound()
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      disableGlobalCatchBoundary: true,
      defaultNotFoundComponent: () => <p>Default view</p>,
    })

    render(() => (
      <TestErrorBoundary>
        <RouterProvider router={router} />
      </TestErrorBoundary>
    ))

    expect(
      await screen.findByText(/^External Error Boundary Caught/),
    ).toBeInTheDocument()
  })

  test('an uncaught error of an effect leaves the page alive', async () => {
    const [count, setCount] = createSignal(0)
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <p>{`Count: ${count()}`}</p>
          <Outlet />
        </>
      ),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        createEffect(() => {
          if (count() === 1) {
            throw new Error('Effect failed')
          }
        })
        return <h1>Index</h1>
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      disableGlobalCatchBoundary: true,
      // With this option, the default view must not add a boundary around the page.
      defaultNotFoundComponent: () => <p>Default view</p>,
    })
    render(() => <RouterProvider router={router} />)
    await screen.findByText('Index')

    expect(() => setCount(1)).toThrow('Effect failed')
    expect(screen.getByText('Count: 1')).toBeInTheDocument()
    setCount(2)
    expect(screen.getByText('Count: 2')).toBeInTheDocument()
    expect(screen.getByText('Index')).toBeInTheDocument()
  })

  test('a page keeps its state when its data changes', async () => {
    let version = 1
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      loader: () => version,
      component: () => {
        const data = indexRoute.useLoaderData()
        const [count, setCount] = createSignal(0)
        return (
          <button onClick={() => setCount(count() + 1)}>
            {`Version ${data()}, clicked ${count()}`}
          </button>
        )
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      disableGlobalCatchBoundary: true,
    })
    render(() => <RouterProvider router={router} />)
    fireEvent.click(await screen.findByText('Version 1, clicked 0'))

    version = 2
    await router.invalidate()

    expect(screen.getByRole('button')).toHaveTextContent('Version 2, clicked 1')
  })

  test.each([
    ['errorComponent', () => new Error('Render failed')],
    ['notFoundComponent', () => notFound()],
  ])(
    'uses the %s that the lazy file of a pending route brings',
    async (option, getError) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const file = createControlledPromise<void>()
      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        pendingMs: 0,
        pendingMinMs: 0,
        pendingComponent: () => <p>Loading</p>,
      }).lazy(async () => {
        await file
        return createLazyRoute('/')({
          component: () => {
            throw getError()
          },
          [option]: () => <p>View of the lazy file</p>,
        })
      })
      const router = createRouter({
        routeTree: rootRoute.addChildren([indexRoute]),
        disableGlobalCatchBoundary: true,
      })
      render(() => <RouterProvider router={router} />)
      await screen.findByText('Loading')

      file.resolve()

      expect(
        await screen.findByText('View of the lazy file'),
      ).toBeInTheDocument()
      warn.mockRestore()
    },
  )

  test.each([
    [false, 'Load failed', true],
    [true, 'External Error Boundary Caught: Load failed', false],
  ])(
    'a load error without an errorComponent (disabled: %s) shows "%s"',
    async (disableGlobalCatchBoundary, message, keepsLayout) => {
      const rootRoute = createRootRoute({
        component: () => (
          <>
            <h1>App</h1>
            <Outlet />
          </>
        ),
      })
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        loader: () => {
          throw new Error('Load failed')
        },
      })
      const router = createRouter({
        routeTree: rootRoute.addChildren([indexRoute]),
        disableGlobalCatchBoundary,
      })

      render(() => (
        <TestErrorBoundary>
          <RouterProvider router={router} />
        </TestErrorBoundary>
      ))

      // The built-in view replaces the failed route, not its layout.
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.queryByText('App') !== null).toBe(keepsLayout)
    },
  )
})
