import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { createTestRouter } from './routerTestUtils'

/**
 * A failed beforeLoad is not held back for stale data. A layout above it that
 * still shows older data refreshes in the background, as on any other
 * navigation, and the refresh is published next to the failure.
 */

describe('serial failure refreshes stale ancestors in the background', () => {
  test('a stale ancestor shows its cached data with a child beforeLoad failure, then fresh data', async () => {
    let parentRuns = 0
    let shouldFail = false
    const refresh = createControlledPromise<void>()

    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      staleTime: 0,
      loader: async () => {
        const run = ++parentRuns
        if (run > 1) {
          await refresh
        }
        return `parent run ${run}`
      },
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      errorComponent: {},
      beforeLoad: () => {
        if (shouldFail) {
          throw new Error('child beforeLoad failed')
        }
      },
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        parentRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    })

    await router.load()
    expect(parentRuns).toBe(1)

    await router.navigate({ to: '/' })
    shouldFail = true
    await router.navigate({ to: '/parent/child' })

    const read = (routeId: string) =>
      router.state.matches.find((match) => match.routeId === routeId)

    // The child committed its failure next to the cached parent data...
    expect(read(childRoute.id)?.status).toBe('error')
    expect(read(parentRoute.id)?.loaderData).toBe('parent run 1')
    expect(parentRuns).toBe(2)

    // ...and the parent's refresh is published once its loader settles.
    refresh.resolve()
    await vi.waitFor(() =>
      expect(read(parentRoute.id)?.loaderData).toBe('parent run 2'),
    )
    expect(read(parentRoute.id)?.status).toBe('success')
    expect(read(childRoute.id)?.status).toBe('error')
  })
})
