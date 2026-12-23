import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '../src'
import type { RouteComponent } from '../src'

const pendingMs = 500

const postsChunk = {
  Posts: () => <p>Posts</p>,
  PostsPending: () => <p>Posts pending</p>,
}

type ImportChunk = () => Promise<typeof postsChunk>

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function navigateToPosts(
  importChunk: ImportChunk,
  pending: 'pendingComponent' | 'defaultPendingComponent' | RouteComponent,
) {
  const PostsPending =
    typeof pending === 'string'
      ? lazyRouteComponent(importChunk, 'PostsPending')
      : pending
  const rootRoute = createRootRoute()
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    component: () => (
      <>
        <header>Header</header>
        <Outlet />
      </>
    ),
    pendingComponent: () => <p>Layout pending</p>,
  })
  const indexRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/',
    component: () => <p>Home</p>,
  })
  const loader = createControlledPromise<void>()
  const postsRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/posts',
    loader: () => loader,
    component: lazyRouteComponent(importChunk, 'Posts'),
    errorComponent: ({ error }) => <p>{String(error)}</p>,
    ...(pending !== 'defaultPendingComponent' && {
      pendingComponent: PostsPending,
    }),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([indexRoute, postsRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultPendingMs: pendingMs,
    defaultPendingMinMs: 0,
    ...(pending === 'defaultPendingComponent' && {
      defaultPendingComponent: PostsPending,
    }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  expect(screen.getByText('Home')).toBeVisible()

  let navigation!: Promise<void>
  act(() => {
    navigation = router.navigate({ to: '/posts' })
  })
  return { loader, navigation: () => navigation }
}

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

test.each(['pendingComponent', 'defaultPendingComponent'] as const)(
  'a split %s is offered once its chunk has loaded',
  async (pendingOption) => {
    const chunk = createControlledPromise<typeof postsChunk>()
    const { loader, navigation } = await navigateToPosts(
      () => chunk,
      pendingOption,
    )

    await advance(pendingMs)
    expect(screen.getByText('Header')).toBeVisible()
    expect(screen.getByText('Home')).toBeVisible()
    expect(screen.queryByText('Layout pending')).not.toBeInTheDocument()

    chunk.resolve(postsChunk)
    await advance(0)
    expect(screen.getByText('Header')).toBeVisible()
    expect(screen.getByText('Posts pending')).toBeVisible()

    loader.resolve()
    await act(() => navigation())
    expect(screen.getByText('Posts')).toBeVisible()
    expect(screen.queryByText('Posts pending')).not.toBeInTheDocument()
  },
)

test.each(['resolves', 'rejects'] as const)(
  'a pendingComponent with its own preload is offered once that %s',
  async (outcome) => {
    const preload = createControlledPromise<void>()
    const PostsPending = Object.assign(postsChunk.PostsPending.bind(null), {
      preload: () => preload,
    })
    await navigateToPosts(() => Promise.resolve(postsChunk), PostsPending)

    await advance(pendingMs)
    expect(screen.getByText('Home')).toBeVisible()

    if (outcome === 'resolves') {
      preload.resolve()
    } else {
      preload.reject(new Error('preload failed'))
    }
    await advance(0)
    expect(screen.getByText('Header')).toBeVisible()
    expect(screen.getByText('Posts pending')).toBeVisible()
  },
)

test('a pendingComponent whose preload throws shows the route error', async () => {
  const PostsPending = Object.assign(postsChunk.PostsPending.bind(null), {
    preload: () => {
      throw new Error('preload failed')
    },
  })
  const { loader, navigation } = await navigateToPosts(
    () => Promise.resolve(postsChunk),
    PostsPending,
  )

  loader.resolve()
  await act(() => navigation())
  expect(screen.getByText('Header')).toBeVisible()
  expect(screen.getByText('Error: preload failed')).toBeVisible()
})
