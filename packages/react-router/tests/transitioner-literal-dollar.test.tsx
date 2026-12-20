import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouteMask,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

describe('Transitioner canonical location', () => {
  it.each([
    ['/posts/$postId', 'Post $postId'],
    ['/docs/$slug', 'Docs $slug'],
    ['/$postId', 'Not found'],
  ])('keeps the literal $ of %s on mount', async (path, text) => {
    const rootRoute = createRootRoute({
      notFoundComponent: () => <div>Not found</div>,
    })
    const postRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts/$postId',
      component: () => <div>Post {postRoute.useParams().postId}</div>,
    })
    const docsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/docs/$',
      component: () => <div>Docs {docsRoute.useParams()._splat}</div>,
    })
    const history = createMemoryHistory({ initialEntries: [path] })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postRoute, docsRoute]),
      history,
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText(text)).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    expect(history.location.pathname).toBe(path)
  })

  it('interpolates a route mask when it replaces the URL on mount', async () => {
    const rootRoute = createRootRoute()
    const photoRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$photoId',
    })
    const modalRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$photoId/modal',
      validateSearch: (search: { page?: number }) => ({
        page: search.page ?? 1,
      }),
      component: () => <div>Modal</div>,
    })
    const routeTree = rootRoute.addChildren([photoRoute, modalRoute])
    const history = createMemoryHistory({
      initialEntries: ['/photos/123/modal'],
    })
    const router = createRouter({
      routeTree,
      routeMasks: [
        createRouteMask({
          routeTree,
          from: '/photos/$photoId/modal',
          to: '/photos/$photoId',
        }),
      ],
      history,
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Modal')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))
    expect(history.location.pathname).toBe('/photos/123')
  })
})
