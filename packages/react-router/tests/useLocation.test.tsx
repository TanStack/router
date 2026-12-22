import { memo, useEffect } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLocation,
} from '../src'

afterEach(() => {
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe('useLocation', () => {
  test('loading the same location again does not render it again', async () => {
    const renders = vi.fn()
    const Location = memo(() => {
      renders(useLocation())
      return null
    })
    const loader = vi.fn()
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <Location />
          <Outlet />
        </>
      ),
    })
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      loader,
      component: () => <h1>Posts</h1>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory({ initialEntries: ['/posts?page=1#top'] }),
    })
    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { name: 'Posts' })
    await waitFor(() => expect(router.state.status).toBe('idle'))
    renders.mockClear()
    loader.mockClear()

    await act(() => router.invalidate())
    await act(() => router.load())

    expect(loader).toHaveBeenCalled()
    expect(renders).not.toHaveBeenCalled()
  })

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
})
