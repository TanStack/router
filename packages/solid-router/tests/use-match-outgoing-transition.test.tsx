import * as Solid from 'solid-js'
import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, expect, test } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLoaderData,
  useMatch,
  useMatches,
} from '../src'

afterEach(() => {
  cleanup()
})

test('an outgoing component never observes its own active match disappear', async () => {
  const observedRouteIds: Array<string | undefined> = []
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const firstRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/first',
    component: () => {
      const match = useMatch({ from: '/first', shouldThrow: false })
      Solid.createRenderEffect(() => {
        observedRouteIds.push(match()?.routeId)
      })
      return <div>First</div>
    },
  })
  const nextRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/next',
    component: () => <div>Next</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([firstRoute, nextRoute]),
    history: createMemoryHistory({ initialEntries: ['/first'] }),
  })

  render(() => <RouterProvider router={router} />)
  expect(await screen.findByText('First')).toBeInTheDocument()
  expect(observedRouteIds).toContain('/first')

  await router.navigate({ to: '/next' })
  expect(await screen.findByText('Next')).toBeInTheDocument()
  expect(screen.queryByText('First')).not.toBeInTheDocument()

  expect(observedRouteIds).not.toContain(undefined)
})

test.each([
  ['useMatch', useMatch],
  ['useLoaderData', useLoaderData],
  [
    'useMatches',
    () =>
      useMatches({
        select: (matches) =>
          matches.find((match) => match.fullPath === '/first')?.loaderData,
      }),
  ],
] as Array<[string, (opts: any) => () => unknown]>)(
  'a persistent %s releases an explicit match only with the destination render',
  async (_, hook) => {
    const nextLoader = createControlledPromise<void>()
    const observations: Array<{
      observed: boolean
      destinationRendered: boolean
    }> = []

    const rootRoute = createRootRoute({
      component: () => {
        const value = hook({ from: '/first', shouldThrow: false })
        Solid.createRenderEffect(() => {
          observations.push({
            observed: value() !== undefined,
            destinationRendered: screen.queryByText('Next') !== null,
          })
        })
        return <Outlet />
      },
    })
    const firstRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/first',
      loader: () => 'first data',
      component: () => <div>First</div>,
    })
    const nextRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/next',
      loader: () => nextLoader,
      component: () => <div>Next</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([firstRoute, nextRoute]),
      history: createMemoryHistory({ initialEntries: ['/first'] }),
    })

    render(() => <RouterProvider router={router} />)
    expect(await screen.findByText('First')).toBeInTheDocument()

    const navigation = router.navigate({ to: '/next' })
    await Promise.resolve()
    expect(screen.queryByText('Next')).toBeNull()
    expect(observations).toContainEqual({
      observed: true,
      destinationRendered: false,
    })

    nextLoader.resolve()
    await navigation
    expect(await screen.findByText('Next')).toBeInTheDocument()
    expect(screen.queryByText('First')).not.toBeInTheDocument()

    expect(observations).toContainEqual({
      observed: false,
      destinationRendered: true,
    })
    expect(observations).not.toContainEqual({
      observed: false,
      destinationRendered: false,
    })
  },
)

test('useMatches follows the page when a newer navigation starts while it suspends', async () => {
  const guard = createControlledPromise<void>()
  const data = createControlledPromise<string>()
  const rootRoute = createRootRoute({
    beforeLoad: ({ location }) =>
      location.pathname === '/other' ? guard : undefined,
    component: () => {
      const paths = useMatches({
        select: (matches) => matches.map((match) => match.pathname).join(' '),
      })
      return (
        <>
          <div data-testid="paths">{paths()}</div>
          <Outlet />
        </>
      )
    },
  })
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$id',
    component: () => {
      const params = itemRoute.useParams()
      const [item] = Solid.createResource(
        () => params().id,
        (id) => (id === '2' ? data : `item ${id}`),
      )
      return <p data-testid="page">{item()}</p>
    },
  })
  const otherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
    component: () => <p data-testid="page">other</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute, otherRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/1'] }),
  })
  const expectPage = (page: string, paths: string) =>
    waitFor(() => {
      expect(screen.getByTestId('page')).toHaveTextContent(page)
      expect(screen.getByTestId('paths')).toHaveTextContent(paths)
    })
  render(() => <RouterProvider router={router} />)
  await expectPage('item 1', '/ /items/1')

  // The transition to the next item waits for its data.
  void router.navigate({ to: '/items/$id', params: { id: '2' } })
  await waitFor(() => expect(router._committed[1]?.params.id).toBe('2'))
  const navigation = router.navigate({ to: '/other' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  await expectPage('item 1', '/ /items/1')

  data.resolve('item 2')
  await expectPage('item 2', '/ /items/2')
  guard.resolve()
  await navigation
  await expectPage('other', '/ /other')
})
