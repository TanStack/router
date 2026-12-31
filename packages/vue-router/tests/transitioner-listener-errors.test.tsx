import { cleanup, render, screen, waitFor } from '@testing-library/vue'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/router-core'
import { defineComponent } from 'vue'
import { createMemoryHistory } from '@tanstack/history'
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '../src'

afterEach(() => {
  cleanup()
})

test('a throwing load-event listener cannot interrupt later listeners, route hooks, or navigations', async () => {
  const firstOnEnter = vi.fn()
  const secondOnEnter = vi.fn()
  const listenerError = new Error('onLoad listener failed')
  const throwingOnLoad = vi.fn()
  const laterOnLoad = vi.fn()

  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div>Index route</div>,
  })
  const firstRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/first',
    onEnter: firstOnEnter,
    component: () => <div>First route</div>,
  })
  const secondRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/second',
    onEnter: secondOnEnter,
    component: () => <div>Second route</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, firstRoute, secondRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Index route')).toBeTruthy()

  const unsubscribeThrowing = router.subscribe('onLoad', (event) => {
    throwingOnLoad(event.toLocation.pathname)
    if (event.toLocation.pathname === '/first') {
      throw listenerError
    }
  })
  const unsubscribeLater = router.subscribe('onLoad', (event) => {
    laterOnLoad(event.toLocation.pathname)
  })
  onTestFinished(() => {
    unsubscribeThrowing()
    unsubscribeLater()
  })

  await router.navigate({ to: '/first' })
  expect(await screen.findByText('First route')).toBeTruthy()
  expect(firstOnEnter).toHaveBeenCalledTimes(1)
  expect(throwingOnLoad.mock.calls).toEqual([['/first']])
  expect(laterOnLoad.mock.calls).toEqual([['/first']])

  await router.navigate({ to: '/second' })
  expect(await screen.findByText('Second route')).toBeTruthy()
  expect(firstOnEnter).toHaveBeenCalledTimes(1)
  expect(secondOnEnter).toHaveBeenCalledTimes(1)
  expect(throwingOnLoad.mock.calls).toEqual([['/first'], ['/second']])
  expect(laterOnLoad.mock.calls).toEqual([['/first'], ['/second']])
})

test('a throwing route hook does not leave the page loading', async () => {
  const error = new Error('onEnter failed')
  const uncaught: Array<unknown> = []
  const onError = (event: ErrorEvent) => {
    event.preventDefault()
    uncaught.push(event.error)
  }
  window.addEventListener('error', onError)
  onTestFinished(() => window.removeEventListener('error', onError))
  const data = createControlledPromise<void>()

  const Root = defineComponent({
    setup() {
      const isLoading = useRouterState({ select: (state) => state.isLoading })
      return () => (
        <>
          {isLoading.value ? <progress /> : null}
          <Outlet />
        </>
      )
    },
  })
  const rootRoute = createRootRoute({ component: Root })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div>Index route</div>,
  })
  const nextRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/next',
    loader: () => data,
    onEnter: () => {
      throw error
    },
    component: () => <div>Next route</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, nextRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  render(<RouterProvider router={router} />)
  expect(await screen.findByText('Index route')).toBeTruthy()

  router.navigate({ to: '/next' })
  expect(await screen.findByRole('progressbar')).toBeTruthy()
  data.resolve()

  expect(await screen.findByText('Next route')).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
  expect(uncaught).toEqual([error])
})
