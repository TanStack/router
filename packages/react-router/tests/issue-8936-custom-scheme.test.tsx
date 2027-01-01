import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import {
  Link,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

// https://github.com/TanStack/router/issues/8936
test('an app in Tauri opens its first page below a basepath and links to it', async () => {
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <Link to="/">Home</Link>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    basepath: '/app',
    origin: 'tauri://localhost',
    history: createMemoryHistory({ initialEntries: ['/app/'] }),
  })

  render(<RouterProvider router={router} />)

  expect(await screen.findByRole('link', { name: 'Home' })).toHaveAttribute(
    'href',
    '/app/',
  )
})
