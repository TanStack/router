import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@solidjs/testing-library'
import { ErrorBoundary, createEffect, createSignal } from 'solid-js'
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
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
    })
    render(() => <RouterProvider router={router} />)
    await screen.findByText('Index')

    expect(() => setCount(1)).toThrow('Effect failed')
    expect(screen.getByText('Count: 1')).toBeInTheDocument()
    setCount(2)
    expect(screen.getByText('Count: 2')).toBeInTheDocument()
    expect(screen.getByText('Index')).toBeInTheDocument()
  })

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
