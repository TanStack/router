import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

/**
 * primary route chunk failures should go through the same route-error
 * lifecycle as loader and beforeLoad failures. Skipping normalization means
 * route onError callbacks, redirects, and notFound values from lazy/chunk
 * loading can behave differently from other route failures.
 *
 * This test uses a real router navigation to a lazy route whose chunk rejects.
 * The match reaches error state with the chunk error, but the route's onError
 * callback should also receive that error as part of normal route failure
 * handling.
 */

describe('route chunk failure lifecycle', () => {
  test('a rejected lazy chunk is retried on the next load instead of replaying forever', async () => {
    let lazyCalls = 0
    const chunkError = new Error('lazy chunk failed once')

    const rootRoute = new BaseRootRoute({})
    const lazyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/lazy',
      loader: () => 'loaded',
    }).lazy(() => {
      lazyCalls++
      if (lazyCalls === 1) {
        return Promise.reject(chunkError)
      }
      return Promise.resolve({ options: {} } as any)
    })

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([lazyRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    await router.navigate({ to: '/lazy' })
    expect(
      router.state.matches.find((match) => match.routeId === lazyRoute.id)
        ?.status,
    ).toBe('error')

    await router.invalidate()
    expect(lazyCalls).toBe(2)
    expect(
      router.state.matches.find((match) => match.routeId === lazyRoute.id)
        ?.status,
    ).toBe('success')
  })

  test('calls route onError when lazy route chunk rejects during navigation', async () => {
    const chunkError = new Error('lazy chunk failed')
    let capturedError: unknown

    const rootRoute = new BaseRootRoute({})
    const lazyRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/lazy',
      onError: (error) => {
        capturedError = error
      },
    }).lazy(() => Promise.reject(chunkError))

    const router = createTestRouter({
      routeTree: rootRoute.addChildren([lazyRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    await router.navigate({ to: '/lazy' })

    const lazyMatch = router.state.matches.find(
      (match) => match.routeId === lazyRoute.id,
    )
    expect(lazyMatch?.status).toBe('error')
    expect(lazyMatch?.error).toBe(chunkError)
    expect(capturedError).toBe(chunkError)
  })

  // Like a failed import, a component shows what is wrong when it renders.
  describe('a component `preload` that throws', () => {
    function createRouter(isServer: boolean, url: string) {
      const loader = vi.fn(() => 'data')
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        loader,
        component: Object.assign(() => null, {
          preload: () => {
            throw new Error('preload failed')
          },
        }),
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory({ initialEntries: [url] }),
        isServer,
      })
      return { router, pageRoute, loader }
    }

    test.each([true, false])(
      'does not stop the load of its page (isServer: %s)',
      async (isServer) => {
        const { router, pageRoute } = createRouter(isServer, '/page')

        await router.load()

        expect(router.state.matches.at(-1)).toMatchObject({
          routeId: pageRoute.id,
          status: 'success',
          loaderData: 'data',
        })
      },
    )

    test('does not lose the data of a preload', async () => {
      const { router, pageRoute, loader } = createRouter(false, '/')
      await router.load()

      await router.preloadRoute({ to: '/page' })
      await router.navigate({ to: '/page' })

      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: pageRoute.id,
        loaderData: 'data',
      })
      expect(loader).toHaveBeenCalledOnce()
    })
  })
})
