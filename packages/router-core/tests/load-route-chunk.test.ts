import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

test('a synchronous page preload failure stops loadRouteChunk before pending UI', () => {
  const error = new Error('page')
  const pending = vi.fn()
  const root = new BaseRootRoute({
    component: Object.assign(() => null, {
      preload: () => {
        throw error
      },
    }),
    pendingComponent: Object.assign(() => null, { preload: pending }),
  })
  const router = createTestRouter({ routeTree: root })
  expect(() => router.loadRouteChunk(root)).toThrow(error)
  expect(pending).not.toHaveBeenCalled()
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

test('a synchronous pending failure does not leave the page rejection unhandled', async () => {
  const pending = new Error('pending')
  const root = new BaseRootRoute({
    component: Object.assign(() => null, {
      preload: () => Promise.reject(new Error('page')),
    }),
    pendingComponent: Object.assign(() => null, {
      preload: () => {
        throw pending
      },
    }),
  })
  const router = createTestRouter({ routeTree: root })
  expect(() => router.loadRouteChunk(root)).toThrow(pending)
  await new Promise((resolve) => setTimeout(resolve, 0))
})
