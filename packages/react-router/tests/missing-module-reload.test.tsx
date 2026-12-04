import * as React from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  CatchBoundary,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyFn,
  lazyRouteComponent,
} from '../src'
import type { ErrorComponentProps } from '../src'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

test.each(['component', 'loader', 'lazy route'] as const)(
  'a missing split-off %s reloads the document once',
  async (splitOff) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const missingModule = new TypeError(
      'Failed to fetch dynamically imported module: /assets/page.js',
    )
    const importMissing = (): Promise<any> => Promise.reject(missingModule)

    function renderPage() {
      const rootRoute = createRootRoute()
      const pageRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        component:
          splitOff === 'component'
            ? lazyRouteComponent(importMissing)
            : undefined,
        loader:
          splitOff === 'loader' ? lazyFn(importMissing, 'loader') : undefined,
        errorComponent: ({ error }: ErrorComponentProps) => (
          <div data-testid="route-error">{(error as Error).message}</div>
        ),
      })
      if (splitOff === 'lazy route') {
        pageRoute.lazy(importMissing)
      }
      const router = createRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory({ initialEntries: ['/page'] }),
      })
      render(<RouterProvider router={router} />)
    }

    renderPage()
    await waitFor(() => expect(reload).toHaveBeenCalledOnce())
    expect(screen.queryByTestId('route-error')).not.toBeInTheDocument()

    // The reloaded document still misses the module, so it shows the error.
    cleanup()
    sessionStorage.setItem(
      `tanstack_router_reload:${missingModule.message}`,
      'previous document',
    )
    renderPage()
    expect(await screen.findByTestId('route-error')).toHaveTextContent(
      missingModule.message,
    )
    expect(reload).toHaveBeenCalledOnce()
  },
)

test('a missing split-off module reloads without a router error boundary', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  const missingModule = new TypeError(
    'Failed to fetch dynamically imported module: /assets/page.js',
  )
  const rootRoute = createRootRoute()
  const pageRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/page',
    loader: lazyFn((): Promise<any> => Promise.reject(missingModule), 'loader'),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([pageRoute]),
    history: createMemoryHistory({ initialEntries: ['/page'] }),
    disableGlobalCatchBoundary: true,
  })

  render(<RouterProvider router={router} />)

  await waitFor(() => expect(reload).toHaveBeenCalledOnce())
})

test('an app import that is missing shows its own error boundary', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  const Widget = React.lazy(() =>
    Promise.reject(
      new TypeError(
        'Failed to fetch dynamically imported module: /assets/widget.js',
      ),
    ),
  )
  const rootRoute = createRootRoute({
    component: () => (
      <CatchBoundary
        getResetKey={() => 0}
        errorComponent={() => <div>Widget unavailable</div>}
      >
        <React.Suspense>
          <Widget />
        </React.Suspense>
      </CatchBoundary>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Widget unavailable')).toBeInTheDocument()
  expect(reload).not.toHaveBeenCalled()
})
