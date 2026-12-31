import React from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  Link,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  retainSearchParams,
} from '../src'

/** Prefixes every URL with a locale. */
const localize = (locale: string) => ({
  input: ({ url }: { url: URL }): undefined => {
    url.pathname = url.pathname.replace(/^\/(en|de)/, '')
  },
  output: ({ url }: { url: URL }): undefined => {
    url.pathname = `/${locale}${url.pathname}`
  },
})

describe('Link destination updates', () => {
  beforeEach(() => vi.stubEnv('NODE_ENV', 'production'))
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  function setupFixedLink(
    params = { id: 'fixed' },
    stringify?: (params: Record<string, unknown>) => { id: string },
  ) {
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <Link
            to="/target/$id"
            params={params}
            search={{}}
            hash="details"
            activeOptions={{ includeSearch: false }}
            data-testid="fixed-link"
          >
            Target
          </Link>
          <Outlet />
        </>
      ),
    })
    const itemsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/items/$source',
    })
    const targetRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/target/$id',
      params: { stringify },
    })
    const routeTree = rootRoute.addChildren([itemsRoute, targetRoute])
    const router = createRouter<typeof routeTree, 'always' | 'never'>({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/items/one'] }),
    })
    return { router, rootRoute }
  }

  test('preserves a fixed destination when unrelated location inputs change', async () => {
    const { router } = setupFixedLink()
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('fixed-link')
    expect(link).toHaveAttribute('href', '/target/fixed#details')
    expect(link).not.toHaveAttribute('data-status')

    await act(() =>
      router.navigate({
        to: '/items/$source',
        params: { source: 'two' },
        search: { tab: 'other' },
        hash: 'other',
      }),
    )

    expect(link).toHaveAttribute('href', '/target/fixed#details')
    expect(link).not.toHaveAttribute('data-status')

    await act(() =>
      router.navigate({
        to: '/target/$id',
        params: { id: 'fixed' },
      }),
    )
    expect(link).toHaveAttribute('data-status', 'active')
    expect(link).toHaveAttribute('href', '/target/fixed#details')
  })

  test('updates the destination when router options change', async () => {
    const { router } = setupFixedLink()
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('fixed-link')
    expect(link).toHaveAttribute('href', '/target/fixed#details')

    router.update({ trailingSlash: 'always' })
    await act(() =>
      router.navigate({ to: '/items/$source', params: { source: 'two' } }),
    )
    expect(link).toHaveAttribute('href', '/target/fixed/#details')

    router.update({ trailingSlash: 'never' })
    await act(() =>
      router.navigate({ to: '/items/$source', params: { source: 'three' } }),
    )
    expect(link).toHaveAttribute('href', '/target/fixed#details')
  })

  test('updates when the router gets another rewrite', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <Link to="/posts">Posts</Link>
          <Link to="." search={true}>
            This page
          </Link>
        </>
      ),
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({ getParentRoute: () => rootRoute, path: '/posts' }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/en/posts?page=2'] }),
      rewrite: localize('en'),
    })
    render(<RouterProvider router={router} />)
    const posts = await screen.findByText('Posts')
    const page = screen.getByText('This page')
    expect(posts).toHaveAttribute('href', '/en/posts')
    expect(page).toHaveAttribute('href', '/en/posts?page=2')

    act(() => router.update({ rewrite: localize('de') }))
    expect(posts).toHaveAttribute('href', '/de/posts')
    expect(page).toHaveAttribute('href', '/de/posts?page=2')
  })

  test('updates after invalidate when search middleware reads more than the URL', async () => {
    let tenant = 'a'
    const rootRoute = createRootRoute({
      component: () => <Link to="/posts">Posts</Link>,
    })
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      validateSearch: (search: { tenant?: string }) => search,
      search: {
        middlewares: [({ search, next }) => ({ ...next(search), tenant })],
      },
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory(),
    })
    render(<RouterProvider router={router} />)
    const link = await screen.findByText('Posts')
    expect(link).toHaveAttribute('href', '/posts?tenant=a')

    tenant = 'b'
    await act(() => router.invalidate())
    expect(link).toHaveAttribute('href', '/posts?tenant=b')
  })

  test('evaluates param stringifiers before reusing pathnames', async () => {
    const stringify = vi.fn((params: Record<string, unknown>) => ({
      id: `${params.source}-${params.id}`,
    }))
    const { router } = setupFixedLink({ id: 'fixed' }, stringify)
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('fixed-link')
    expect(link).toHaveAttribute('href', '/target/one-fixed#details')

    await act(() =>
      router.navigate({ to: '/items/$source', params: { source: 'two' } }),
    )
    expect(link).toHaveAttribute('href', '/target/two-fixed#details')

    stringify.mockClear()
    await act(() =>
      router.navigate({ to: '/items/$source', params: { source: 'one' } }),
    )
    expect(link).toHaveAttribute('href', '/target/one-fixed#details')
    expect(stringify).toHaveBeenCalled()
  })

  test('a click commits the search that its route validates, not the one in the href', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <Link to="/posts">Posts</Link>
          <Outlet />
        </>
      ),
    })
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      validateSearch: (search: { page?: number }) => ({
        page: search.page ?? 1,
      }),
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory(),
    })
    render(<RouterProvider router={router} />)

    const link = await screen.findByRole('link', { name: 'Posts' })
    expect(link).toHaveAttribute('href', '/posts')

    await act(async () => {
      fireEvent.click(link)
      await vi.waitFor(() =>
        expect(router.state.location.href).toBe('/posts?page=1'),
      )
    })
    expect(link).toHaveAttribute('href', '/posts')
  })

  test('updates when the route tree is rebuilt after route options change', async () => {
    // Only hot reloading does this, and it does not exist in production.
    vi.unstubAllEnvs()
    const { router, rootRoute } = setupFixedLink()
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('fixed-link')
    expect(link).toHaveAttribute('href', '/target/fixed#details')

    // HMR updates the live route in place, then rebuilds the route tree.
    rootRoute.update({
      search: { middlewares: [retainSearchParams(true)] },
    })
    router.setRoutes(router.buildRouteTree())
    await act(() =>
      router.navigate({
        to: '/items/$source',
        params: { source: 'two' },
        search: { retained: 'value' },
      }),
    )
    expect(link).toHaveAttribute('href', '/target/fixed?retained=value#details')

    rootRoute.update({ search: undefined })
    router.setRoutes(router.buildRouteTree())
    await act(() =>
      router.navigate({
        to: '/items/$source',
        params: { source: 'three' },
        search: { retained: 'value' },
      }),
    )
    expect(link).toHaveAttribute('href', '/target/fixed#details')
  })

  test('updates when a hot update changes route options', async () => {
    vi.unstubAllEnvs()
    const { router, rootRoute } = setupFixedLink()
    render(<RouterProvider router={router} />)
    await act(() =>
      router.navigate({
        to: '/items/$source',
        params: { source: 'two' },
        search: { retained: 'value' },
      }),
    )
    const link = screen.getByTestId('fixed-link')
    expect(link).toHaveAttribute('href', '/target/fixed#details')

    rootRoute.update({
      search: { middlewares: [retainSearchParams(true)] },
    })
    router.setRoutes(router.buildRouteTree())
    await act(() => router._refreshRoute!())
    expect(link).toHaveAttribute('href', '/target/fixed?retained=value#details')
  })

  test.each(['fixed', 'changing'])(
    'updates the href and click destination when clearing a different search key with a %s label',
    async (label) => {
      const rootRoute = createRootRoute({
        search: { middlewares: [retainSearchParams(true)] },
      })
      const itemsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/items',
      })
      const history = createMemoryHistory({
        initialEntries: ['/items?page=2&sort=desc'],
      })
      const router = createRouter({
        routeTree: rootRoute.addChildren([itemsRoute]),
        history,
      })
      await router.load()

      const clear = (key: 'page' | 'sort') => (
        <RouterContextProvider router={router}>
          <Link to="/items" search={{ [key]: undefined }}>
            {label === 'fixed' ? 'Clear filter' : `Clear ${key}`}
          </Link>
        </RouterContextProvider>
      )
      const { rerender } = render(clear('page'))
      const link = screen.getByRole('link')
      expect(link).toHaveAttribute('href', '/items?sort=desc')

      rerender(clear('sort'))
      const href = link.getAttribute('href')
      await act(async () => {
        fireEvent.click(link)
      })
      expect({ href, clicked: history.location.href }).toEqual({
        href: '/items?page=2',
        clicked: '/items?page=2',
      })
    },
  )

  test('reuses the location for equal inline literals and rebuilds on nested changes', async () => {
    const rootRoute = createRootRoute({
      component: function Root() {
        const [page, setPage] = React.useState(1)
        const [, rerender] = React.useState(0)
        return (
          <>
            <button onClick={() => rerender((n) => n + 1)}>Rerender</button>
            <button onClick={() => setPage((n) => n + 1)}>Next page</button>
            <Link
              to="/items/$source"
              params={{ source: 'one' }}
              search={{ filters: { page }, tags: ['a'] }}
              data-testid="nested-link"
            >
              Items
            </Link>
            <Outlet />
          </>
        )
      },
    })
    const itemsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/items/$source',
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([itemsRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    const buildLocation = vi.spyOn(router, 'buildLocation')
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('nested-link')
    expect(link).toHaveAttribute(
      'href',
      '/items/one?filters=%7B%22page%22%3A1%7D&tags=%5B%22a%22%5D',
    )

    // Fresh literals with equal contents must not produce a new options
    // object, otherwise the router could never reuse the built location.
    const builds = buildLocation.mock.calls.length
    expect(builds).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Rerender' }))
    fireEvent.click(screen.getByRole('button', { name: 'Rerender' }))
    expect(buildLocation).toHaveBeenCalledTimes(builds)
    expect(link).toHaveAttribute(
      'href',
      '/items/one?filters=%7B%22page%22%3A1%7D&tags=%5B%22a%22%5D',
    )

    // A nested value that changes through React state is a new object, so
    // the cached location for the previous contents must not be served.
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(link).toHaveAttribute(
      'href',
      '/items/one?filters=%7B%22page%22%3A2%7D&tags=%5B%22a%22%5D',
    )

    await act(() =>
      router.navigate({ to: '/items/$source', params: { source: 'two' } }),
    )
    expect(link).toHaveAttribute(
      'href',
      '/items/one?filters=%7B%22page%22%3A2%7D&tags=%5B%22a%22%5D',
    )
    buildLocation.mockRestore()
  })

  test('updates fixed params and hash when Link props change', async () => {
    const rootRoute = createRootRoute({
      component: function Root() {
        const [value, setValue] = React.useState('one')
        return (
          <>
            <button onClick={() => setValue('two')}>Change target</button>
            <Link
              to="/items/$id"
              params={{ id: value }}
              hash={value}
              data-testid="changing-link"
            >
              Item
            </Link>
            <Outlet />
          </>
        )
      },
    })
    const itemsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/items/$id',
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([itemsRoute]),
      history: createMemoryHistory({ initialEntries: ['/items/one'] }),
    })
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('changing-link')
    expect(link).toHaveAttribute('href', '/items/one#one')
    expect(link).toHaveAttribute('data-status', 'active')

    fireEvent.click(screen.getByRole('button', { name: 'Change target' }))

    expect(link).toHaveAttribute('href', '/items/two#two')
    expect(link).not.toHaveAttribute('data-status')
  })

  test('updates inherited params and active state together', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <>
          <Link to="/items/$id" params={{}} data-testid="inherited-link">
            {({ isActive }) => (isActive ? 'Current item' : 'Another item')}
          </Link>
          <Outlet />
        </>
      ),
    })
    const itemsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/items/$id',
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([itemsRoute]),
      history: createMemoryHistory({ initialEntries: ['/items/one'] }),
    })
    render(<RouterProvider router={router} />)

    const link = await screen.findByTestId('inherited-link')
    expect(link).toHaveAttribute('href', '/items/one')
    expect(link).toHaveTextContent('Current item')

    await act(() =>
      router.navigate({ to: '/items/$id', params: { id: 'two' } }),
    )

    expect(link).toHaveAttribute('href', '/items/two')
    expect(link).toHaveAttribute('data-status', 'active')
    expect(link).toHaveTextContent('Current item')
  })

  test('masked destinations follow their inputs', async () => {
    // A stable mask object that inherits params, and a mask prop that changes.
    const inheritedMask = { to: '/visible/$id', params: true } as const
    const rootRoute = createRootRoute({
      component: function Root() {
        const [id, setId] = React.useState('one')
        return (
          <>
            <button onClick={() => setId('two')}>Change mask</button>
            <Link
              to="/target/$id"
              params={{ id: 'fixed' }}
              mask={{ to: '/visible/$id', params: { id } }}
              data-testid="prop-mask"
            />
            <Link
              to="/target/$id"
              params={{ id: 'fixed' }}
              mask={inheritedMask as any}
              data-testid="inherited-mask"
            />
            <Outlet />
          </>
        )
      },
    })
    const routes = ['/source/$id', '/target/$id', '/visible/$id'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path }),
    )
    const router = createRouter({
      routeTree: rootRoute.addChildren(routes),
      history: createMemoryHistory({ initialEntries: ['/source/one'] }),
    })
    render(<RouterProvider router={router} />)

    const propMask = await screen.findByTestId('prop-mask')
    const inherited = screen.getByTestId('inherited-mask')
    expect(propMask).toHaveAttribute('href', '/visible/one')
    expect(inherited).toHaveAttribute('href', '/visible/one')

    await act(() =>
      router.navigate({ to: '/source/$id', params: { id: 'two' } } as any),
    )
    expect(inherited).toHaveAttribute('href', '/visible/two')
    expect(propMask).toHaveAttribute('href', '/visible/one')

    fireEvent.click(screen.getByRole('button', { name: 'Change mask' }))
    expect(propMask).toHaveAttribute('href', '/visible/two')
  })
})

describe('Link props that change without a destination prop', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  async function setup(targetLoader?: () => void, nextLoader?: () => void) {
    const root = createRootRoute()
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/a' }),
        createRoute({
          getParentRoute: () => root,
          path: '/b',
          loader: targetLoader,
        }),
        createRoute({
          getParentRoute: () => root,
          path: '/c',
          loader: nextLoader,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    await router.load()
    return router
  }

  test('changing reloadDocument affects the next click', async () => {
    const router = await setup()
    const blockedTargets: Array<string> = []
    const unblock = router.history.block({
      blockerFn: ({ nextLocation }) => {
        blockedTargets.push(nextLocation.pathname)
        return true
      },
    })
    function Example() {
      const [reload, setReload] = React.useState(false)
      return (
        <>
          <button onClick={() => setReload(true)}>Enable reload</button>
          <Link to="/b" reloadDocument={reload}>
            Target
          </Link>
        </>
      )
    }
    render(
      <RouterContextProvider router={router}>
        <Example />
      </RouterContextProvider>,
    )
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Enable reload' }))
      await act(() => {
        fireEvent.click(screen.getByRole('link', { name: 'Target' }))
      })
      // A document navigation shows blockers the current history location;
      // a client navigation would show the pending /b location.
      expect(blockedTargets).toEqual(['/a'])
      expect(router.history.location.pathname).toBe('/a')
    } finally {
      unblock()
    }
  })

  test('changing href updates the displayed target and active state', async () => {
    const router = await setup()
    function Example() {
      const [changed, setChanged] = React.useState(false)
      return (
        <>
          <button onClick={() => setChanged(true)}>Change href</button>
          <Link to="/a" href={changed ? '/b' : '/a'}>
            Target
          </Link>
        </>
      )
    }
    render(
      <RouterContextProvider router={router}>
        <Example />
      </RouterContextProvider>,
    )
    const link = screen.getByRole('link', { name: 'Target' })
    expect(link).toHaveAttribute('href', '/a')
    expect(link).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getByRole('button', { name: 'Change href' }))
    expect(link).toHaveAttribute('href', '/b')
    expect(link).not.toHaveAttribute('aria-current')
  })

  test('changing href cancels intent work for the old target and preloads and navigates to the new one', async () => {
    const oldLoader = vi.fn()
    const nextLoader = vi.fn()
    const router = await setup(oldLoader, nextLoader)
    vi.useFakeTimers()
    function Example() {
      const [href, setHref] = React.useState('/b')
      return (
        <>
          <button onClick={() => setHref('/c')}>Retarget</button>
          <Link to="/a" href={href} preload="intent" preloadDelay={50}>
            Target
          </Link>
        </>
      )
    }
    render(
      <RouterContextProvider router={router}>
        <Example />
      </RouterContextProvider>,
    )
    const link = screen.getByRole('link', { name: 'Target' })
    expect(link).toHaveAttribute('href', '/b')
    fireEvent.mouseOver(link)
    await act(() => vi.advanceTimersByTimeAsync(20))
    fireEvent.click(screen.getByRole('button', { name: 'Retarget' }))
    expect(link).toHaveAttribute('href', '/c')
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(oldLoader).not.toHaveBeenCalled()
    expect(nextLoader).not.toHaveBeenCalled()

    fireEvent.mouseLeave(link)
    fireEvent.mouseOver(link)
    await act(() => vi.advanceTimersByTimeAsync(50))
    expect(nextLoader).toHaveBeenCalledTimes(1)
    expect(router.state.location.pathname).toBe('/a')

    await act(() => {
      fireEvent.click(link)
    })
    expect(router.state.location.pathname).toBe('/c')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(oldLoader).not.toHaveBeenCalled()
  })
})
