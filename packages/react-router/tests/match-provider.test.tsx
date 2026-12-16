import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Match,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  rootRouteId,
  useMatch,
} from '../src'

afterEach(cleanup)

test('rendering the root Match directly retains its shell', async () => {
  const router = createTestRouter()
  await router.load()
  render(
    <RouterContextProvider router={router}>
      <Match routeId={rootRouteId} />
    </RouterContextProvider>,
  )
  expect(screen.getByTestId('shell')).toContainElement(
    screen.getByTestId('leaf-match'),
  )
})

test('navigating retries a root that suspended inside the shell', async () => {
  const wait = createControlledPromise<void>()
  const root = createRootRoute({
    shellComponent: ({ children }) => (
      <React.Suspense fallback={<p>Waiting for root</p>}>
        {children}
      </React.Suspense>
    ),
    component: function Root() {
      const match = useMatch({ strict: false, select: (match) => match.search })
      if (!('ready' in match)) {
        throw wait
      }
      return <p>Root ready</p>
    },
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory(),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Waiting for root')
  await act(() => router.navigate({ to: '/', search: { ready: true } }))
  expect(screen.getByText('Root ready')).toBeVisible()
  wait.resolve()
})

test('remount errors belong to the route that computes the key', async () => {
  const root = createRootRoute({ errorComponent: () => 'Parent error' })
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    remountDeps: () => {
      throw new Error('Invalid key')
    },
    errorComponent: () => 'Page error',
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory(),
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    render(<RouterProvider router={router} />)
    expect(await screen.findByText(/(Page|Parent) error/)).toHaveTextContent(
      'Page error',
    )
  } finally {
    error.mockRestore()
    warn.mockRestore()
  }
})

test('client-only routes do not compute a remount key during SSR', async () => {
  const remountDeps = vi.fn()
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    ssr: false,
    pendingComponent: () => 'Loading',
    remountDeps,
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory(),
    isServer: true,
  })
  await router.load()
  expect(renderToString(<RouterProvider router={router} />)).toContain(
    'Loading',
  )
  expect(remountDeps).not.toHaveBeenCalled()
})

function NearestMatch({ name }: { name: string }) {
  const match = useMatch({ strict: false })
  return <span data-testid={name}>{match.routeId}</span>
}

function createTestRouter(
  disableGlobalCatchBoundary = false,
  isServer = false,
) {
  const root = createRootRoute({
    shellComponent: function Shell({ children }) {
      const [count, setCount] = React.useState(0)
      return (
        <section data-testid="shell">
          <NearestMatch name="shell-match" />
          <button onClick={() => setCount(count + 1)}>Count {count}</button>
          {children}
        </section>
      )
    },
    component: () => (
      <>
        <NearestMatch name="root-match" />
        <Outlet />
      </>
    ),
  })
  const first = createRoute({
    getParentRoute: () => root,
    path: '/first',
    component: () => <NearestMatch name="leaf-match" />,
  })
  const second = createRoute({
    getParentRoute: () => root,
    path: '/second',
    component: () => <NearestMatch name="leaf-match" />,
  })
  return createRouter({
    routeTree: root.addChildren([first, second]),
    history: createMemoryHistory({ initialEntries: ['/first'] }),
    disableGlobalCatchBoundary,
    isServer,
  })
}

test.each([false, true])(
  'shell keeps nearest match context and state across navigation (global catch disabled: %s)',
  async (disableGlobalCatchBoundary) => {
    const router = createTestRouter(disableGlobalCatchBoundary)
    await router.load()
    render(<RouterProvider router={router} />)
    expect(await screen.findByTestId('leaf-match')).toHaveTextContent('/first')
    expect(screen.getByTestId('shell-match')).toHaveTextContent('__root__')
    expect(screen.getByTestId('root-match')).toHaveTextContent('__root__')
    const shell = screen.getByTestId('shell')
    act(() => screen.getByRole('button').click())
    await act(async () => {
      await router.navigate({ to: '/second' })
    })
    expect(screen.getByTestId('leaf-match')).toHaveTextContent('/second')
    expect(screen.getByTestId('shell-match')).toHaveTextContent('__root__')
    expect(screen.getByTestId('shell')).toBe(shell)
    expect(screen.getByRole('button')).toHaveTextContent('Count 1')
  },
)

test('server shell and nested component read their nearest match context', async () => {
  const router = createTestRouter(false, true)
  await router.load()
  const html = renderToString(<RouterProvider router={router} />)
  expect(html).toContain('data-testid="shell-match">__root__')
  expect(html).toContain('data-testid="root-match">__root__')
  expect(html).toContain('data-testid="leaf-match">/first')
})

test('SSR keeps the child of a route also used as the legacy fallback', async () => {
  const root = createRootRoute()
  const fallback = createRoute({
    getParentRoute: () => root,
    path: '/404',
  })
  const details = createRoute({
    getParentRoute: () => fallback,
    path: 'details',
    component: () => <p>Details</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([fallback.addChildren([details])]),
    history: createMemoryHistory({ initialEntries: ['/404/details/extra'] }),
    isServer: true,
  })
  router.update({ notFoundRoute: fallback })
  await router.load()
  // Public matches resolve both occurrences through the last route entry.
  expect(router.state.matches.map((match) => match.index)).toEqual([0, 3, 2, 3])
  expect(renderToString(<RouterProvider router={router} />)).toContain(
    'Details',
  )
  router.update({ notFoundRoute: undefined })
  expect(router.state.matches.map((match) => match.index)).toEqual([0, 3, 2, 3])
})
