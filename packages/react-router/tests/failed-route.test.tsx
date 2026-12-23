import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

test('a page whose guard failed is not rendered again when the layout has its data', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = createControlledPromise<string>()
  const users: Array<string | undefined> = []
  let signedIn = true

  const rootRoute = createRootRoute()
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/app',
    shouldReload: true,
    loader: {
      staleReloadMode: 'blocking',
      handler: () => (signedIn ? 'app' : reload),
    },
    component: () => (
      <main>
        App <Outlet />
      </main>
    ),
  })
  const postsRoute = createRoute({
    getParentRoute: () => appRoute,
    path: 'posts',
    beforeLoad: () => {
      if (!signedIn) {
        throw new Error('Signed out')
      }
      return { user: 'Ada' }
    },
    component: () => {
      users.push(postsRoute.useRouteContext().user)
      return <Outlet />
    },
    errorComponent: ({ error }) => <p>{(error as Error).message}</p>,
  })
  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$id',
    loader: ({ params }) => params.id,
    component: () => <p>Post {postRoute.useLoaderData()}</p>,
    pendingComponent: () => <p>Loading post</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      appRoute.addChildren([postsRoute.addChildren([postRoute])]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/app/posts/1'] }),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Post 1')).toBeInTheDocument()

  signedIn = false
  await act(async () => {
    const navigation = router.navigate({
      to: '/app/posts/$id',
      params: { id: '2' },
    })
    // The layout stays on screen while its loader runs.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    reload.resolve('app')
    await navigation
  })

  expect(screen.getByText('Signed out')).toBeInTheDocument()
  expect(users).not.toContain(undefined)
})
