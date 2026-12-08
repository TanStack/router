import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  ErrorComponent,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

// https://github.com/TanStack/router/issues/9113
test('#9113: toggling ErrorComponent details does not submit the enclosing form', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
  })

  const rootRoute = createRootRoute({
    component: () => (
      <form onSubmit={onSubmit}>
        <Outlet />
      </form>
    ),
  })

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => {
      throw new Error('Child route error')
    },
    errorComponent: ErrorComponent,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)

  const hideButton = await screen.findByRole('button', { name: 'Hide Error' })
  expect(screen.getByText('Child route error')).toBeInTheDocument()
  expect(onSubmit).toHaveBeenCalledTimes(0)

  fireEvent.click(hideButton)
  expect(screen.queryByText('Child route error')).not.toBeInTheDocument()
  expect(onSubmit).toHaveBeenCalledTimes(0)

  const showButton = screen.getByRole('button', { name: 'Show Error' })
  fireEvent.click(showButton)
  expect(screen.getByText('Child route error')).toBeInTheDocument()
  expect(onSubmit).toHaveBeenCalledTimes(0)
})
