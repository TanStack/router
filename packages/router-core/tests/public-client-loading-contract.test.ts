import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('public client loading contracts', () => {
  test('only asynchronous guards expose a live fetching phase, including to late readers', async () => {
    const gate = createControlledPromise<void>()
    const phases: Array<unknown> = []
    let wait = false
    const root = new BaseRootRoute({
      beforeLoad: () => {
        phases.push(router.state.matches[0]?.isFetching)
        return wait ? gate : undefined
      },
    })
    const router = createTestRouter({
      routeTree: root,
      history: createMemoryHistory(),
    })
    await router.load()
    await router.load()
    expect(phases).toEqual([undefined, false])

    wait = true
    const navigation = router.load()
    await vi.waitFor(() =>
      expect(router.state.matches[0]?.isFetching).toBe('beforeLoad'),
    )
    const loading = router.state.matches[0]!
    gate.resolve()
    await navigation
    expect(router.state.matches[0]?.isFetching).toBe(false)
    expect(loading.isFetching).toBe('beforeLoad')
  })

  test('a superseding guard failure cannot inherit a child refresh or rewrite earlier fetching snapshots', async () => {
    const refresh = createControlledPromise<string>()
    let fail = false
    const root = new BaseRootRoute({
      beforeLoad: () => {
        if (fail) {
          throw new Error('Access changed')
        }
      },
    })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      loader: vi.fn().mockReturnValueOnce('cached').mockReturnValue(refresh),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
    })
    await router.load()
    await router.invalidate()
    const refreshing = router.state.matches.at(-1)!
    expect(refreshing.isFetching).toBe('loader')
    fail = true
    await router.load()
    refresh.resolve('stale')
    expect(router.state.matches[0]?.status).toBe('error')
    expect(router.state.matches.map((match) => match.isFetching)).toEqual([
      false,
      false,
    ])
    expect(refreshing.isFetching).toBe('loader')
  })

  test('a foreground commit cannot restart settled background progress', async () => {
    // Vary the loader's completion across both sides of the foreground commit.
    for (let delay = 0; delay <= 16; delay++) {
      const head = createControlledPromise<void>()
      const started = createControlledPromise<void>()
      let count = 0
      const root = new BaseRootRoute({
        loader: async () => {
          for (let i = 0; i < delay; i++) {
            await Promise.resolve()
          }
          return ++count
        },
        head: async ({ loaderData }) => {
          if (loaderData === 2) {
            started.resolve()
            await head
          }
          return {}
        },
      })
      const router = createTestRouter({
        routeTree: root,
        history: createMemoryHistory(),
      })
      await router.load()
      await router.invalidate()
      await started
      try {
        expect(router.state.matches[0]?.isFetching).toBe(false)
      } finally {
        head.resolve()
      }
    }
  })

  test('a filtered invalidation sees a settled refresh while its head is still loading', async () => {
    const refresh = createControlledPromise<string>()
    const head = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    const loader = vi
      .fn()
      .mockReturnValueOnce('old')
      .mockReturnValueOnce(refresh)
      .mockReturnValue('latest')
    const root = new BaseRootRoute({
      staleTime: Infinity,
      loader,
      head: async ({ loaderData }) => {
        if (loaderData === 'refreshed' && started.status === 'pending') {
          started.resolve()
          await head
        }
        return {}
      },
    })
    const router = createTestRouter({
      routeTree: root,
      history: createMemoryHistory(),
    })
    await router.load()
    await router.invalidate()
    refresh.resolve('refreshed')
    await started
    try {
      expect(router.state.matches[0]?.isFetching).toBe(false)
      await router.invalidate({
        sync: true,
        filter: (match) => !match.isFetching,
      })
      expect(router.state.matches[0]?.loaderData).toBe('latest')
    } finally {
      head.resolve()
    }
  })

  test('filtered invalidation can refresh a route whose background work was superseded by a pending page', async () => {
    const refresh = createControlledPromise<string>()
    const next = createControlledPromise<void>()
    const onStay = vi.fn()
    const onLeave = vi.fn()
    const root = new BaseRootRoute()
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/a',
      onStay,
      onLeave,
      staleTime: Infinity,
      shouldReload: vi.fn().mockReturnValueOnce(true),
      loader: vi
        .fn()
        .mockReturnValueOnce('cached')
        .mockReturnValueOnce(refresh)
        .mockReturnValue('fresh'),
    })
    const other = new BaseRoute({
      getParentRoute: () => root,
      path: '/b',
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => null,
      loader: () => next,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page, other]),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    await router.load()
    await router.load()
    const loading = router.state.matches.at(-1)!
    expect(loading.isFetching).toBe('loader')
    expect(onStay).toHaveBeenCalledWith(
      expect.objectContaining({ isFetching: 'loader' }),
    )
    const navigation = router.navigate({ to: '/b' })
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.routeId).toBe(other.id),
    )
    const invalidation = router.invalidate({
      filter: (match) => match.routeId === page.id && !match.isFetching,
    })
    next.resolve()
    await Promise.all([navigation, invalidation])
    expect(onLeave).toHaveBeenCalledWith(
      expect.objectContaining({ isFetching: false }),
    )
    refresh.resolve('stale')
    await router.navigate({ to: '/a' })
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.loaderData).toBe('fresh'),
    )
    expect(loading.isFetching).toBe('loader')
  })

  test.each([false, true])(
    'a navigation from an abort listener wins over the load that aborted (sync: %s)',
    async (sync) => {
      let replacement: Promise<void> | undefined
      let signal: AbortSignal | undefined
      const root = new BaseRootRoute({})
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        beforeLoad: vi.fn().mockImplementationOnce(({ abortController }) => {
          abortController.signal.addEventListener('abort', () => {
            replacement = router.navigate({ to: '/other' })
          })
        }),
        loader: ({ abortController }) => {
          signal = abortController.signal
          return new Promise(() => {})
        },
      })
      const other = new BaseRoute({
        getParentRoute: () => root,
        path: '/other',
      })
      const router = createTestRouter({
        routeTree: root.addChildren([page, other]),
        history: createMemoryHistory({ initialEntries: ['/page'] }),
      })
      const initial = router.load()
      await vi.waitFor(() => expect(signal).toBeDefined())

      const second = router.load({ sync })
      expect(replacement).toBeDefined()
      expect(router.state.location.pathname).toBe('/other')
      await Promise.all([initial, second, replacement])

      expect(router.state.location.pathname).toBe('/other')
      expect(router.state.matches.at(-1)?.routeId).toBe(other.id)
      // Nothing needs the loader that the second load could have joined.
      expect(signal?.aborted).toBe(true)
    },
  )

  test('a load that is replaced before it starts calls no route hooks', async () => {
    const context = vi.fn(() => ({}))
    const beforeLoad = vi.fn()
    const root = new BaseRootRoute({ context, beforeLoad })
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({ getParentRoute: () => root, path: '/page' })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory(),
    })

    await Promise.all([router.load(), router.navigate({ to: '/page' })])

    expect(router.state.matches.at(-1)?.routeId).toBe(page.id)
    expect(context).toHaveBeenCalledOnce()
    expect(beforeLoad).toHaveBeenCalledOnce()
  })

  test('a finished background refresh of a replaced navigation is not reused', async () => {
    let loads = 0
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader: () => ++loads,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory(),
    })
    const loaded = () => router.state.matches.at(-1)?.loaderData
    // The browser updates the page once it has captured the old one.
    const captured = createControlledPromise<void>()
    const browser = document as any
    browser.startViewTransition = (update: () => Promise<void>) => ({
      updateCallbackDone: captured.then(update),
    })
    try {
      await router.load()
      await router.navigate({ to: '/page' })
      await router.navigate({ to: '/' })

      const replaced = router.navigate({ to: '/page', viewTransition: true })
      await vi.waitFor(() => expect(loads).toBe(2))
      await router.navigate({ to: '/' })
      captured.resolve()
      await replaced

      await router.navigate({ to: '/page' })
      await vi.waitFor(() => expect(loaded()).toBe(3))
    } finally {
      delete browser.startViewTransition
    }
  })

  test('a page whose component has to be prepared shows its refreshed data', async () => {
    const loader = vi
      .fn()
      .mockReturnValueOnce('first')
      .mockReturnValue('second')
    const root = new BaseRootRoute({})
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      loader,
      component: Object.assign(() => null, { preload: async () => {} }),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
    })
    await router.load()
    await router.load()
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.loaderData).toBe('second'),
    )
  })

  test('a page stays stale when a preload and the navigation to it share a loader', async () => {
    vi.useFakeTimers()
    const refresh = createControlledPromise<string>()
    const loader = vi
      .fn()
      .mockReturnValueOnce('first')
      .mockReturnValueOnce(refresh)
      .mockReturnValue('third')
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader,
      staleTime: 0,
      preloadStaleTime: 30_000,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })
    const loaded = () => router.state.matches.at(-1)?.loaderData
    await router.load()
    await router.navigate({ to: '/' })

    // The cached data is too old for a preload as well.
    vi.advanceTimersByTime(30_000)
    const preload = router.preloadRoute({ to: '/page' })
    await router.navigate({ to: '/page' })
    expect(loaded()).toBe('first')
    refresh.resolve('second')
    await preload
    await vi.advanceTimersByTimeAsync(0)
    expect(loaded()).toBe('second')
    expect(loader).toHaveBeenCalledTimes(2)

    // The page was visited, so preloadStaleTime no longer applies to it.
    await router.navigate({ to: '/' })
    await router.navigate({ to: '/page' })
    await vi.advanceTimersByTimeAsync(0)
    expect(loaded()).toBe('third')
  })

  test('a replacement started by an abort listener can still adopt the first loader', async () => {
    const gate = createControlledPromise<string>()
    const loader = vi.fn(() => gate)
    let replacement: Promise<void> | undefined
    const root = new BaseRootRoute({
      beforeLoad: vi.fn().mockImplementationOnce(({ abortController }) => {
        abortController.signal.addEventListener(
          'abort',
          () => {
            replacement = router.load()
          },
          { once: true },
        )
      }),
      loader,
    })
    const router = createTestRouter({
      routeTree: root,
      history: createMemoryHistory(),
    })
    const initial = router.load()
    await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())
    const second = router.load()
    expect(replacement).toBeDefined()
    gate.resolve('ready')
    await Promise.all([initial, second, replacement])
    expect(router.state.matches[0]?.loaderData).toBe('ready')
    expect(loader).toHaveBeenCalledOnce()
  })

  test('a redirect target joins a loader that the redirecting load still runs', async () => {
    const data = createControlledPromise<string>()
    const signals: Array<AbortSignal> = []
    const loader = vi.fn(
      ({ abortController }: { abortController: AbortController }) => {
        signals.push(abortController.signal)
        return data
      },
    )
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/app',
      loader,
    })
    const oldPage = new BaseRoute({
      getParentRoute: () => layout,
      path: '/old',
      loader: () => {
        throw redirect({ to: '/app/new' })
      },
    })
    const newPage = new BaseRoute({
      getParentRoute: () => layout,
      path: '/new',
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([oldPage, newPage])]),
      history: createMemoryHistory({ initialEntries: ['/app/old'] }),
    })
    const initial = router.load()
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/new'),
    )
    data.resolve('ready')
    await initial
    expect(router.state.matches).toMatchObject([
      {},
      { status: 'success', loaderData: 'ready' },
      { routeId: newPage.id },
    ])
    expect(loader).toHaveBeenCalledOnce()
    expect(signals[0]!.aborted).toBe(false)
  })

  test('a visited page is no longer a preload, also when its refresh fails', async () => {
    const loader = vi
      .fn()
      .mockReturnValueOnce('first')
      .mockRejectedValue(new Error('offline'))
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader,
      preloadStaleTime: 0,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()
    await router.preloadRoute({ to: '/page' })
    await router.navigate({ to: '/page' })
    expect(router.state.matches.at(-1)).toMatchObject({
      loaderData: 'first',
      preload: false,
    })
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.status).toBe('error'),
    )
    expect(router.state.matches.at(-1)?.preload).toBe(false)
  })

  test('an invalidation is over after the next load, also for routes without a loader', async () => {
    const root = new BaseRootRoute({})
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      loader: () => 'data',
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
    })
    await router.load()
    await router.invalidate({ sync: true })
    expect(router.state.matches.map((match) => match.invalid)).toEqual([
      false,
      false,
    ])
  })

  test.each([
    [
      'a failed loader retried by invalidate()',
      'error',
      (router: { invalidate: () => Promise<void> }) => router.invalidate(),
    ],
    [
      'a failed loader retried by load()',
      'error',
      (router: { load: () => Promise<void> }) => router.load(),
    ],
    [
      'fresh data reloaded with forcePending',
      'success',
      (router: {
        invalidate: (opts: { forcePending: boolean }) => Promise<void>
      }) => router.invalidate({ forcePending: true }),
    ],
  ] as const)(
    'pending UI does not wait for pendingMs: %s',
    async (_name, status, reload) => {
      const data = createControlledPromise<string>()
      const loader = vi
        .fn<() => unknown>()
        .mockImplementationOnce(() => {
          if (status === 'error') {
            throw new Error('offline')
          }
          return 'first'
        })
        .mockReturnValue(data)
      const root = new BaseRootRoute({})
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/',
        loader,
        errorComponent: () => null,
        pendingComponent: () => null,
        pendingMinMs: 0,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([page]),
        history: createMemoryHistory(),
      })
      await router.load()
      expect(router.state.matches[1]!.status).toBe(status)

      const done = reload(router)
      await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
      expect(router.state.matches[1]!.status).toBe('pending')

      data.resolve('ready')
      await done
      expect(router.state.matches[1]).toMatchObject({
        status: 'success',
        loaderData: 'ready',
      })
    },
  )

  test('blocking loading is observable through match isFetching', async () => {
    const loaderGate = createControlledPromise<string>()
    const loader = vi.fn(() => loaderGate)
    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
      pendingMs: 0,
      pendingComponent: () => null,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([indexRoute, targetRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    await router.load()
    const navigation = router.navigate({ to: '/target' })

    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(1))
    await vi.waitFor(() =>
      expect(
        router.state.matches.find((match) => match.routeId === targetRoute.id),
      ).toMatchObject({ status: 'pending', isFetching: 'loader' }),
    )

    loaderGate.resolve('target data')
    await navigation

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: targetRoute.id,
      status: 'success',
      isFetching: false,
      loaderData: 'target data',
    })
  })

  test('a successor retains committed UI until its pending context is ready', async () => {
    const initialPublished = createControlledPromise<void>()
    const initialRenderAck = createControlledPromise<boolean>()
    const successorStarted = createControlledPromise<void>()
    const successorLoader = createControlledPromise<string>()
    const rootRoute = new BaseRootRoute({})
    const initialRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const successorRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/successor',
      context: () => ({ destinationContext: 'ready' }),
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => null,
      loader: () => {
        successorStarted.resolve()
        return successorLoader
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([initialRoute, successorRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    const startTransition = router.startTransition
    let waitForInitialRender = true
    router.startTransition = (fn, expected) => {
      fn()
      if (
        waitForInitialRender &&
        expected?.at(-1)?.routeId === initialRoute.id &&
        expected.at(-1)?.status === 'success'
      ) {
        waitForInitialRender = false
        initialPublished.resolve()
        return initialRenderAck
      }
      return Promise.resolve(true)
    }

    const initialLoad = router.load()
    let navigation: Promise<void> | undefined
    try {
      await initialPublished
      expect(router._committed.at(-1)?.routeId).toBe(initialRoute.id)
      expect(router.state.resolvedLocation).toBeUndefined()
      expect(initialRenderAck.status).toBe('pending')

      navigation = router.navigate({ to: '/successor' })
      await successorStarted
      // Pending UI appears in a task of its own.
      await new Promise<void>((resolve) => setTimeout(resolve, 0))

      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: successorRoute.id,
        status: 'pending',
        context: { destinationContext: 'ready' },
      })

      successorLoader.resolve('successor data')
      initialRenderAck.resolve(true)
      await Promise.all([initialLoad, navigation])
    } finally {
      successorLoader.resolve('successor data')
      initialRenderAck.resolve(true)
      await Promise.allSettled([initialLoad, navigation])
      router.startTransition = startTransition
    }
  })

  test('background loading is observable while retaining committed data', async () => {
    const reloadGate = createControlledPromise<{ generation: number }>()
    let loaderCalls = 0
    const loader = vi.fn(() =>
      ++loaderCalls === 1 ? { generation: 1 } : reloadGate,
    )
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    const invalidation = router.invalidate()
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))

    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
      isFetching: 'loader',
      loaderData: { generation: 1 },
    })

    reloadGate.resolve({ generation: 2 })
    await invalidation
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)).toMatchObject({
        status: 'success',
        isFetching: false,
        loaderData: { generation: 2 },
      }),
    )
  })

  test.each([undefined, () => ({ ready: true })])(
    'a successor keeps a pending background reload with guard %s',
    async (beforeLoad) => {
      const backgroundResult = createControlledPromise<string>()
      const successorPlanned = createControlledPromise<void>()
      let loaderCalls = 0
      let backgroundSignal: AbortSignal | undefined
      const loader = vi.fn(({ abortController }) => {
        loaderCalls++
        if (loaderCalls === 1) {
          return 'cached data'
        }
        if (loaderCalls === 2) {
          backgroundSignal = abortController.signal
          return backgroundResult
        }
        return 'restarted'
      })
      const rootRoute = new BaseRootRoute({})
      const pageRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/page',
        beforeLoad,
        validateSearch: (search: Record<string, unknown>) => ({
          phase: String(search.phase ?? 'initial'),
        }),
        shouldReload: ({ location }) => {
          const phase = (location.search as { phase: string }).phase
          if (phase === 'successor') {
            successorPlanned.resolve()
          }
          return phase === 'reload' ? true : undefined
        },
        staleTime: Infinity,
        loader: {
          staleReloadMode: 'background',
          handler: loader,
        },
      })
      const router = createTestRouter({
        routeTree: rootRoute.addChildren([pageRoute]),
        history: createMemoryHistory({
          initialEntries: ['/page?phase=initial'],
        }),
      })

      await router.load()
      await router.navigate({
        to: '/page',
        search: { phase: 'reload' },
      })
      await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))

      const successor = router.navigate({
        to: '/page',
        search: { phase: 'successor' },
      })
      await successorPlanned
      backgroundResult.resolve('updated data')
      await successor

      await vi.waitFor(() => {
        expect(router.state.matches.at(-1)?.loaderData).toBe('updated data')
      })
      expect(loader).toHaveBeenCalledTimes(2)
      expect(backgroundSignal?.aborted).toBe(false)
    },
  )

  test('a background loader can fulfill after aborting its controller', async () => {
    let loaderCalls = 0
    const loader = vi.fn(({ abortController }) => {
      loaderCalls++
      if (loaderCalls === 1) {
        return { generation: 1 }
      }
      abortController.abort()
      return { generation: 2 }
    })
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    await router.invalidate()

    expect(loader).toHaveBeenCalledTimes(2)
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: pageRoute.id,
        status: 'success',
        isFetching: false,
        loaderData: { generation: 2 },
      }),
    )
    expect(router.state.status).toBe('idle')
  })

  test('a current loader can fulfill after aborting its controller', async () => {
    const loader = vi.fn(({ abortController }) => {
      abortController.abort()
      return 'accepted data'
    })
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    await router.load()

    expect(loader).toHaveBeenCalledTimes(1)
    expect(router.state.status).toBe('idle')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: pageRoute.id,
      status: 'success',
      loaderData: 'accepted data',
    })
  })

  test('background redirects use the navigation redirect limit', async () => {
    let loaderCalls = 0
    const loader = vi.fn(() => {
      loaderCalls++
      if (loaderCalls === 1) {
        return 'initial data'
      }
      if (loaderCalls < 30) {
        throw redirect({ to: '/page' })
      }
      return 'redirect limit was bypassed'
    })
    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      shouldReload: true,
      loader,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    await router.load()
    await router.invalidate()

    await vi.waitFor(() =>
      expect(
        router.state.matches.find((match) => match.status !== 'success'),
      ).toMatchObject({
        routeId: pageRoute.id,
        status: 'error',
        error: expect.objectContaining({ message: 'Too many redirects' }),
      }),
    )
    expect(loader).toHaveBeenCalledTimes(22)
  })

  test('a blocking child observes the fresh semantic parent generation', async () => {
    const parentReload = createControlledPromise<{ revision: number }>()
    let parentCalls = 0
    const parentLoader = vi.fn(() =>
      ++parentCalls === 1 ? { revision: 1 } : parentReload,
    )
    const childLoader = vi.fn(async ({ parentMatchPromise }) => {
      const parent = await parentMatchPromise
      return {
        parentRevision: (parent.loaderData as { revision: number }).revision,
      }
    })

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      staleTime: Infinity,
      shouldReload: true,
      loader: parentLoader,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: {
        staleReloadMode: 'blocking',
        handler: childLoader,
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent'] }),
    })

    await router.load()

    let settled = false
    const navigation = router.navigate({ to: '/parent/child' }).then(() => {
      settled = true
    })
    await vi.waitFor(() => expect(parentLoader).toHaveBeenCalledTimes(2))

    expect(parentReload.status).toBe('pending')
    expect(settled).toBe(false)

    parentReload.resolve({ revision: 2 })
    await navigation

    await vi.waitFor(() =>
      expect(
        router.state.matches.find((match) => match.routeId === parentRoute.id),
      ).toMatchObject({ loaderData: { revision: 2 } }),
    )
    expect(
      router.state.matches.find((match) => match.routeId === childRoute.id),
    ).toMatchObject({ loaderData: { parentRevision: 2 } })
  })

  test('a hidden background descendant failure cannot replace an ancestor failure', async () => {
    const childStarted = createControlledPromise<void>()
    const parentError = new Error('parent failed')
    const childError = new Error('child failed')
    let parentLoads = 0
    let childLoads = 0

    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: {
        staleReloadMode: 'blocking',
        handler: async () => {
          if (++parentLoads === 1) {
            return 'parent data'
          }
          await childStarted
          throw parentError
        },
      },
      errorComponent: () => null,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: () => {
        if (++childLoads === 1) {
          return 'child data'
        }
        childStarted.resolve()
        throw childError
      },
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
    })

    await router.load()
    await router.invalidate()

    expect(router.state.matches.map((match) => match.routeId)).toEqual([
      rootRoute.id,
      parentRoute.id,
      childRoute.id,
    ])
    expect(
      router.state.matches.find((match) => match.routeId === parentRoute.id),
    ).toMatchObject({ status: 'error', error: parentError })
    expect(
      router.state.matches.find((match) => match.routeId === childRoute.id),
    ).toMatchObject({
      status: 'success',
      error: undefined,
      isFetching: false,
      loaderData: 'child data',
    })
    expect(
      router.state.matches.some((match) => match.error === childError),
    ).toBe(false)
  })

  test('background projection stays private until its lane wins publication', async () => {
    const reloadGate = createControlledPromise<{ title: string }>()
    const headGate = createControlledPromise<void>()
    const freshHeadStarted = createControlledPromise<void>()
    let loaderCalls = 0
    let allowReload = true
    const loader = vi.fn(() =>
      ++loaderCalls === 1 ? { title: 'old' } : reloadGate,
    )
    const head = vi.fn(async ({ loaderData }) => {
      if (loaderData?.title === 'fresh') {
        freshHeadStarted.resolve()
        await headGate
      }
      return { meta: [{ title: loaderData?.title }] }
    })

    const rootRoute = new BaseRootRoute({})
    const pageRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/page',
      staleTime: Infinity,
      shouldReload: () => allowReload,
      loader,
      head,
    })
    const otherRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([pageRoute, otherRoute]),
      history: createMemoryHistory({ initialEntries: ['/page'] }),
    })

    allowReload = false
    await router.load()
    expect(router.state.matches.at(-1)).toMatchObject({
      loaderData: { title: 'old' },
      meta: [{ title: 'old' }],
    })

    allowReload = true
    const reload = router.load()
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
    reloadGate.resolve({ title: 'fresh' })
    await freshHeadStarted

    expect(router.state.matches.at(-1)).toMatchObject({
      loaderData: { title: 'old' },
      meta: [{ title: 'old' }],
    })

    await router.navigate({ to: '/other' })
    allowReload = false
    headGate.resolve()
    await reload
    await Promise.resolve()

    await router.navigate({ to: '/page' })
    expect(router.state.matches.at(-1)).toMatchObject({
      loaderData: { title: 'old' },
      meta: [{ title: 'old' }],
      isFetching: false,
    })
  })

  test('redirect depth bookkeeping is cleared after a redirect chain settles', async () => {
    const hopBeforeLoad = vi.fn(({ params }) => {
      const hop = Number(params.hop)
      if (hop < 20) {
        throw redirect({
          to: '/hop/$hop',
          params: { hop: String(hop + 1) },
        } as any)
      }
    })
    const rootRoute = new BaseRootRoute({})
    const hopRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/hop/$hop',
      beforeLoad: hopBeforeLoad,
    })
    const againRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/again',
      beforeLoad: () => {
        throw redirect({ to: '/final' })
      },
    })
    const finalRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/final',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([hopRoute, againRoute, finalRoute]),
      history: createMemoryHistory({ initialEntries: ['/hop/0'] }),
    })

    await router.load()
    expect(router.state.location.pathname).toBe('/hop/20')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: hopRoute.id,
      status: 'success',
    })

    await router.navigate({ to: '/again' })
    expect(router.state.location.pathname).toBe('/final')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: finalRoute.id,
      status: 'success',
    })
    expect(router.state.status).toBe('idle')
  })

  test('a redirect is not blocked by an abort-ignoring sibling loader', async () => {
    const rootRoute = new BaseRootRoute({})
    const indexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/source',
      loader: () => new Promise(() => {}),
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      loader: () => {
        throw redirect({ to: '/target' })
      },
    })
    const targetRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/target',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        indexRoute,
        parentRoute.addChildren([childRoute]),
        targetRoute,
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    await router.load()
    await router.navigate({ to: '/source/child' })

    expect(router.state.location.pathname).toBe('/target')
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: targetRoute.id,
      status: 'success',
    })
  })
})
