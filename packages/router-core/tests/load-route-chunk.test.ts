import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { createTestRouter } from './routerTestUtils'

test('router.loadRouteChunk waits for the code of a page and of its pending UI', async () => {
  const page = createControlledPromise<void>()
  const pending = createControlledPromise<void>()
  const component = (code: Promise<void>) =>
    Object.assign(() => null, { preload: () => code })
  const rootRoute = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/route',
    component: component(page),
    pendingComponent: component(pending),
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const loaded = vi.fn()

  // Without a `.lazy` file and without split components nothing is missing.
  await router.loadRouteChunk(rootRoute)
  const chunk = router.loadRouteChunk(route as any).then(loaded)
  page.resolve()
  await new Promise((resolve) => setTimeout(resolve))
  expect(loaded).not.toHaveBeenCalled()
  pending.resolve()
  await chunk
})

test('router.loadRouteChunk exposes a failed lazy import and remains retryable', async () => {
  const chunkError = new TypeError('Failed to fetch lazy route')
  const component = () => null
  let fail = true
  const rootRoute = new BaseRootRoute({})
  const route = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/route',
  }).lazy(() => {
    if (fail) {
      fail = false
      return Promise.reject(chunkError)
    }
    return Promise.resolve({ options: { component } } as any)
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })

  await expect(router.loadRouteChunk(route as any)).rejects.toBe(chunkError)
  await router.loadRouteChunk(route as any)

  expect(route.options.component).toBe(component)
})
