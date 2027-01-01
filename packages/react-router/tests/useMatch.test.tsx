import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import {
  Link,
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  rootRouteId,
  useMatch,
} from '../src'
import type { RouteComponent, RouterHistory } from '../src'

afterEach(() => {
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe('useMatch', () => {
  function setup({
    RootComponent,
    history,
  }: {
    RootComponent: RouteComponent
    history?: RouterHistory
  }) {
    const rootRoute = createRootRoute({
      component: RootComponent,
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => (
        <>
          <h1>IndexTitle</h1>
          <Link to="/posts">Posts</Link>
        </>
      ),
    })

    history = history || createMemoryHistory({ initialEntries: ['/'] })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => <h1>PostsTitle</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
      history,
    })

    return render(<RouterProvider router={router} />)
  }

  describe('when match is found', () => {
    test.each([true, false, undefined])(
      'returns the match if shouldThrow = %s',
      async (shouldThrow) => {
        function RootComponent() {
          const match = useMatch({ from: '/posts', shouldThrow })
          expect(match).toBeDefined()
          expect(match!.routeId).toBe('/posts')
          return <Outlet />
        }

        setup({
          RootComponent,
          history: createMemoryHistory({ initialEntries: ['/posts'] }),
        })
        const postsTitle = await screen.findByText('PostsTitle')
        expect(postsTitle).toBeInTheDocument()
      },
    )

    test('returns undefined from select when match is found', async () => {
      const select = vi.fn(() => undefined)

      function RootComponent() {
        const match = useMatch({ from: '/posts', select })
        expect(match).toBeUndefined()
        return <Outlet />
      }

      setup({
        RootComponent,
        history: createMemoryHistory({ initialEntries: ['/posts'] }),
      })
      const postsTitle = await screen.findByText('PostsTitle')
      expect(postsTitle).toBeInTheDocument()
      expect(select).toHaveBeenCalled()
    })
  })

  test('SSR distinguishes the nearest match from explicit and bound ancestors', async () => {
    const root = createRootRoute()
    const posts = createRoute({ getParentRoute: () => root, path: 'posts' })
    const index = createRoute({ getParentRoute: () => posts, path: '/' })
    const select = vi.fn(() => 'index')
    const page = createRoute({
      getParentRoute: () => posts,
      path: 'new',
      component: function Page() {
        const nearest = useMatch({ strict: false })
        const explicit = useMatch({ from: rootRouteId })
        const bound = posts.useMatch({ select: (match) => match.routeId })
        const inactive = index.useMatch({ shouldThrow: false, select })
        expect(inactive).toBeUndefined()
        return <p>{`${nearest.routeId} ${explicit.routeId} ${bound}`}</p>
      },
    })
    const router = createRouter({
      routeTree: root.addChildren([posts.addChildren([index, page])]),
      history: createMemoryHistory({ initialEntries: ['/posts/new'] }),
      isServer: true,
    })
    await router.load()
    expect(renderToString(<RouterProvider router={router} />)).toContain(
      '<p>/posts/new __root__ /posts</p>',
    )
    expect(select).not.toHaveBeenCalled()
  })

  test('switches subscriptions when the targeted route changes', async () => {
    function RootComponent() {
      const [from, setFrom] = useState('/posts')
      const routeId = useMatch({
        from,
        shouldThrow: false,
        select: (match) => match.routeId,
      })

      return (
        <>
          <div data-testid="targeted-route">{routeId ?? 'absent'}</div>
          <button onClick={() => setFrom('/')}>Select index</button>
          <button onClick={() => setFrom('/posts')}>Select posts</button>
          <Outlet />
        </>
      )
    }

    setup({ RootComponent })
    expect(await screen.findByText('IndexTitle')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-route')).toHaveTextContent('absent')

    fireEvent.click(screen.getByRole('button', { name: 'Select index' }))
    expect(screen.getByTestId('targeted-route')).toHaveTextContent('/')

    fireEvent.click(screen.getByRole('button', { name: 'Select posts' }))
    expect(screen.getByTestId('targeted-route')).toHaveTextContent('absent')

    fireEvent.click(screen.getByRole('link', { name: 'Posts' }))
    expect(await screen.findByText('PostsTitle')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-route')).toHaveTextContent('/posts')
  })

  test('a hook with `from` does not render again when a sibling route with the same component opens', async () => {
    const rootRoute = createRootRoute()
    const teamRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/teams/$teamId',
    })
    const renders = vi.fn()
    const TeamPage = () => {
      const fromHook = useMatch({
        from: '/teams/$teamId',
        select: (match) => match.params.teamId,
      })
      const fromRoute = teamRoute.useParams({
        select: (params) => params.teamId,
      })
      renders()
      return <h1>{`Team ${fromHook} ${fromRoute}`}</h1>
    }
    const itemsRoute = createRoute({
      getParentRoute: () => teamRoute,
      path: '/items',
      component: TeamPage,
    })
    const archiveRoute = createRoute({
      getParentRoute: () => teamRoute,
      path: '/archive',
      component: TeamPage,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        teamRoute.addChildren([itemsRoute, archiveRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/teams/1/items'] }),
    })
    render(<RouterProvider router={router} />)
    await screen.findByText('Team 1 1')
    renders.mockClear()

    await act(() =>
      router.navigate({
        to: '/teams/$teamId/archive',
        params: { teamId: '1' },
      }),
    )
    expect(router.state.matches.at(-1)!.routeId).toBe('/teams/$teamId/archive')
    expect(renders).not.toHaveBeenCalled()
  })

  test('the progress of another route neither selects nor renders again', async () => {
    let guard = Promise.resolve()
    const select = vi.fn((match: { id: string }) => ({ id: match.id }))
    const rendered = vi.fn()
    function Page() {
      rendered()
      return <p>{useMatch({ from: '/page', select } as any).id}</p>
    }
    const rootRoute = createRootRoute({ beforeLoad: () => guard })
    const pageRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      component: Page,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })
    render(<RouterProvider router={router} />)
    await screen.findByText('/page/page')
    select.mockClear()
    rendered.mockClear()

    const gate = createControlledPromise<void>()
    guard = gate
    let load: Promise<void> | undefined
    await act(async () => {
      load = router.load()
    })
    expect(router.state.matches[0]?.isFetching).toBe('beforeLoad')
    expect(select).not.toHaveBeenCalled()
    expect(rendered).not.toHaveBeenCalled()
    gate.resolve()
    await act(() => load!)
  })

  test('tracks presentation generations across replacement and re-entry', async () => {
    function RootComponent() {
      const targetedRevision = useMatch({
        from: '/item',
        shouldThrow: false,
        select: (match) => match.loaderData,
      })

      return (
        <>
          <div data-testid="targeted-match">
            {targetedRevision === undefined
              ? 'Targeted absent'
              : `Targeted revision ${targetedRevision}`}
          </div>
          <Link to="/item" search={{ revision: 2 }}>
            Revision 2
          </Link>
          <Link to="/item" search={{ revision: 3 }}>
            Revision 3
          </Link>
          <Link to="/other">Other</Link>
          <Outlet />
        </>
      )
    }

    function ItemComponent() {
      const nearestRevision = useMatch({
        strict: false,
        shouldThrow: false,
        select: (match) => match.loaderData as number,
      })
      return <div>Nearest revision {nearestRevision}</div>
    }

    const rootRoute = createRootRoute({ component: RootComponent })
    const itemRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/item',
      validateSearch: (search: Record<string, unknown>) => ({
        revision: Number(search.revision),
      }),
      loaderDeps: ({ search }) => ({ revision: search.revision }),
      loader: ({ deps }) => deps.revision,
      component: ItemComponent,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>Other route</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([itemRoute, otherRoute]),
      history: createMemoryHistory({ initialEntries: ['/item?revision=1'] }),
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Nearest revision 1')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-match')).toHaveTextContent(
      'Targeted revision 1',
    )

    fireEvent.click(screen.getByText('Revision 2'))
    expect(await screen.findByText('Nearest revision 2')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-match')).toHaveTextContent(
      'Targeted revision 2',
    )

    fireEvent.click(screen.getByText('Other'))
    expect(await screen.findByText('Other route')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-match')).toHaveTextContent(
      'Targeted absent',
    )

    fireEvent.click(screen.getByText('Revision 3'))
    expect(await screen.findByText('Nearest revision 3')).toBeInTheDocument()
    expect(screen.getByTestId('targeted-match')).toHaveTextContent(
      'Targeted revision 3',
    )
  })

  test('renders a route generation that re-enters before an intermediate route renders', async () => {
    function RootComponent() {
      return (
        <>
          <Link to="/other">Other</Link>
          <Outlet />
        </>
      )
    }

    function ItemComponent() {
      const revision = useMatch({
        strict: false,
        select: (match) => match.loaderData as number,
      })
      return <div>Item revision {revision}</div>
    }

    const rootRoute = createRootRoute({ component: RootComponent })
    const itemRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/item',
      validateSearch: (search: Record<string, unknown>) => ({
        revision: Number(search.revision),
      }),
      loaderDeps: ({ search }) => ({ revision: search.revision }),
      loader: ({ deps }) => deps.revision,
      component: ItemComponent,
    })
    const otherRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>Other route</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([itemRoute, otherRoute]),
      history: createMemoryHistory({ initialEntries: ['/item?revision=1'] }),
    })

    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Item revision 1')).toBeInTheDocument()

    let returnNavigation: Promise<void> | undefined
    const unsubscribe = router.subscribe('onLoad', (event) => {
      if (event.toLocation.pathname === '/other') {
        returnNavigation = router.navigate({
          to: '/item',
          search: { revision: 2 },
        })
      }
    })
    try {
      fireEvent.click(screen.getByText('Other'))
      await waitFor(() => expect(returnNavigation).toBeDefined())
      await returnNavigation

      expect(await screen.findByText('Item revision 2')).toBeInTheDocument()
      expect(screen.queryByText('Other route')).not.toBeInTheDocument()
    } finally {
      unsubscribe()
    }
  })

  describe('when match is not found', () => {
    test.each([undefined, true])(
      'throws if shouldThrow = %s',
      async (shouldThrow) => {
        function RootComponent() {
          useMatch({ from: '/posts', shouldThrow })
          return <Outlet />
        }
        setup({ RootComponent })
        const postsError = await screen.findByText(
          'Invariant failed: Could not find an active match from "/posts"',
        )
        expect(postsError).toBeInTheDocument()
      },
    )

    describe('returns undefined if shouldThrow = false', () => {
      test('without select function', async () => {
        function RootComponent() {
          const match = useMatch({ from: 'posts', shouldThrow: false })
          expect(match).toBeUndefined()
          return <Outlet />
        }
        setup({ RootComponent })
        expect(
          await waitFor(() => screen.findByText('IndexTitle')),
        ).toBeInTheDocument()
      })
      test('with select function', async () => {
        const select = vi.fn()
        function RootComponent() {
          const match = useMatch({ from: 'posts', shouldThrow: false, select })
          expect(match).toBeUndefined()
          return <Outlet />
        }
        setup({ RootComponent })
        const indexTitle = await screen.findByText('IndexTitle')
        expect(indexTitle).toBeInTheDocument()
        expect(select).not.toHaveBeenCalled()
      })
    })
  })
})
