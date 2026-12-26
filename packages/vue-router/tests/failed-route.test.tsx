import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/vue'
import { defineComponent } from 'vue'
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
  const Posts = defineComponent({
    setup() {
      const posts = postsRoute.useLoaderData()
      return () => {
        rendered(posts.value)
        return <Outlet />
      }
    },
  })
  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    loader: (): Array<string> => {
      throw new Error('Posts failed')
    },
    component: Posts,
    errorComponent,
  })
  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$id',
    loader: () => post,
    component: () => <p>Post</p>,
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

  const navigation = router.navigate({ to: '/posts/$id', params: { id: '1' } })
  expect(await screen.findByText('Loading')).toBeInTheDocument()

  post.resolve('1')
  await navigation
  expect(await screen.findByText('Posts failed')).toBeInTheDocument()
  expect(rendered).not.toHaveBeenCalled()
})

test('a page whose guard failed is not rendered again while its layout reloads', async () => {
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
  const Posts = defineComponent({
    setup() {
      const context = postsRoute.useRouteContext()
      return () => {
        users.push(context.value.user)
        return <Outlet />
      }
    },
  })
  const postsRoute = createRoute({
    getParentRoute: () => appRoute,
    path: 'posts',
    beforeLoad: async () => {
      if (signedIn) {
        return { user: 'Ada' }
      }
      throw new Error('Signed out')
    },
    loader: () => 'posts',
    component: Posts,
    errorComponent,
  })
  const Post = defineComponent({
    setup() {
      const post = postRoute.useLoaderData()
      return () => <p>Post {post.value}</p>
    },
  })
  const postRoute = createRoute({
    getParentRoute: () => postsRoute,
    path: '$id',
    loader: ({ params }) => params.id,
    component: Post,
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
  // The data of the page is still cached when the user comes back.
  await router.navigate({ to: '/app/home' })
  expect(await screen.findByText('Home')).toBeInTheDocument()

  signedIn = false
  const navigation = router.navigate({
    to: '/app/posts/$id',
    params: { id: '2' },
  })
  expect(await screen.findByText('Loading')).toBeInTheDocument()
  reload.resolve('app')
  await navigation

  expect(await screen.findByText('Signed out')).toBeInTheDocument()
  expect(users).not.toContain(undefined)
})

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
    const Post = defineComponent({
      setup() {
        const post = postRoute.useLoaderData()
        return () => <p>Post {post.value}</p>
      },
    })
    const postRoute = createRoute({
      getParentRoute: () => postsRoute,
      path: '$id',
      loader,
      component: Post,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute.addChildren([postRoute])]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
    })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Post v1')).toBeInTheDocument()

    await router.invalidate()
    refresh.reject(kind === 'error' ? new Error('Offline') : notFound())
    const view = kind === 'error' ? 'Offline' : 'Deleted'
    expect(await screen.findByText(view)).toBeInTheDocument()

    void router.invalidate()
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(3))
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(screen.getByText(view)).toBeInTheDocument()

    retry.resolve('v2')
    expect(await screen.findByText('Post v2')).toBeInTheDocument()
  },
)
