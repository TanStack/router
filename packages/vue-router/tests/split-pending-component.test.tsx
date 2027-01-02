import { cleanup, render, screen } from '@testing-library/vue'
import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import { createControlledPromise } from '@tanstack/router-core'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '../src'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

test('a split pendingComponent is offered once its chunk has loaded', async () => {
  const postsChunk = {
    Posts: () => <p>Posts</p>,
    PostsPending: () => <p>Posts pending</p>,
  }
  const chunk = createControlledPromise<typeof postsChunk>()
  const loader = createControlledPromise<void>()
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    component: () => (
      <div>
        <header>Header</header>
        <Outlet />
      </div>
    ),
    pendingComponent: () => <p>Layout pending</p>,
  })
  const indexRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/',
    component: () => <p>Home</p>,
  })
  const postsRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/posts',
    loader: () => loader,
    component: lazyRouteComponent(() => chunk, 'Posts'),
    pendingComponent: lazyRouteComponent(() => chunk, 'PostsPending'),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([indexRoute, postsRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultPendingMs: 500,
    defaultPendingMinMs: 0,
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Home')).toBeVisible()

  vi.useFakeTimers()
  const navigation = router.navigate({ to: '/posts' })
  await vi.advanceTimersByTimeAsync(500)
  await nextTick()
  expect(screen.getByText('Header')).toBeVisible()
  expect(screen.getByText('Home')).toBeVisible()
  expect(screen.queryByText('Layout pending')).not.toBeInTheDocument()

  chunk.resolve(postsChunk)
  await vi.advanceTimersByTimeAsync(0)
  await nextTick()
  expect(screen.getByText('Header')).toBeVisible()
  expect(screen.getByText('Posts pending')).toBeVisible()

  loader.resolve()
  await vi.advanceTimersByTimeAsync(0)
  await navigation
  await nextTick()
  expect(screen.getByText('Posts')).toBeVisible()
})
