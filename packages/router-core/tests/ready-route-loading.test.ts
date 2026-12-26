import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { createTestRouter } from './routerTestUtils'

test.each(['resolve', 'supersede'] as const)(
  'a fresh cached loader still handles a new component chunk: %s',
  async (outcome) => {
    const data = { value: 'cached' }
    const loader = vi.fn(() => data)
    const root = new BaseRootRoute({})
    const cached = new BaseRoute({
      getParentRoute: () => root,
      path: '/cached',
      loader,
      staleTime: Infinity,
      gcTime: Infinity,
    })
    const other = new BaseRoute({
      getParentRoute: () => root,
      path: '/other',
    })
    const router = createTestRouter({
      routeTree: root.addChildren([cached, other]),
      history: createMemoryHistory({ initialEntries: ['/cached'] }),
    })
    await router.load()
    await router.navigate({ to: '/other' })

    const chunk = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    cached.update({
      component: Object.assign(() => null, {
        preload: () => {
          started.resolve()
          return chunk
        },
      }),
    })
    let settled = false
    const navigation = router.navigate({ to: '/cached' }).then(() => {
      settled = true
    })
    await started
    expect(settled).toBe(false)
    expect(loader).toHaveBeenCalledOnce()

    if (outcome === 'supersede') {
      await router.navigate({ to: '/other' })
      await navigation
      expect(router.state.location.pathname).toBe('/other')
      chunk.resolve()
    } else {
      chunk.resolve()
      await navigation
      const match = router.state.matches.find(
        (candidate) => candidate.routeId === cached.id,
      )!
      expect(match.status).toBe('success')
      expect(match.loaderData).toBe(data)
    }
    expect(loader).toHaveBeenCalledOnce()
  },
)
