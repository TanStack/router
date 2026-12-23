import * as Vue from 'vue'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../src'

function ThrowingComponent(): Vue.VNode {
  throw new Error('Test error')
}

// Custom error boundary component for Vue
const TestErrorBoundary = Vue.defineComponent({
  setup(_, { slots }) {
    const error = Vue.ref<Error | null>(null)

    Vue.onErrorCaptured((err) => {
      error.value = err
      return false // Stop propagation
    })

    return () => {
      if (error.value) {
        return <div>External Error Boundary Caught: {error.value.message}</div>
      }
      return slots.default?.()
    }
  },
})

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

    render(<RouterProvider router={router} />)

    // The global CatchBoundary shows "Error" as heading and the error message in the body
    const errorElement = await screen.findByText('Test error')
    expect(errorElement).toBeInTheDocument()
  })

  test('errors bubble up to external error boundary when disableGlobalCatchBoundary is true', async () => {
    const router = createTestRouter(true)

    // Wrap RouterProvider in an external error boundary
    render(
      <TestErrorBoundary>
        <RouterProvider router={router} />
      </TestErrorBoundary>,
    )

    // Error should bubble up and be caught by the external error boundary
    const externalErrorElement = await screen.findByText(
      'External Error Boundary Caught: Test error',
    )
    expect(externalErrorElement).toBeInTheDocument()
  })

  // Vue hands errors of event handlers to `onErrorCaptured`, too.
  test('a notFound() from an event handler leaves the page alone, although there is a default view', async () => {
    const errorHandler = vi.fn()
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => (
        <button
          onClick={async () => {
            throw notFound()
          }}
        >
          Search
        </button>
      ),
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      disableGlobalCatchBoundary: true,
      defaultNotFoundComponent: () => <p>Default view</p>,
    })
    render(<RouterProvider router={router} />, {
      global: { config: { errorHandler } },
    })

    await fireEvent.click(await screen.findByText('Search'))

    await vi.waitFor(() => expect(errorHandler).toHaveBeenCalledOnce())
    expect(screen.getByText('Search')).toBeInTheDocument()
  })

  test('the global boundary recovers when the same match is reloaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let shouldThrow = true

    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        if (shouldThrow) {
          throw new Error('Temporary error')
        }
        return <div>Recovered</div>
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Temporary error')).toBeInTheDocument()

    shouldThrow = false
    await router.invalidate()

    expect(await screen.findByText('Recovered')).toBeInTheDocument()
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

      render(
        <TestErrorBoundary>
          <RouterProvider router={router} />
        </TestErrorBoundary>,
      )

      // The built-in view replaces the failed route, not its layout.
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.queryByText('App') !== null).toBe(keepsLayout)
    },
  )
})
