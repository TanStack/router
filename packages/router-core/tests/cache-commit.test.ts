import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { commitMatches } from '../src/load-client'
import { createTestRouter } from './routerTestUtils'
import type { AnyRouteMatch, AnyRouter } from '../src'
import type { LoadTransaction } from '../src/load-client'
import type { LoaderFlight } from '../src/loader-flights'

type Match = AnyRouteMatch & { _flight?: LoaderFlight }

function resource(id: string, leases = 1): LoaderFlight {
  return [Promise.resolve([0, undefined]), new AbortController(), leases, id]
}

function match(id: string, flight?: LoaderFlight): Match {
  return {
    id,
    routeId: '/items/$id',
    status: 'success',
    updatedAt: 0,
    _flight: flight,
  } as Match
}

function setup(
  previous: Array<Match>,
  cached: Array<Match>,
  next = [match('next')],
) {
  const tx = [
    new AbortController(),
    0,
    undefined,
    next,
    0,
  ] as unknown as LoadTransaction
  const publish = vi.fn()
  const router = {
    _tx: tx,
    _committed: previous,
    _cache: new Map(cached.map((entry) => [entry.id, entry])),
    _flights: new Map(
      [...previous, ...cached, ...next]
        .filter((entry) => entry._flight)
        .map((entry) => [entry.id, entry._flight!]),
    ),
    options: {},
    routesById: {
      '/items/$id': {
        options: {
          loader: () => {},
          gcTime: Infinity,
          preloadGcTime: Infinity,
        },
      },
    },
    stores: { setMatches: publish },
  } as unknown as AnyRouter
  return {
    router,
    publish,
    tx,
    next,
    commit: () => commitMatches(router, tx, next),
  }
}

describe('commit cache ownership', () => {
  test.each(['error', 'notFound', 'global not found'] as const)(
    'only supersedes the rendered prefix and settled descendants at a %s boundary',
    (boundaryKind) => {
      const cached = [
        'prefix',
        'boundary',
        'settled',
        'pending',
        'unrelated',
      ].map((id) => match(id, resource(id)))
      const next = cached.slice(0, -1).map((entry) => match(entry.id))
      if (boundaryKind === 'global not found') {
        next[1]!._outlet = 'notFound'
      } else {
        next[1]!.status = boundaryKind
      }
      next[3]!.status = 'pending'
      const { router, commit } = setup([], cached, next)

      commit()

      expect([...router._cache.keys()]).toEqual(['pending', 'unrelated'])
      for (const [index, entry] of cached.entries()) {
        if (index < 3) {
          expect(entry._flight).toBeUndefined()
        } else {
          expect(router._cache.get(entry.id)).toBe(entry)
          expect(entry._flight?.[1].signal.aborted).toBe(false)
        }
      }
    },
  )

  test('retains cached identities and hands a committed loader to its clone in the cache', () => {
    const retainedFlight = resource('retained')
    const departedFlight = resource('departed')
    const retained = match('retained', retainedFlight)
    const departed = match('departed', departedFlight)
    departed.context = { user: 'Ada' }
    const { router, commit } = setup([departed], [retained])

    commit()

    expect(router._cache.get('retained')).toBe(retained)
    expect(retained._flight).toBe(retainedFlight)
    expect(retainedFlight[2]).toBe(1)
    expect(retainedFlight[1].signal.aborted).toBe(false)
    const clone = router._cache.get('departed') as Match
    expect(clone).not.toBe(departed)
    // Every visit gets its context from its own guards.
    expect(clone.context).toEqual({})
    expect(clone._flight).toBe(departedFlight)
    expect(departedFlight[2]).toBe(1)
    expect(departedFlight[1].signal.aborted).toBe(false)
  })

  test('keeps a retained generation alive when a departing generation shares its flight', () => {
    const shared = resource('same', 2)
    const departed = match('same', shared)
    const retained = match('same', shared)
    const { router, commit } = setup([departed], [retained])

    commit()

    expect(router._cache.get('same')).toBe(retained)
    expect(departed._flight).toBeUndefined()
    expect(retained._flight).toBe(shared)
    expect(shared[2]).toBe(1)
    expect(shared[1].signal.aborted).toBe(false)
  })

  test('releases the old same-id generation without releasing its replacement', () => {
    const oldFlight = resource('same')
    const newFlight = resource('same')
    const old = match('same', oldFlight)
    const replacement = match('same', newFlight)
    const { router, commit } = setup([], [old], [replacement])

    commit()

    expect(router._cache.has('same')).toBe(false)
    expect(old._flight).toBeUndefined()
    expect(oldFlight[1].signal.aborted).toBe(true)
    expect(replacement._flight).toBe(newFlight)
    expect(newFlight[1].signal.aborted).toBe(false)
    expect(router._flights?.get('same')).toBe(newFlight)
  })

  test('detaches all expired owners before abort listeners run, including duplicate objects', () => {
    const shared = resource('first', 2)
    const first = match('first', shared)
    const second = match('second', shared)
    first.status = second.status = 'error'
    const { router, tx, next, commit } = setup([first], [first, second])
    const onAbort = vi.fn(() => {
      expect(first._flight).toBeUndefined()
      expect(second._flight).toBeUndefined()
      expect(router._cache.size).toBe(0)
      expect(router._committed).toBe(next)
      expect(tx[3]).toEqual([])
    })
    shared[1].signal.addEventListener('abort', onAbort)

    commit()

    expect(shared[2]).toBe(0)
    expect(onAbort).toHaveBeenCalledOnce()
  })
})

test('data that was preloaded while a navigation waited for its failing guard is kept', async () => {
  const guard = createControlledPromise<void>()
  const beforeLoad = vi.fn().mockReturnValueOnce(guard)
  const loader = vi.fn(() => 'data')
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
    beforeLoad,
  })
  const page = new BaseRoute({
    getParentRoute: () => layout,
    path: '/page',
    loader,
    staleTime: Infinity,
    preloadStaleTime: Infinity,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, layout.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  const navigation = router.navigate({ to: '/layout/page' })
  await vi.waitFor(() => expect(beforeLoad).toHaveBeenCalledOnce())
  await router.preloadRoute({ to: '/layout/page' })
  expect(loader).toHaveBeenCalledOnce()

  guard.reject(new Error('denied'))
  await navigation
  expect(router.state.matches).toMatchObject([
    { status: 'success' },
    { status: 'error' },
    { status: 'pending' },
  ])

  await router.navigate({ to: '/' })
  await router.navigate({ to: '/layout/page' })
  expect(router.state.matches.at(-1)?.loaderData).toBe('data')
  expect(loader).toHaveBeenCalledOnce()
})

test('clearing the cache while a navigation publishes aborts what it cached', async () => {
  let signal: AbortSignal | undefined
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const other = new BaseRoute({ getParentRoute: () => root, path: '/other' })
  const preloaded = new BaseRoute({
    getParentRoute: () => root,
    path: '/preloaded',
    loader: ({ abortController }) => {
      signal = abortController.signal
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, other, preloaded]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  await router.preloadRoute({ to: '/preloaded' })
  router.subscribe('onLoad', () => router.clearCache())

  const navigation = router.navigate({ to: '/other' })
  expect(signal?.aborted).toBe(false)
  await navigation

  expect(signal?.aborted).toBe(true)
  expect(router.state.matches.at(-1)?.routeId).toBe(other.id)
})

test('an unrelated navigation retains a fresh preload flight and evicts an expired one', async () => {
  let freshSignal: AbortSignal | undefined
  let expiredSignal: AbortSignal | undefined
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const other = new BaseRoute({ getParentRoute: () => root, path: '/other' })
  const freshLoader = vi.fn(
    ({ abortController }: { abortController: AbortController }) => {
      freshSignal = abortController.signal
      return 'fresh data'
    },
  )
  const fresh = new BaseRoute({
    getParentRoute: () => root,
    path: '/fresh',
    loader: freshLoader,
    staleTime: Infinity,
    preloadStaleTime: Infinity,
    preloadGcTime: Infinity,
  })
  const expired = new BaseRoute({
    getParentRoute: () => root,
    path: '/expired',
    loader: ({ abortController }) => {
      expiredSignal = abortController.signal
      return 'expired data'
    },
    preloadGcTime: 0,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, other, fresh, expired]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  await router.preloadRoute({ to: '/fresh' })
  await router.preloadRoute({ to: '/expired' })
  expect(freshSignal?.aborted).toBe(false)
  expect(expiredSignal?.aborted).toBe(false)

  await router.navigate({ to: '/other' })

  expect(freshSignal?.aborted).toBe(false)
  expect(expiredSignal?.aborted).toBe(true)
  await router.navigate({ to: '/fresh' })
  expect(freshLoader).toHaveBeenCalledOnce()
  expect(router.state.matches.at(-1)?.loaderData).toBe('fresh data')
})

test('newer preloaded data ends the loader of the data that it replaces', async () => {
  const signals: Array<AbortSignal> = []
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    loader: ({ abortController }) => {
      signals.push(abortController.signal)
    },
    preloadStaleTime: 0,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()

  await router.preloadRoute({ to: '/page' })
  expect(signals.map((signal) => signal.aborted)).toEqual([false])
  await vi.waitFor(async () => {
    await router.preloadRoute({ to: '/page' })
    expect(signals).toHaveLength(2)
  })
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false])
})

test('an abort listener that loads other discarded data calls its loader again', async () => {
  let firstSignal: AbortSignal | undefined
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const first = new BaseRoute({
    getParentRoute: () => root,
    path: '/first',
    loader: ({ abortController }) => {
      firstSignal = abortController.signal
    },
  })
  const loader = vi.fn(() => loader.mock.calls.length)
  const second = new BaseRoute({
    getParentRoute: () => root,
    path: '/second',
    loader,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, first, second]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  await router.preloadRoute({ to: '/first' })
  await router.preloadRoute({ to: '/second' })
  expect(loader).toHaveBeenCalledOnce()

  let reloaded: ReturnType<typeof router.preloadRoute> | undefined
  firstSignal!.addEventListener('abort', () => {
    reloaded = router.preloadRoute({ to: '/second' })
  })
  router.clearCache()

  expect((await reloaded)?.at(-1)?.loaderData).toBe(2)
  expect(loader).toHaveBeenCalledTimes(2)
})
