import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, lazyFn } from '../src'
import { createTestRouter } from './routerTestUtils'

/**
 * Issue #9064: a code-split loader wrapped in `lazyFn` called its importer on
 * every load. A browser settles `import()` of an already loaded module in a
 * later task, so every navigation ran its loader only after the browser could
 * paint another frame.
 */
describe('issue #9064: lazyFn reuses its import', () => {
  test('navigation runs an already imported loader before the next task', async () => {
    const loader = vi.fn()
    // Like a browser's `import()`, settle in a later task even when the module
    // has already been loaded.
    const importer = vi.fn(
      () =>
        new Promise<{ loader: typeof loader }>((resolve) =>
          setTimeout(() => resolve({ loader })),
        ),
    )
    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const aboutRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/about',
      loader: lazyFn(importer, 'loader'),
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([indexRoute, aboutRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      // Every visit creates a new match, so navigation waits for the loader.
      defaultGcTime: 0,
    })
    await router.load()
    await router.navigate({ to: '/about' })
    await router.navigate({ to: '/' })
    expect(loader).toHaveBeenCalledTimes(1)

    const navigation = router.navigate({ to: '/about' })
    await new Promise((resolve) => setTimeout(resolve))

    expect(loader).toHaveBeenCalledTimes(2)
    await navigation
    expect(importer).toHaveBeenCalledTimes(1)
  })

  test('a failed import is retried by the next call', async () => {
    const importError = new Error('Failed to fetch dynamically imported module')
    const importer = vi
      .fn<() => Promise<{ loader: (value: number) => number }>>()
      .mockRejectedValueOnce(importError)
      .mockResolvedValue({ loader: (value) => value * 2 })
    const loader = lazyFn(importer, 'loader')

    await expect(loader(1)).rejects.toBe(importError)
    await expect(loader(2)).resolves.toBe(4)
    await expect(loader(3)).resolves.toBe(6)
    expect(importer).toHaveBeenCalledTimes(2)
  })
})
