import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

const container = document.createElement('div')
const root = createRoot(container)
afterEach(() => act(() => root.unmount()))

test('the first frame shows pending UI below a layout with a synchronous beforeLoad', async () => {
  let finish!: () => void
  const data = new Promise<void>((resolve) => {
    finish = resolve
  })
  const rootRoute = createRootRoute({
    beforeLoad: () => ({ user: 'anna' }),
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader: () => data,
    component: () => 'Page',
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultPendingComponent: () => 'Loading',
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })

  // Nothing asynchronous happens before the browser paints for the first time.
  act(() => root.render(<RouterProvider router={router} />))

  expect(container.textContent).toBe('Loading')
  await act(async () => finish())
  expect(container.textContent).toBe('Page')
})
