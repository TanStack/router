import { useEffect } from 'react'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  useLocation,
} from '../src'

afterEach(() => {
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe('useLocation', () => {
  test('keeps a selected pathname reference stable across search and hash updates when structural sharing is enabled', async () => {
    const effectSpy = vi.fn()
    const pathnameSelections: Array<{ pathname: string }> = []

    const rootRoute = createRootRoute({
      component: function RootComponent() {
        const pathnameSelection = useLocation({
          select: (location) => ({ pathname: location.pathname }),
        })

        useEffect(() => {
          effectSpy(pathnameSelection)
          pathnameSelections.push(pathnameSelection)
        }, [pathnameSelection])

        return <Outlet />
      },
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => <h1>Posts</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory({
        initialEntries: ['/posts?foo=one#first'],
      }),
      defaultStructuralSharing: true,
    })

    render(<RouterProvider router={router} />)

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    await waitFor(() => expect(effectSpy).toHaveBeenCalledTimes(1))

    const initialPathnameSelection = pathnameSelections[0]

    await act(() =>
      router.navigate({
        to: '/posts',
        search: { foo: 'two' },
        hash: 'first',
      }),
    )

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ foo: 'two' })
      expect(effectSpy).toHaveBeenCalledTimes(1)
    })

    await act(() =>
      router.navigate({
        to: '/posts',
        search: { foo: 'two' },
        hash: 'second',
      }),
    )

    await waitFor(() => {
      expect(router.state.location.hash).toBe('second')
      expect(effectSpy).toHaveBeenCalledTimes(1)
    })

    expect(pathnameSelections).toHaveLength(1)
    expect(pathnameSelections[0]).toBe(initialPathnameSelection)
  })

  test('does not render again when the provider gets another context', async () => {
    const rendered = vi.fn()
    const consoleError = vi.spyOn(console, 'error').mockReturnValue()
    onTestFinished(() => consoleError.mockRestore())
    const rootRoute = createRootRouteWithContext<{ user: string }>()()
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: function Posts() {
        rendered(useLocation().pathname)
        return <h1>Posts</h1>
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory({ initialEntries: ['/posts'] }),
      context: { user: 'Ann' },
    })

    const { rerender } = render(
      <RouterProvider router={router} context={{ user: 'Ann' }} />,
    )
    await screen.findByRole('heading', { name: 'Posts' })
    rendered.mockClear()

    rerender(<RouterProvider router={router} context={{ user: 'Bob' }} />)

    expect(router.options.context.user).toBe('Bob')
    expect(rendered).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
  })
})
