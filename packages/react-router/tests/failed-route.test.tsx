import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
} from '../src'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

/** Starts a load and waits until its pending UI had time to appear. */
const start = (load: () => Promise<unknown>) =>
  act(async () => {
    void load()
    await new Promise<void>((resolve) => setTimeout(resolve, 40))
  })

const errorComponent = ({ error }: { error: unknown }) => (
  <p>{(error as Error).message}</p>
)

test('a layout whose loader failed is not rendered while its page still loads', async () => {
  const post = createControlledPromise<string>()
  const rendered = vi.fn()
  const rootRoute = createRootRoute()
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <p>Home</p>,
  })
  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    loader: (): Array<string> => {
      throw new Error('Posts failed')
    },
    component: () => {
      rendered(postsRoute.useLoaderData())
      return <Outlet />
    },
    errorComponent,
  })
  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$id',
    loader: () => post,
    component: () => <p>Post {postRoute.useLoaderData()}</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      postsRoute.addChildren([postRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultPendingMs: 10,
    defaultPendingMinMs: 0,
    defaultPendingComponent: () => <p>Loading</p>,
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Home')).toBeInTheDocument()

  await start(() => router.navigate({ to: '/posts/$id', params: { id: '1' } }))
  expect(await screen.findByText('Loading')).toBeInTheDocument()

  post.resolve('1')
  expect(await screen.findByText('Posts failed')).toBeInTheDocument()
  expect(rendered).not.toHaveBeenCalled()
})

test.each(['sync', 'async'] as const)(
  'a page whose %s guard failed is not rendered again while its layout reloads',
  async (kind) => {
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
    })
    const homeRoute = createRoute({
      getParentRoute: () => appRoute,
      path: 'home',
      component: () => <p>Home</p>,
    })
    const postsRoute = createRoute({
      getParentRoute: () => appRoute,
      path: 'posts',
      beforeLoad: () => {
        if (signedIn) {
          return { user: 'Ada' }
        }
        const error = new Error('Signed out')
        if (kind === 'sync') {
          throw error
        }
        return Promise.reject(error)
      },
      loader: () => 'posts',
      component: () => {
        users.push(postsRoute.useRouteContext().user)
        return <Outlet />
      },
      errorComponent,
    })
    const postRoute = createRoute({
      getParentRoute: () => postsRoute,
      path: '$id',
      loader: ({ params }) => params.id,
      component: () => <p>Post {postRoute.useLoaderData()}</p>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        appRoute.addChildren([homeRoute, postsRoute.addChildren([postRoute])]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/app/posts/1'] }),
      defaultStaleTime: Infinity,
      defaultPendingMs: 10,
      defaultPendingMinMs: 0,
      defaultPendingComponent: () => <p>Loading</p>,
    })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Post 1')).toBeInTheDocument()
    if (kind === 'async') {
      // The data of the page is still cached when the user comes back.
      await start(() => router.navigate({ to: '/app/home' }))
      expect(await screen.findByText('Home')).toBeInTheDocument()
    }

    signedIn = false
    await start(() =>
      router.navigate({ to: '/app/posts/$id', params: { id: '2' } }),
    )
    if (kind === 'async') {
      expect(await screen.findByText('Loading')).toBeInTheDocument()
    }
    reload.resolve('app')

    expect(await screen.findByText('Signed out')).toBeInTheDocument()
    expect(users).not.toContain(undefined)
  },
)

test.each(['error', 'notFound'] as const)(
  'the view of a failed refresh stays until the retry is done (%s)',
  async (kind) => {
    const refresh = createControlledPromise<string>()
    const retry = createControlledPromise<string>()
    const loader = vi
      .fn<() => string | Promise<string>>()
      .mockReturnValueOnce('v1')
      .mockReturnValueOnce(refresh)
      .mockReturnValueOnce(retry)
    const rootRoute = createRootRoute()
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      errorComponent,
      notFoundComponent: () => <p>Deleted</p>,
    })
    const postRoute = createRoute({
      getParentRoute: () => postsRoute,
      path: '$id',
      loader,
      component: () => <p>Post {postRoute.useLoaderData()}</p>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute.addChildren([postRoute])]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
    })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Post v1')).toBeInTheDocument()

    await start(() => router.invalidate())
    refresh.reject(kind === 'error' ? new Error('Offline') : notFound())
    const view = kind === 'error' ? 'Offline' : 'Deleted'
    expect(await screen.findByText(view)).toBeInTheDocument()

    await start(() => router.invalidate())
    expect(screen.getByText(view)).toBeInTheDocument()

    retry.resolve('v2')
    expect(await screen.findByText('Post v2')).toBeInTheDocument()
  },
)
