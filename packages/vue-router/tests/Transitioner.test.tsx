import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { cleanup, render, waitFor } from '@testing-library/vue'
import {
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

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

      render(<RouterProvider router={router} />)

      await waitFor(() => {
        expect(router.state.resolvedLocation).toBeDefined()
        expect(router.state.status).toBe('idle')
      })
      expect(history.location.pathname).toBe(path)
    },
  )

  it('loads the initial route when the provider mounts', async () => {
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

    const view = render(<RouterProvider router={router} />)

    await waitFor(() => {
      expect(loader).toHaveBeenCalledTimes(1)
      expect(view.getByText('Index')).toBeInTheDocument()
    })
  })

  it('reuses a public load already in progress when the provider mounts', async () => {
    const loaderGate = createControlledPromise<void>()
    const beforeLoad = vi.fn()
    const loader = vi.fn(() => loaderGate)
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      beforeLoad,
      loader,
      component: () => <div>Index</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    const load = router.load()
    onTestFinished(async () => {
      loaderGate.resolve()
      await Promise.allSettled([load])
    })

    await waitFor(() => expect(loader).toHaveBeenCalledTimes(1))

    const view = render(<RouterProvider router={router} />)
    loaderGate.resolve()
    await load

    expect(await view.findByText('Index')).toBeInTheDocument()
    expect(beforeLoad).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledTimes(1)
  })
})
