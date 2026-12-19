import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Await,
  Match,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  rootRouteId,
  useMatch,
} from '../src'

afterEach(cleanup)

test.each([
  ['/', 'normal'],
  ['/missing', 'root'],
  ['/known/missing', 'child'],
  ['/known', 'child'],
  ['/known', 'root'],
  ['/error', 'child'],
  ['/error', 'root'],
  ['/target', 'root loader'],
  ['/target', 'root lazy options'],
] as const)(
  'a lazy pending component is ready when the root suspends during SSR at %s (%s)',
  async (path, scenario) => {
    const wait = createControlledPromise<string>()
    const targetChild = () => {
      throw notFound({ routeId: '/target' })
    }
    const handlers = {
      notFoundComponent: () => <p>Missing</p>,
      errorComponent: () => <p>Error</p>,
    }
    const root = createRootRoute({
      ...(scenario === 'root' && handlers),
      loader: scenario === 'root loader' ? targetChild : undefined,
      onError: scenario === 'root lazy options' ? targetChild : undefined,
      shellComponent: ({ children }) => (
        <html>
          <body>{children}</body>
        </html>
      ),
      pendingComponent: lazyRouteComponent(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
        return { default: () => <p>Loading root</p> }
      }),
      component: () => (
        <Await promise={wait}>{(value) => <p>{value}</p>}</Await>
      ),
    })
    if (scenario === 'root lazy options') {
      root.lazy(async () => {
        throw new Error('route options')
      })
    }
    const index = createRoute({ getParentRoute: () => root, path: '/' })
    const target = createRoute({
      getParentRoute: () => root,
      path: 'target',
      ...handlers,
    })
    const known = createRoute({
      getParentRoute: () => root,
      path: 'known',
      loader:
        path === '/known'
          ? () => {
              throw notFound()
            }
          : undefined,
      ...(scenario === 'child' && handlers),
    })
    const error = createRoute({
      getParentRoute: () => root,
      path: 'error',
      loader: () => {
        throw new Error('offline')
      },
      ...(scenario === 'child' && handlers),
    })
    const router = createRouter({
      routeTree: root.addChildren([index, known, error, target]),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer: true,
    })
    await router.load()
    try {
      expect(renderToString(<RouterProvider router={router} />)).toContain(
        'Loading root',
      )
    } finally {
      wait.resolve('ready')
    }
  },
)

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

test('a staying page only remounts when its selected search key changes', async () => {
  const rendered = vi.fn()
  let generation = 0
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    validateSearch: ({ tab, filter }) => ({ tab, filter }),
    remountDeps: ({ search }) => ({ tab: search.tab }),
    staleTime: Infinity,
    loader: () => ++generation,
    component: function Page() {
      rendered()
      const [count, setCount] = React.useState(0)
      return (
        <>
          <button onClick={() => setCount(count + 1)}>Count {count}</button>
          <Data />
        </>
      )
    },
  })
  function Data() {
    return <p>Generation {page.useLoaderData()}</p>
  }
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/?tab=one'] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  const button = screen.getByRole('button')
  act(() => button.click())
  rendered.mockClear()

  await act(() =>
    router.navigate({ to: '/', search: { tab: 'one', filter: 'new' } }),
  )
  expect(router.state.location.search).toEqual({ tab: 'one', filter: 'new' })
  expect(screen.getByRole('button')).toBe(button)
  expect(button).toHaveTextContent('Count 1')
  await act(() => router.invalidate())
  expect(screen.getByText('Generation 2')).toBeVisible()
  expect(rendered).not.toHaveBeenCalled()

  await act(() =>
    router.navigate({ to: '/', search: { tab: 'two', filter: 'new' } }),
  )
  expect(screen.getByRole('button')).toHaveTextContent('Count 0')
})

test('a route that opts out of Suspense lets its parent show the fallback', async () => {
  const gate = createControlledPromise<void>()
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    wrapInSuspense: false,
    pendingComponent: () => 'Page pending',
    component: () => {
      throw gate
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory(),
    isServer: true,
    defaultPendingComponent: () => 'Parent pending',
  })
  await router.load()
  expect(renderToString(<RouterProvider router={router} />)).toContain(
    'Parent pending',
  )
})

test.each(['route', 'default', 'none'])(
  'SSR renders the default component with remount dependencies: %s',
  async (source) => {
    const remountDeps = vi.fn()
    const root = createRootRoute({ component: Outlet })
    const page = createRoute({
      getParentRoute: () => root,
      path: '$id',
      remountDeps: source === 'route' ? remountDeps : undefined,
    })
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
      isServer: true,
      defaultComponent: () => 'Page content',
      defaultRemountDeps: source === 'default' ? remountDeps : undefined,
    })
    await router.load()
    expect(renderToString(<RouterProvider router={router} />)).toContain(
      'Page content',
    )
    if (source !== 'none') {
      expect(remountDeps).toHaveBeenCalledWith(
        expect.objectContaining({ params: { id: 'page' } }),
      )
    }
  },
)

test.each([false, 'data-only'] as const)(
  'ssr: %s renders its fallback without computing a remount key even with Suspense disabled',
  async (ssr) => {
    const remountDeps = vi.fn()
    const root = createRootRoute()
    const page = createRoute({
      getParentRoute: () => root,
      path: '/',
      ssr,
      wrapInSuspense: false,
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
  },
)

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

test.each([
  [true, false],
  [false, false],
  [true, true],
  [false, true],
])(
  'SSR restores scroll after the visible content (shell: %s, miss: %s)',
  async (shell, missing) => {
    function Document({ children }: { children: React.ReactNode }) {
      return (
        <html>
          <body>{children}</body>
        </html>
      )
    }
    const root = createRootRoute({
      shellComponent: shell ? Document : undefined,
      notFoundComponent: () => <p>Missing</p>,
      component: shell
        ? Outlet
        : () => (
            <Document>
              <Outlet />
            </Document>
          ),
    })
    const page = createRoute({
      getParentRoute: () => root,
      path: '/',
      loader: () => {
        if (missing) {
          throw notFound()
        }
      },
      component: () => <p>Content</p>,
    })
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
      isServer: true,
      scrollRestoration: true,
    })
    await router.load()
    const html = renderToString(<RouterProvider router={router} />)
    const key = 'tsr-scroll-restoration-v1_3'
    const content = missing ? '<p>Missing</p>' : '<p>Content</p>'
    expect(html).toContain(content)
    expect(html.split(key)).toHaveLength(2)
    expect(html.indexOf(key)).toBeGreaterThan(html.indexOf(content))
    expect(html.indexOf(key)).toBeLessThan(html.indexOf('</body>'))
  },
)

test('the application Suspense boundary owns a suspended root outlet fallback', async () => {
  const wait = createControlledPromise<void>()
  const root = createRootRoute({
    component: () => (
      <React.Suspense fallback={<p>Application</p>}>
        <Outlet />
      </React.Suspense>
    ),
    errorComponent: () => {
      throw wait
    },
  })
  const child = createRoute({
    getParentRoute: () => root,
    path: '/',
    loader: () => {
      throw new Error('offline')
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([child]),
    history: createMemoryHistory(),
    defaultPendingComponent: () => <p>Router</p>,
    isServer: true,
    scrollRestoration: true,
  })
  await router.load()
  const html = renderToString(<RouterProvider router={router} />)
  expect(html).toContain('<p>Application</p>')
  expect(html).toContain('tsr-scroll-restoration-v1_3')
})

test('server shell and nested component read their nearest match context', async () => {
  const router = createTestRouter(false, true)
  await router.load()
  const html = renderToString(<RouterProvider router={router} />)
  expect(html).toContain('data-testid="shell-match">__root__')
  expect(html).toContain('data-testid="root-match">__root__')
  expect(html).toContain('data-testid="leaf-match">/first')
})

test.each([false, true])(
  'SSR keeps the rendered layout when it is also the legacy fallback (miss: %s)',
  async (missing) => {
    const root = createRootRoute()
    const layout = createRoute({
      getParentRoute: () => root,
      path: '/404',
      loader: () => 'Sidebar',
      component: () => (
        <main>
          {layout.useLoaderData()}
          <Outlet />
        </main>
      ),
      notFoundComponent: () => <b>Missing</b>,
    })
    const details = createRoute({
      getParentRoute: () => layout,
      path: 'details',
      beforeLoad: () => {
        if (missing) {
          throw notFound()
        }
      },
      component: () => <p>Details</p>,
    })
    const router = createRouter({
      routeTree: root.addChildren([layout.addChildren([details])]),
      history: createMemoryHistory({ initialEntries: ['/404/details/extra'] }),
      isServer: true,
    })
    router.update({ notFoundRoute: layout })
    await router.load()
    // Public matches resolve both occurrences through the last route entry.
    expect(router.state.matches.map((match) => match.index)).toEqual([
      0, 3, 2, 3,
    ])
    const html = renderToString(<RouterProvider router={router} />)
    expect(html).toContain('Sidebar')
    expect(html).toContain(missing ? 'Missing' : 'Details')
    router.update({ notFoundRoute: undefined })
    expect(router.state.matches.map((match) => match.index)).toEqual([
      0, 3, 2, 3,
    ])
  },
)
