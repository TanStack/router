import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.restoreAllMocks()
})

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve))

function setup(options?: { onEnter?: () => void }) {
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const pageRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/page',
    ...options,
  })
  const slowRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/slow',
    loader: () => new Promise<void>(() => {}),
  })
  return createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute, pageRoute, slowRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
}

describe('settling of navigations and loads', () => {
  test('a finished load does not wait for the navigation that follows it', async () => {
    const router = setup()
    await router.load()

    const finished: Array<string> = []
    const unsubscribe = router.history.subscribe(({ location }) => {
      void router.load().then(() => finished.push(location.pathname))
    })
    try {
      await router.navigate({ to: '/page' })
      // Starts in the same turn in which the first navigation resolved, and
      // never finishes.
      void router.navigate({ to: '/slow' })
      await nextTask()

      expect(router.state.location.pathname).toBe('/slow')
      expect(router.state.status).toBe('pending')
      expect(finished).toEqual(['/page'])
    } finally {
      unsubscribe()
      router.history.destroy()
    }
  })

  test('a navigation resolves when a lifecycle hook throws', async () => {
    const cause = new Error('onEnter failed')
    const router = setup({
      onEnter: () => {
        throw cause
      },
    })
    await router.load()

    const failures: Array<unknown> = []
    const unsubscribe = router.history.subscribe(() => {
      router.load().catch((error) => failures.push(error))
    })
    const resolved = vi.fn()
    try {
      void router.navigate({ to: '/page' }).then(resolved)
      await nextTask()

      expect(failures).toEqual([cause])
      expect(resolved).toHaveBeenCalledOnce()
    } finally {
      unsubscribe()
      router.history.destroy()
    }
  })
})
