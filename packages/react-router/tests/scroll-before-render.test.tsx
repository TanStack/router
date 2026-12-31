import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

// The router reads the positions of earlier visits when it is imported.
vi.hoisted(() => {
  sessionStorage.setItem(
    'tsr-scroll-restoration-v1_3',
    JSON.stringify({ '/docs': { window: { scrollX: 0, scrollY: 500 } } }),
  )
})

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

test('a navigation to a hash before the app renders scrolls to the hash, not to a stored position', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const scrollIntoView = vi.fn()
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const docsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/docs',
    component: () => (
      <h2
        id="install"
        ref={(element) => {
          if (element) {
            element.scrollIntoView = scrollIntoView
          }
        }}
      >
        Install
      </h2>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, docsRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    scrollRestoration: true,
    getScrollRestorationKey: (location) => location.pathname,
  })

  void router.navigate({ to: '/docs', hash: 'install' })
  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Install')).toBeInTheDocument()
  await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1))
  expect(scrollTo).not.toHaveBeenCalled()
})
