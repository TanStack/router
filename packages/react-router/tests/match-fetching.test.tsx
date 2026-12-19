import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  CatchNotFound,
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  useMatch,
  useMatches,
} from '../src'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('a standalone not-found fallback stays visible until the replacement is ready', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const gate = createControlledPromise<void>()
  const caught = vi.fn()
  const root = createRootRoute({
    component: () => (
      <CatchNotFound onCatch={caught} fallback={() => <div>Missing</div>}>
        <Outlet />
      </CatchNotFound>
    ),
  })
  const missing = createRoute({
    getParentRoute: () => root,
    path: '/missing',
    errorComponent: () => <p>Ordinary failure</p>,
    component: () => {
      throw notFound()
    },
  })
  const next = createRoute({
    getParentRoute: () => root,
    path: '/next',
    beforeLoad: () => gate,
    component: () => <p>Ready</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([missing, next]),
    history: createMemoryHistory({ initialEntries: ['/missing'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Missing')
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/next' })
  })
  expect(screen.getByText('Missing')).toBeVisible()
  expect(caught).toHaveBeenCalledOnce()
  await act(async () => {
    gate.resolve()
    await navigation
  })
  expect(screen.getByText('Ready')).toBeVisible()
})

test('a staying layout commits no work while its async guard runs', async () => {
  const gate = createControlledPromise<void>()
  const commits = vi.fn()
  const shell = vi.fn()
  let wait = false
  const root = createRootRoute({
    beforeLoad: () => (wait ? gate : undefined),
    notFoundComponent: () => <p>Missing</p>,
    shellComponent: ({ children }) => {
      shell()
      return <main>{children}</main>
    },
    component: function Layout() {
      const params = root.useParams({ select: (value) => ({ value }) })
      return (
        <div data-count={Object.keys(params.value).length}>
          <Outlet />
        </div>
      )
    },
  })
  const page = createRoute({
    getParentRoute: () => root,
    path: '/$id',
    component: () => <p>{page.useParams().id}</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/one'] }),
  })
  render(
    <React.Profiler id="app" onRender={commits}>
      <RouterProvider router={router} />
    </React.Profiler>,
  )
  await screen.findByText('one')
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  commits.mockClear()
  shell.mockClear()
  wait = true
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.navigate({ to: '/two' })
  })
  await vi.waitFor(() =>
    expect(router.state.matches[0]?.isFetching).toBe('beforeLoad'),
  )
  expect(commits).not.toHaveBeenCalled()
  expect(shell).not.toHaveBeenCalled()
  await act(async () => {
    gate.resolve()
    await navigation
  })
  expect(screen.getByText('two')).toBeVisible()
})

test('match selectors see the options passed by the caller', async () => {
  const root = createRootRoute({
    component: function Layout() {
      const options = {
        from: root.id,
        select() {
          return this.from
        },
      }
      return <p>{useMatch(options)}</p>
    },
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory(),
  })
  render(<RouterProvider router={router} />)
  expect(await screen.findByText(root.id)).toBeVisible()
})

test.each([true, false])(
  'retries a suspended route on a new publication (local fallback: %s)',
  async (local) => {
    const suspended = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    const root = createRootRoute({ component: Outlet })
    const page = createRoute({
      getParentRoute: () => root,
      path: '/$id',
      pendingComponent: local ? () => <p>Waiting</p> : undefined,
      component: function Page() {
        const { id } = page.useParams()
        if (id === 'one') {
          started.resolve()
          throw suspended
        }
        return <p>{id}</p>
      },
    })
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ['/one'] }),
    })
    render(<RouterProvider router={router} />)
    await act(async () => {
      await started
    })
    await act(() => router.navigate({ to: '/two' }))
    expect(screen.getByText('two')).toBeVisible()
    suspended.resolve()
  },
)

test('full-match readers see the guard, background refresh and idle data', async () => {
  const guard = createControlledPromise<void>()
  const refresh = createControlledPromise<string>()
  let revalidate = false
  const root = createRootRoute({
    beforeLoad: () => (revalidate ? guard : undefined),
    loader: () => (revalidate ? refresh : 'cached'),
    component: function Layout() {
      const phase = root.useMatch({ select: (match) => match.isFetching })
      const all = useMatches({ select: (matches) => matches[0]?.isFetching })
      return <p>{`${phase}/${all}: ${root.useLoaderData()}`}</p>
    },
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory(),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('false/false: cached')
  revalidate = true
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.invalidate()
  })
  await screen.findByText('beforeLoad/beforeLoad: cached')
  await act(async () => {
    guard.resolve()
    await navigation
  })
  expect(screen.getByText('loader/loader: cached')).toBeVisible()
  await act(() => refresh.resolve('fresh'))
  expect(await screen.findByText('false/false: fresh')).toBeVisible()
})

test('a failed layout retries on publication, never against incoming params during a guard', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const gate = createControlledPromise<void>()
  const caught = vi.fn()
  const fallback = vi.fn()
  let wait = false
  let fail = true
  const root = createRootRoute()
  const post = createRoute({
    getParentRoute: () => root,
    path: '/$id',
    beforeLoad: () => (wait ? gate : undefined),
    onCatch: caught,
    errorComponent: function Failure() {
      const { id } = post.useParams()
      fallback(id)
      return <p>Failed: {id}</p>
    },
    component: function Post() {
      const { id } = post.useParams()
      if (fail && id === 'one') {
        throw new Error('Unavailable')
      }
      return <p>Post: {id}</p>
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([post]),
    history: createMemoryHistory({ initialEntries: ['/one'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Failed: one')
  wait = true
  let navigation!: Promise<void>
  await act(() => {
    navigation = router.invalidate()
  })
  await vi.waitFor(() =>
    expect(router.state.matches.at(-1)?.isFetching).toBe('beforeLoad'),
  )
  expect(caught).toHaveBeenCalledTimes(1)
  wait = false
  fail = false
  await act(async () => {
    gate.resolve()
    await navigation
  })
  expect(screen.getByText('Post: one')).toBeVisible()
  fail = true
  await act(() => router.navigate({ to: '/two' }))
  await act(() => router.navigate({ to: '/one' }))
  await screen.findByText('Failed: one')
  await act(() => router.navigate({ to: '/two' }))
  expect(screen.getByText('Post: two')).toBeVisible()
  expect(fallback).not.toHaveBeenCalledWith('two')
})
