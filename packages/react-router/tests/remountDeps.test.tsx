import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

test('falsy remount deps remount the component like any other value', async () => {
  const mounted = vi.fn()
  const rootRoute = createRootRoute({ component: Outlet })
  const values = [undefined, 0, false, '', null, 1]
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$index',
    component: function Item() {
      const { index } = itemRoute.useParams()
      React.useEffect(() => {
        mounted()
      }, [])
      return <div>Item {index}</div>
    },
    remountDeps: ({ params }) => values[Number(params.index)],
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/0'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Item 0')
  expect(mounted).toHaveBeenCalledOnce()

  for (let index = 1; index < values.length; index++) {
    await act(() =>
      router.navigate({
        to: '/items/$index',
        params: { index: String(index) },
      }),
    )
    await screen.findByText(`Item ${index}`)
    expect(mounted).toHaveBeenCalledTimes(index + 1)
  }

  // A component without a new value stays.
  await act(() => router.navigate({ to: '.', hash: 'part' }))
  expect(mounted).toHaveBeenCalledTimes(values.length)
})
