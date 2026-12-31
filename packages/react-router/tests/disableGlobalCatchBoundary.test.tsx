import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Component, createContext, useContext } from 'react'
import { renderToString } from 'react-dom/server'
import {
  Outlet,
  RouterProvider,
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../src'
import type { ReactNode } from 'react'

import type { RouterHistory } from '../src'

function ThrowingComponent() {
  throw new Error('Test error')
}

// Custom error boundary to catch errors that bubble up
class TestErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; error?: Error }
> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div>External Error Boundary Caught: {this.state.error?.message}</div>
      )
    }

    return this.props.children
  }
}

let history: RouterHistory
let originalOnError: typeof window.onerror

beforeEach(() => {
  history = createBrowserHistory()
  originalOnError = window.onerror
  expect(window.location.pathname).toBe('/')
})

afterEach(() => {
  history.destroy()
  window.onerror = originalOnError
  vi.resetAllMocks()
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

function createTestRouter(disableGlobalCatchBoundary: boolean) {
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: ThrowingComponent,
  })

  const routeTree = rootRoute.addChildren([indexRoute])
  return createRouter({
    routeTree,
    history,
    disableGlobalCatchBoundary,
  })
}

describe('disableGlobalCatchBoundary option', () => {
  test.each([false, true])(
    'SSR renders the route error with InnerWrap context (disabled: %s)',
    async (disableGlobalCatchBoundary) => {
      const Message = createContext('Missing provider')
      const router = createRouter({
        routeTree: createRootRoute({
          loader: () => {
            throw new Error('Load failed')
          },
          errorComponent: function RouteError() {
            return <p>{useContext(Message)}</p>
          },
        }),
        history,
        isServer: true,
        disableGlobalCatchBoundary,
        InnerWrap: ({ children }) => (
          <Message.Provider value="Route error">{children}</Message.Provider>
        ),
      })

      expect(renderToString(<RouterProvider router={router} />)).toBe('')
      await router.load()
      expect(renderToString(<RouterProvider router={router} />)).toBe(
        '<p>Route error</p>',
      )
    },
  )

  test('catches errors in global boundary when disableGlobalCatchBoundary is false', async () => {
    const router = createTestRouter(false)

    render(<RouterProvider router={router} />)

    // The global CatchBoundary shows "Something went wrong!" by default
    const errorElement = await screen.findByText('Something went wrong!')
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
      history,
      disableGlobalCatchBoundary: true,
      defaultNotFoundComponent: () => <p>Default view</p>,
    })

    render(
      <TestErrorBoundary>
        <RouterProvider router={router} />
      </TestErrorBoundary>,
    )

    expect(
      await screen.findByText(/^External Error Boundary Caught/),
    ).toBeInTheDocument()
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
        history,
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
