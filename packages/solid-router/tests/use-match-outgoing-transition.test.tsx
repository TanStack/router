import * as Solid from 'solid-js'
import { cleanup, render, screen } from '@solidjs/testing-library'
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
