import { afterEach, expect, test } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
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

afterEach(cleanup)

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function setup(
  options: Record<string, unknown>,
  defaults?: Record<string, unknown>,
) {
  const data = createControlledPromise<void>()
  const root = createRootRoute()
  const layout = createRoute({
    getParentRoute: () => root,
    id: 'layout',
    component: () => (
      <>
        <header>Layout</header>
        <Outlet />
      </>
    ),
    pendingComponent: () => <p>Loading layout</p>,
  })
  const home = createRoute({
    getParentRoute: () => layout,
    path: '/',
    component: () => <p>Home</p>,
  })
  const page = createRoute({
    getParentRoute: () => layout,
    path: '/page',
    loader: () => data,
    component: () => <p>Page</p>,
    ...options,
  })
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([home, page])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
    ...defaults,
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Home')
  return { router, data }
}

test.each(['pendingComponent', 'defaultPendingComponent'] as const)(
  'a layout and its page stay on screen while the code of a split %s loads',
  async (option) => {
    const code = createControlledPromise<{ default: () => React.ReactNode }>()
    const split = { [option]: lazyRouteComponent(() => code) }
    const { router, data } = await (option === 'pendingComponent'
      ? setup(split)
      : setup({}, split))

    let navigation!: Promise<void>
    await act(async () => {
      navigation = router.navigate({ to: '/page' })
      await wait(20)
    })
    expect(screen.getByText('Layout')).toBeVisible()
    expect(screen.getByText('Home')).toBeVisible()
    expect(screen.queryByText('Loading layout')).not.toBeInTheDocument()

    code.resolve({ default: () => <p>Loading page</p> })
    expect(await screen.findByText('Loading page')).toBeVisible()
    expect(screen.getByText('Layout')).toBeVisible()

    data.resolve()
    await act(() => navigation)
    expect(screen.getByText('Page')).toBeVisible()
    expect(screen.queryByText('Loading page')).not.toBeInTheDocument()
  },
)

test('a page does not wait for the code of its pending component', async () => {
  const { router, data } = await setup({
    pendingComponent: lazyRouteComponent(() => new Promise<any>(() => {})),
  })

  let navigation!: Promise<void>
  await act(async () => {
    navigation = router.navigate({ to: '/page' })
    await wait(20)
  })
  data.resolve()
  await act(() => navigation)
  expect(screen.getByText('Page')).toBeVisible()
})
