import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@solidjs/testing-library'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { RouterProvider } from '../src/RouterProvider'

describe('Transitioner', () => {
  it.each(['/posts/$postId', '/docs/$slug', '/$postId'])(
    'keeps the literal $ of %s on mount',
    async (path) => {
      const rootRoute = createRootRoute({
        notFoundComponent: () => <div>Not found</div>,
      })
      const postRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts/$postId',
      })
      const docsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/docs/$',
      })
      const history = createMemoryHistory({ initialEntries: [path] })
      const router = createRouter({
        routeTree: rootRoute.addChildren([postRoute, docsRoute]),
        history,
      })

      render(() => <RouterProvider router={router} />)

      await waitFor(() => {
        expect(router.state.resolvedLocation).toBeDefined()
        expect(router.state.status).toBe('idle')
      })
      expect(history.location.pathname).toBe(path)
    },
  )

  it('should call router.load() when Transitioner mounts on the client', async () => {
    const loader = vi.fn()
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Index</div>,
      loader,
    })

    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
    })

    // Mock router.load() to verify it gets called
    const loadSpy = vi.spyOn(router, 'load')

    render(() => <RouterProvider router={router} />)

    // Wait for the createRenderEffect to run and call router.load()
    await waitFor(() => {
      expect(loadSpy).toHaveBeenCalledTimes(1)
      expect(loader).toHaveBeenCalledTimes(1)
    })

    loadSpy.mockRestore()
  })
})
