import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useMatch,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

function setup(observeFetching: boolean) {
  const beforeLoadGate = createControlledPromise<void>()
  const loaderGate = createControlledPromise<string>()
  let gated = false
  const fetching: Array<unknown> = []

  const beforeLoad = () => (gated ? beforeLoadGate : undefined)
  const rootRoute = createRootRoute({ component: Outlet, beforeLoad })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: '_layout',
    beforeLoad,
    loader: () => (gated ? loaderGate : 'initial'),
    shouldReload: () => gated,
    component: function Layout() {
      if (observeFetching) {
        fetching.push(
          // eslint-disable-next-line react-hooks/rules-of-hooks
          useMatch({ from: layoutRoute.id, select: (m) => m.isFetching }),
        )
      }
      return (
        <>
          <div>Layout {layoutRoute.useLoaderData()}</div>
          <Outlet />
        </>
      )
    },
  })
  const aRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/a',
    component: () => <div>Page A</div>,
  })
  const bRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '/b',
    component: () => <div>Page B</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([aRoute, bRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })
  const commits: Array<string | null> = []
  render(
    <React.Profiler
      id="app"
      onRender={() => commits.push(document.body.textContent)}
    >
      <RouterProvider router={router} />
    </React.Profiler>,
  )

  const fetchingOf = (routeId: string) =>
    router.state.matches.find((match) => match.routeId === routeId)?.isFetching
  const layoutFetching = () => fetchingOf(layoutRoute.id)

  const navigateWithStayingLayout = async () => {
    expect(await screen.findByText('Page A')).toBeInTheDocument()
    await act(async () => {})
    commits.length = 0
    fetching.length = 0
    gated = true

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/b' })
    })
    await vi.waitFor(() => expect(fetchingOf(rootRoute.id)).toBe('beforeLoad'))
    await act(async () => {})
    const duringBeforeLoad = [...commits]

    await act(async () => {
      beforeLoadGate.resolve()
    })
    expect(await screen.findByText('Page B')).toBeInTheDocument()
    expect(layoutFetching()).toBe('loader')
    await act(async () => {})
    const duringLoader = [...commits]

    await act(async () => {
      loaderGate.resolve('revalidated')
      await navigation
    })
    expect(await screen.findByText('Layout revalidated')).toBeInTheDocument()
    await vi.waitFor(() => expect(layoutFetching()).toBe(false))

    return { duringBeforeLoad, duringLoader }
  }

  return { fetching, navigateWithStayingLayout }
}

test('fetching-only updates of staying routes do not commit the route tree', async () => {
  const { navigateWithStayingLayout } = setup(false)

  const { duringBeforeLoad, duringLoader } = await navigateWithStayingLayout()

  expect(duringBeforeLoad).toEqual([])
  expect(duringLoader).toEqual(['Layout initialPage B'])
})

test('isFetching subscribers observe every fetching phase of a staying layout', async () => {
  const { fetching, navigateWithStayingLayout } = setup(true)

  await navigateWithStayingLayout()

  const phases = fetching.filter((value, i) => value !== fetching[i - 1])
  expect(phases).toEqual(['beforeLoad', 'loader', false])
})

test('route error boundaries still reset for invalidation and param changes', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  let failFirstPost = true

  const rootRoute = createRootRoute({ component: Outlet })
  const postRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts/$id',
    beforeLoad: () => Promise.resolve(),
    errorComponent: () => <div>Post failed</div>,
    component: function Post() {
      const { id } = postRoute.useParams()
      if (failFirstPost && id === '1') {
        throw new Error('render failed')
      }
      return <div>Post {id}</div>
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postRoute]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Post failed')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/posts/$id', params: { id: '2' } }))
  expect(await screen.findByText('Post 2')).toBeInTheDocument()

  await act(() => router.navigate({ to: '/posts/$id', params: { id: '1' } }))
  expect(await screen.findByText('Post failed')).toBeInTheDocument()

  failFirstPost = false
  await act(() => router.invalidate())
  expect(await screen.findByText('Post 1')).toBeInTheDocument()
})
