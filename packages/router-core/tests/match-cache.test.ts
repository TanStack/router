import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { createAtom } from '@tanstack/store'
import { BaseRootRoute, BaseRoute, retainByCount } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRouter, CacheEvictFn, CacheLifecycleEvent } from '../src'

function setup(matchCache?: CacheEvictFn) {
  const rootRoute = new BaseRootRoute({})
  const routes = ['a', 'b', 'c', 'd', 'p1', 'p2'].map(
    (path) =>
      new BaseRoute({
        getParentRoute: () => rootRoute,
        path,
        loader: () => path,
      }),
  )
  const router: AnyRouter = createTestRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
    matchCache,
  })
  const cached = () =>
    [...router._cache.values()].map((match) => match.routeId).reverse()
  return { router, cached }
}

async function visit(router: AnyRouter, ...paths: Array<string>) {
  for (const path of paths) {
    await router.navigate({ to: path })
  }
}

describe('matchCache', () => {
  test('retains every unexpired match when omitted', async () => {
    const { router, cached } = setup()
    await router.load()
    await visit(router, '/b', '/c', '/d')
    await router.preloadRoute({ to: '/p1' })
    await router.preloadRoute({ to: '/p2' })

    expect(cached()).toEqual(['/p2', '/p1', '/c', '/b', '/a'])
  })

  test('caps visited and preloaded matches independently, most recent first', async () => {
    const { router, cached } = setup(
      retainByCount({ maxVisited: 2, maxPreloaded: 1 }),
    )
    await router.load()
    await visit(router, '/b', '/c', '/d')
    expect(cached()).toEqual(['/c', '/b'])

    await router.preloadRoute({ to: '/p1' })
    await router.preloadRoute({ to: '/p2' })
    expect(cached()).toEqual(['/p2', '/c', '/b'])

    // Re-preloading refreshes recency.
    await router.preloadRoute({ to: '/a' })
    expect(cached()).toEqual(['/a', '/c', '/b'])
  })

  test('evicts the matches returned by a custom callback', async () => {
    const evict = vi.fn<CacheEvictFn>((matches) =>
      matches.filter((match) => match.preload || match.routeId === '/a'),
    )
    const { router, cached } = setup(evict)
    await router.load()
    await visit(router, '/b', '/c')
    await router.preloadRoute({ to: '/p1' })

    expect(cached()).toEqual(['/b'])
    const [matches] = evict.mock.calls.at(-1)!
    expect(matches.map((match) => [match.routeId, match.preload])).toEqual([
      ['/p1', true],
      ['/b', false],
    ])
  })

  test('warns when a custom callback returns a match twice', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { router, cached } = setup((matches) => [...matches, ...matches])
    await router.load()
    await visit(router, '/b')

    expect(cached()).toEqual([])
    expect(warn).toHaveBeenCalledWith(
      'matchCache returned "/a/a" more than once or a match it was not given.',
    )
    warn.mockRestore()
  })

  test('reloads an evicted match on revisit', async () => {
    const { router } = setup(
      retainByCount({ maxVisited: 0, maxPreloaded: Infinity }),
    )
    await router.load()
    await visit(router, '/b')
    expect(router._cache.size).toBe(0)

    const loader = vi.spyOn(router.routesById['/a']!.options, 'loader')
    await visit(router, '/a')
    expect(loader).toHaveBeenCalledTimes(1)
  })
})

describe('cache lifecycle events', () => {
  test('notify commits, preloads, invalidation and cache clears', async () => {
    const { router } = setup()
    const events: Array<CacheLifecycleEvent> = []
    router._lifecycle = (event) => events.push(event)

    await router.load()
    await visit(router, '/b')
    await router.preloadRoute({ to: '/c' })
    await router.preloadRoute({ to: '/d', replace: true })
    const filter = (match: { routeId: string }) => match.routeId === '/c'
    router.clearCache({ filter })
    await router.invalidate({ filter })

    const summary = events.map((event) =>
      event.type === 'commit'
        ? [event.type, event.matches.map((match) => match.routeId)]
        : event.type === 'preload'
          ? [
              event.type,
              event.location.pathname,
              (event.options as { replace?: boolean }).replace,
              event.matches.every((match) => match.status === 'success'),
            ]
          : [event.type, event.filter],
    )
    expect(summary.slice(0, 6)).toEqual([
      ['commit', ['__root__', '/a']],
      ['commit', ['__root__', '/b']],
      ['preload', '/c', undefined, true],
      ['preload', '/d', true, true],
      ['clearCache', filter],
      ['invalidate', filter],
    ])
    // The reload presents the same lane again.
    expect(summary.slice(6)).toContainEqual(['commit', ['__root__', '/b']])
  })

  test('publish commit listener store writes with the presented matches', async () => {
    const { router } = setup()
    const pulse = createAtom(0)
    const seen: Array<Array<string>> = []
    pulse.subscribe(() => seen.push(router.stores.ids.get()))
    router._lifecycle = () => pulse.set((count) => count + 1)

    await router.load()
    await visit(router, '/b')

    expect(seen).toEqual([
      ['__root__', '/a'],
      ['__root__', '/b'],
    ])
  })
})
