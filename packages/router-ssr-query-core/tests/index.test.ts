import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupCoreRouterSsrQueryIntegration } from '../src'
import type { QueryCache } from '@tanstack/query-core'

type TestRouter = {
  isServer: boolean
  options: {
    dehydrate?: () => unknown | Promise<unknown>
    hydrate?: (dehydrated: any) => unknown | Promise<unknown>
  }
  serverSsr?: {
    onRenderFinished: (listener: () => void) => void
    onCleanup: (listener: () => void) => void
  }
  serverSsrLifecycle?: {
    onServerSsrAttach: Array<
      (serverSsr: NonNullable<TestRouter['serverSsr']>) => void
    >
  }
}

function createServerRouter() {
  const renderFinishedListeners = new Array<() => void>()
  const cleanupListeners = new Array<() => void>()
  let cleanedUp = false
  const serverSsr = {
    onRenderFinished: (listener: () => void) => {
      if (!cleanedUp) {
        renderFinishedListeners.push(listener)
      }
    },
    onCleanup: (listener: () => void) => {
      if (!cleanedUp) {
        cleanupListeners.push(listener)
      }
    },
  }
  const router: TestRouter = {
    isServer: true,
    options: {},
  }

  return {
    router,
    attachServerSsr() {
      router.serverSsr = serverSsr
      router.serverSsrLifecycle?.onServerSsrAttach.forEach((listener) => {
        listener(serverSsr)
      })
    },
    finishRender() {
      if (!cleanedUp) {
        renderFinishedListeners.splice(0).forEach((listener) => listener())
      }
    },
    triggerCleanup() {
      if (cleanedUp) {
        return
      }
      cleanedUp = true
      cleanupListeners.splice(0).forEach((listener) => listener())
      renderFinishedListeners.length = 0
      router.serverSsr = undefined
    },
  }
}

async function readStream<T>(stream: ReadableStream<T>): Promise<Array<T>> {
  const reader = stream.getReader()
  const chunks = new Array<T>()

  while (true) {
    const result = await reader.read()
    if (result.done) {
      return chunks
    }
    chunks.push(result.value)
  }
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function createDehydratedQueryState(data: string) {
  return {
    data,
    dataUpdateCount: 1,
    dataUpdatedAt: 1,
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    fetchStatus: 'idle' as const,
    isInvalidated: false,
    status: 'success' as const,
  }
}

const trackedQueryClients = new Set<QueryClient>()
function track<T extends QueryClient>(client: T): T {
  trackedQueryClients.add(client)
  return client
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const client of trackedQueryClients) {
    client.clear()
  }
  trackedQueryClients.clear()
})

describe('setupCoreRouterSsrQueryIntegration', () => {
  it('uses custom dehydration options for initial and streamed queries', async () => {
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          dehydrate: { shouldDehydrateQuery: () => false },
        },
      }),
    )
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      dehydrateOptions: {
        serializeData: (data) => `${data}-serialized`,
        shouldDehydrateQuery: (query) =>
          !String(query.queryKey[0]).startsWith('skip'),
      },
    })
    attachServerSsr()
    queryClient.setQueryData(['include'], 'initial')
    queryClient.setQueryData(['skip'], 'ignored')

    const dehydrated = (await router.options.dehydrate?.()) as {
      query: {
        initial?: Array<{
          queryKey: Array<unknown>
          state: { data: unknown }
        }>
        stream: ReadableStream<
          Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        >
      }
    }

    expect(dehydrated.query.initial).toMatchObject([
      { queryKey: ['include'], state: { data: 'initial-serialized' } },
    ])

    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    const includedDeferred = createDeferred<string>()
    const skippedDeferred = createDeferred<string>()
    const included = queryClient.fetchQuery({
      queryKey: ['streamed'],
      queryFn: () => includedDeferred.promise,
    })
    const skipped = queryClient.fetchQuery({
      queryKey: ['skip-streamed'],
      queryFn: () => skippedDeferred.promise,
    })

    includedDeferred.resolve('next')
    skippedDeferred.resolve('ignored')
    await Promise.all([included, skipped])
    finishRender()

    expect(await streamedQueriesPromise).toMatchObject([
      [{ queryKey: ['streamed'], state: { data: 'next-serialized' } }],
    ])
    triggerCleanup()
  })

  it('dehydrates pending queries by default', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()
    const queryStarted = createDeferred<void>()
    const queryData = createDeferred<string>()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const pendingQuery = queryClient.fetchQuery({
      queryKey: ['pending'],
      queryFn: () => {
        queryStarted.resolve()
        return queryData.promise
      },
    })
    await queryStarted.promise

    const dehydrated = (await router.options.dehydrate?.()) as {
      query: {
        initial: Array<{
          promise?: Promise<unknown>
          queryKey: Array<unknown>
          state: { status: string }
        }>
        stream: ReadableStream<Array<unknown>>
      }
    }

    expect(dehydrated.query.initial).toMatchObject([
      { queryKey: ['pending'], state: { status: 'pending' } },
    ])
    expect(dehydrated.query.initial[0]?.promise).toBeInstanceOf(Promise)

    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    queryData.resolve('data')
    await pendingQuery
    finishRender()

    expect(await streamedQueriesPromise).toEqual([])
    triggerCleanup()
  })

  it('uses custom hydration options for initial and streamed queries', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue([
          {
            queryHash: '["streamed"]',
            queryKey: ['streamed'],
            state: createDehydratedQueryState('stream'),
          },
          {
            queryHash: '["streamed-batch"]',
            queryKey: ['streamed-batch'],
            state: createDehydratedQueryState('batch'),
          },
        ])
        controller.close()
      },
    })

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      hydrateOptions: {
        defaultOptions: {
          deserializeData: (data) => `${String(data)}-hydrated`,
        },
      },
    })
    await router.options.hydrate?.({
      query: {
        initial: [
          {
            queryHash: '["initial"]',
            queryKey: ['initial'],
            state: createDehydratedQueryState('initial'),
          },
        ],
        stream,
      },
    })
    await Promise.resolve()
    await Promise.resolve()

    expect(queryClient.getQueryData(['initial'])).toBe('initial-hydrated')
    expect(queryClient.getQueryData(['streamed'])).toBe('stream-hydrated')
    expect(queryClient.getQueryData(['streamed-batch'])).toBe('batch-hydrated')
    expect(stream.locked).toBe(false)
  })

  it('releases a failed query stream reader', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const error = new Error('stream failed')
    const stream = new ReadableStream<Array<never>>({
      start(controller) {
        controller.error(error)
      },
    })
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    await router.options.hydrate?.({ query: { stream } })
    await vi.waitFor(() => {
      expect(stream.locked).toBe(false)
    })

    expect(consoleError).toHaveBeenCalledWith(
      'Error reading query stream:',
      error,
    )
  })

  it('cancels the query stream when hydration fails', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const error = new Error('hydration failed')
    const cancel = vi.fn(() => new Promise<void>(() => {}))
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue([
          {
            queryHash: '["streamed"]',
            queryKey: ['streamed'],
            state: createDehydratedQueryState('stream'),
          },
        ])
      },
      cancel,
    })
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      hydrateOptions: {
        defaultOptions: {
          deserializeData: () => {
            throw error
          },
        },
      },
    })
    await router.options.hydrate?.({ query: { stream } })
    await vi.waitFor(() => {
      expect(cancel).toHaveBeenCalledWith(error)
      expect(stream.locked).toBe(false)
    })

    expect(consoleError).toHaveBeenCalledWith(
      'Error reading query stream:',
      error,
    )
  })

  it('cancels the query stream when initial hydration fails', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const error = new Error('initial hydration failed')
    const cancel = vi.fn(() => new Promise<void>(() => {}))
    const stream = new ReadableStream({ cancel })

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      hydrateOptions: {
        defaultOptions: {
          deserializeData: () => {
            throw error
          },
        },
      },
    })
    await expect(
      router.options.hydrate?.({
        query: {
          initial: [
            {
              queryHash: '["initial"]',
              queryKey: ['initial'],
              state: createDehydratedQueryState('initial'),
            },
          ],
          stream,
        },
      }),
    ).rejects.toBe(error)

    expect(cancel).toHaveBeenCalledWith(error)
    expect(stream.locked).toBe(false)
  })

  it('subscribes after initial dehydration and releases after rendering', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)

    attachServerSsr()
    const dehydrated = (await router.options.dehydrate?.()) as {
      query: { stream: ReadableStream<Array<unknown>> }
    }
    expect(queryClient.getQueryCache().hasListeners()).toBe(true)

    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    finishRender()
    expect(await streamedQueriesPromise).toEqual([])
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)
    triggerCleanup()
  })

  it('does not read or dehydrate mutations during initial dehydration', async () => {
    const shouldDehydrateMutation = vi.fn(() => true)
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          dehydrate: { shouldDehydrateMutation },
        },
      }),
    )
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()
    const getAllMutations = vi.spyOn(queryClient.getMutationCache(), 'getAll')

    queryClient.getMutationCache().build(
      queryClient,
      { mutationKey: ['paused'] },
      {
        context: undefined,
        data: undefined,
        error: null,
        failureCount: 0,
        failureReason: null,
        isPaused: true,
        status: 'pending',
        variables: undefined,
        submittedAt: 1,
      },
    )
    queryClient.setQueryData(['query'], 'data')
    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()

    const dehydrated = (await router.options.dehydrate?.()) as {
      query: {
        initial: Array<{ queryKey: Array<unknown> }>
        stream: ReadableStream<Array<unknown>>
      }
    }
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    finishRender()

    expect(dehydrated.query.initial).toMatchObject([{ queryKey: ['query'] }])
    expect(getAllMutations).not.toHaveBeenCalled()
    expect(shouldDehydrateMutation).not.toHaveBeenCalled()
    expect(await streamedQueriesPromise).toEqual([])
    triggerCleanup()
  })

  it('returns no query data when cleanup occurs during dehydration', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const deferred = createDeferred<void>()
    const subscribe = vi.spyOn(queryClient.getQueryCache(), 'subscribe')

    router.options.dehydrate = async () => {
      await deferred.promise
      queryClient.setQueryData(['late'], 'data')
      return { original: true }
    }
    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()

    const dehydrating = router.options.dehydrate?.()
    triggerCleanup()
    deferred.resolve()

    await expect(dehydrating).resolves.toBeUndefined()
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(subscribe).toHaveBeenCalledTimes(1)
  })

  it('batches same-turn query settlements without scanning the cache', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const dehydrated = (await router.options.dehydrate?.()) as {
      query: {
        stream: ReadableStream<
          Array<{ queryHash: string; queryKey: Array<unknown> }>
        >
      }
    }
    const getAll = vi.spyOn(queryClient.getQueryCache(), 'getAll')
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    const firstDeferred = createDeferred<string>()
    const secondDeferred = createDeferred<string>()
    const laterDeferred = createDeferred<string>()

    const first = queryClient.fetchQuery({
      queryKey: ['first'],
      queryFn: () => firstDeferred.promise,
    })
    const second = queryClient.fetchQuery({
      queryKey: ['second'],
      queryFn: () => secondDeferred.promise,
    })
    firstDeferred.resolve('first-data')
    secondDeferred.resolve('second-data')
    await Promise.all([first, second])
    await new Promise((resolve) => setTimeout(resolve, 0))

    const later = queryClient.fetchQuery({
      queryKey: ['later'],
      queryFn: () => laterDeferred.promise,
    })
    laterDeferred.resolve('later-data')
    await later
    finishRender()

    expect(getAll).not.toHaveBeenCalled()
    expect(await streamedQueriesPromise).toMatchObject([
      [{ queryKey: ['first'] }, { queryKey: ['second'] }],
      [{ queryKey: ['later'] }],
    ])
    triggerCleanup()
  })

  it('snapshots QueryClient dehydration defaults after Router dehydration', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    queryClient.setDefaultOptions({
      ...queryClient.getDefaultOptions(),
      dehydrate: {
        ...queryClient.getDefaultOptions().dehydrate,
        serializeData: (data) => `${data}-current`,
      },
    })
    queryClient.setQueryData(['initial'], 'initial')

    const dehydrated = (await router.options.dehydrate?.()) as {
      query: {
        initial: Array<{ state: { data: unknown } }>
        stream: ReadableStream<Array<{ state: { data: unknown } }>>
      }
    }
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    queryClient.setDefaultOptions({
      ...queryClient.getDefaultOptions(),
      dehydrate: {
        ...queryClient.getDefaultOptions().dehydrate,
        serializeData: (data) => `${data}-later`,
      },
    })
    await queryClient.fetchQuery({
      queryKey: ['streamed'],
      queryFn: () => 'streamed',
    })
    finishRender()

    expect(dehydrated.query.initial[0]?.state.data).toBe('initial-current')
    expect((await streamedQueriesPromise)[0]?.[0]?.state.data).toBe(
      'streamed-current',
    )
    triggerCleanup()
  })

  it('errors and unsubscribes when streamed serialization throws', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()
    const error = new Error('serialize failed')

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      dehydrateOptions: {
        serializeData: () => {
          throw error
        },
      },
    })
    attachServerSsr()
    const dehydrated = (await router.options.dehydrate?.()) as {
      query: { stream: ReadableStream<Array<unknown>> }
    }
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    await queryClient.fetchQuery({
      queryKey: ['throws'],
      queryFn: () => 'data',
    })
    finishRender()

    await expect(streamedQueriesPromise).rejects.toBe(error)
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)
    triggerCleanup()
  })

  it('closes the stream and aborts an in-flight render query on cleanup', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const queryStarted = createDeferred<void>()
    let aborted = false
    const queryCache = queryClient.getQueryCache()
    const originalSubscribe = queryCache.subscribe.bind(queryCache)
    let wrappedStreamListener = false
    const onStreamUnsubscribe = vi.fn()
    vi.spyOn(queryCache, 'subscribe').mockImplementation((listener) => {
      const unsubscribe = originalSubscribe(listener)
      if (!wrappedStreamListener) {
        wrappedStreamListener = true
        return () => {
          onStreamUnsubscribe()
          unsubscribe()
        }
      }
      return unsubscribe
    })

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const dehydrated = (await router.options.dehydrate?.()) as {
      query: { stream: ReadableStream<Array<unknown>> }
    }
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    const query = queryClient.fetchQuery({
      queryKey: ['in-flight'],
      queryFn: ({ signal }) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
          queryStarted.resolve()
        }),
    })
    query.catch(() => {})
    await queryStarted.promise
    triggerCleanup()

    expect(await streamedQueriesPromise).toEqual([])
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(onStreamUnsubscribe).toHaveBeenCalledTimes(1)
    expect(aborted).toBe(true)
  })

  it('clears the QueryClient when the stream is already cancelled', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const queryCache = queryClient.getQueryCache()
    const originalSubscribe = queryCache.subscribe.bind(queryCache)
    let wrappedStreamListener = false
    const onStreamUnsubscribe = vi.fn()
    vi.spyOn(queryCache, 'subscribe').mockImplementation((listener) => {
      const unsubscribe = originalSubscribe(listener)
      if (!wrappedStreamListener) {
        wrappedStreamListener = true
        return () => {
          onStreamUnsubscribe()
          unsubscribe()
        }
      }
      return unsubscribe
    })

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    queryClient.setQueryData(['cancelled-stream'], 'data')
    const dehydrated = (await router.options.dehydrate?.()) as {
      query: { stream: ReadableStream<Array<unknown>> }
    }
    await dehydrated.query.stream.cancel()

    expect(() => triggerCleanup()).not.toThrow()
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(onStreamUnsubscribe).toHaveBeenCalledTimes(1)
  })
})

describe('SSR cleanup', () => {
  it('clears queries when a request ends before dehydration', () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    queryClient.setQueryData(['loader'], 'data')
    triggerCleanup()

    expect(queryClient.getQueryCache().getAll()).toEqual([])
  })

  it('aborts in-flight queries', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const queryStarted = createDeferred<void>()
    let aborted = false

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const query = queryClient.fetchQuery({
      queryKey: ['slow'],
      queryFn: ({ signal }) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(new Error('aborted'))
          })
          queryStarted.resolve()
        }),
    })
    query.catch(() => {})
    await queryStarted.promise

    triggerCleanup()
    await Promise.resolve()

    expect(aborted).toBe(true)
  })

  it('registers cleanup when Router attaches server SSR', () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    queryClient.setQueryData(['before-attach'], 'data')
    attachServerSsr()
    triggerCleanup()

    expect(queryClient.getQueryCache().getAll()).toEqual([])
  })

  it('evicts queries and leaves no finite gcTime timers when added after cleanup', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    queryClient.setQueryData(['before-cleanup'], 'initial')
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    triggerCleanup()
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    expect(queryClient.setQueryData(['late-set'], 'value')).toBe('value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    await expect(
      queryClient.fetchQuery({
        queryKey: ['late-fetch-sync'],
        queryFn: () => 'sync-value',
        gcTime: 5 * 60 * 1000,
      }),
    ).resolves.toBe('sync-value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    const asyncDeferred = createDeferred<string>()
    const lateAsyncFetch = queryClient.fetchQuery({
      queryKey: ['late-fetch-async'],
      queryFn: () => asyncDeferred.promise,
      gcTime: 24 * 60 * 60 * 1000,
    })
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    asyncDeferred.resolve('async-value')
    await expect(lateAsyncFetch).resolves.toBe('async-value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    const fetchError = new Error('late fetch failed')
    await expect(
      queryClient.fetchQuery({
        queryKey: ['late-fetch-reject'],
        queryFn: () => Promise.reject(fetchError),
        gcTime: 5 * 60 * 1000,
      }),
    ).rejects.toBe(fetchError)
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    await expect(
      queryClient.ensureQueryData({
        queryKey: ['late-ensure'],
        queryFn: () => 'ensured-value',
        gcTime: 5 * 60 * 1000,
      }),
    ).resolves.toBe('ensured-value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    await expect(
      queryClient.ensureQueryData({
        queryKey: ['late-ensure-initial'],
        queryFn: () => 'unused',
        initialData: 'seeded-value',
        gcTime: 5 * 60 * 1000,
      }),
    ).resolves.toBe('seeded-value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    await expect(
      queryClient.prefetchQuery({
        queryKey: ['late-prefetch'],
        queryFn: () => 'prefetched-value',
        gcTime: 5 * 60 * 1000,
      }),
    ).resolves.toBeUndefined()
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    const observer = new QueryObserver(queryClient, {
      queryKey: ['late-observer'],
      queryFn: () => 'observer-value',
      gcTime: 5 * 60 * 1000,
    })
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    const unsubscribeObserver = observer.subscribe(() => {})
    await Promise.resolve()
    await Promise.resolve()
    unsubscribeObserver()
    vi.advanceTimersByTime(10)
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves no finite gcTime timers when in-flight queries started before cleanup settle after cleanup', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const abortAwareStarted = createDeferred<void>()
    const ignoredSignalStarted = createDeferred<void>()
    const ignoredSignalData = createDeferred<string>()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()

    const abortAwareQuery = queryClient.fetchQuery({
      queryKey: ['in-flight-abort-aware'],
      queryFn: ({ signal }) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
          abortAwareStarted.resolve()
        }),
    })
    abortAwareQuery.catch(() => {})

    const ignoredSignalQuery = queryClient.ensureQueryData({
      queryKey: ['in-flight-ignores-signal'],
      queryFn: () => {
        ignoredSignalStarted.resolve()
        return ignoredSignalData.promise
      },
    })
    ignoredSignalQuery.catch(() => {})

    await Promise.all([abortAwareStarted.promise, ignoredSignalStarted.promise])
    const abortAwareDestroy = vi.spyOn(
      queryClient
        .getQueryCache()
        .find({ queryKey: ['in-flight-abort-aware'] })!,
      'destroy',
    )
    const ignoredSignalDestroy = vi.spyOn(
      queryClient
        .getQueryCache()
        .find({ queryKey: ['in-flight-ignores-signal'] })!,
      'destroy',
    )
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    triggerCleanup()
    ignoredSignalData.resolve('late-result')
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(abortAwareDestroy).toHaveBeenCalledTimes(1)
    expect(ignoredSignalDestroy).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('evicts queries added synchronously inside abort callbacks during cleanup', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const queryStarted = createDeferred<void>()
    let lateFetch: Promise<string> | undefined

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()

    const query = queryClient.fetchQuery({
      queryKey: ['in-flight-abort-adds-query'],
      queryFn: ({ signal }) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            queryClient.setQueryData(['added-on-abort'], 'fallback')
            lateFetch = queryClient.fetchQuery({
              queryKey: ['fetched-on-abort'],
              queryFn: () => 'abort-fetch-value',
              gcTime: 5 * 60 * 1000,
            })
            reject(new Error('aborted'))
          })
          queryStarted.resolve()
        }),
    })
    query.catch(() => {})
    await queryStarted.promise

    triggerCleanup()
    await expect(lateFetch).resolves.toBe('abort-fetch-value')
    await Promise.resolve()

    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('evicts queries added during dehydrate() after cleanup without leaking timers', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const resumeDehydrate = createDeferred<void>()
    const request = createServerRouter()
    request.router.options.dehydrate = async () => {
      await resumeDehydrate.promise
      queryClient.setQueryData(['late-from-dehydrate'], 'stale')
      return { routerState: true }
    }

    setupCoreRouterSsrQueryIntegration({
      router: request.router as any,
      queryClient,
    })
    request.attachServerSsr()

    const dehydratePromise = request.router.options.dehydrate?.()
    request.triggerCleanup()

    resumeDehydrate.resolve()
    await expect(dehydratePromise).resolves.toBeUndefined()
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears residual queries and gcTime timers when an earlier QueryCache subscriber throws during late dehydrate()', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const subscriberError = new Error('earlier subscriber failed on added')
    queryCache.subscribe((event) => {
      if (event.type === 'added') {
        throw subscriberError
      }
    })

    const resumeDehydrate = createDeferred<void>()
    const request = createServerRouter()
    request.router.options.dehydrate = async () => {
      await resumeDehydrate.promise
      queryClient.setQueryData(['late-with-throwing-subscriber'], 'stale')
      return { routerState: true }
    }

    setupCoreRouterSsrQueryIntegration({
      router: request.router as any,
      queryClient,
    })
    request.attachServerSsr()

    const dehydratePromise = request.router.options.dehydrate?.()
    request.triggerCleanup()

    resumeDehydrate.resolve()
    await expect(dehydratePromise).rejects.toBe(subscriberError)
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves the original late dehydrate() error if fallback cleanup also throws', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const addedError = new Error('earlier subscriber failed on added')
    const removedError = new Error('earlier subscriber failed on removed')
    queryCache.subscribe((event) => {
      if (event.type === 'added') {
        throw addedError
      }
      if (event.type === 'removed') {
        throw removedError
      }
    })

    const resumeDehydrate = createDeferred<void>()
    const request = createServerRouter()
    request.router.options.dehydrate = async () => {
      await resumeDehydrate.promise
      queryClient.setQueryData(['late-throws-on-add-and-remove'], 'stale')
      return { routerState: true }
    }

    setupCoreRouterSsrQueryIntegration({
      router: request.router as any,
      queryClient,
    })
    request.attachServerSsr()

    const dehydratePromise = request.router.options.dehydrate?.()
    request.triggerCleanup()

    resumeDehydrate.resolve()
    await expect(dehydratePromise).rejects.toBe(addedError)
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears residual queries when late dehydrate() catches an earlier QueryCache subscriber error', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    queryCache.subscribe((event) => {
      if (event.type === 'added') {
        throw new Error('earlier subscriber failed on added')
      }
    })

    const resumeDehydrate = createDeferred<void>()
    const request = createServerRouter()
    request.router.options.dehydrate = async () => {
      await resumeDehydrate.promise
      try {
        queryClient.setQueryData(['late-caught-subscriber-error'], 'stale')
      } catch {
        // Ignore subscriber error inside user dehydrate callback.
      }
      return { routerState: true }
    }

    setupCoreRouterSsrQueryIntegration({
      router: request.router as any,
      queryClient,
    })
    request.attachServerSsr()

    const dehydratePromise = request.router.options.dehydrate?.()
    request.triggerCleanup()

    resumeDehydrate.resolve()
    await expect(dehydratePromise).resolves.toBeUndefined()
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})

const gcAvailable = typeof (globalThis as any).gc === 'function'
const gcTestsEnabled = process.env.RUN_SSR_GC_TESTS === '1' && gcAvailable

async function forceGc() {
  for (let index = 0; index < 6; index++) {
    ;(globalThis as any).gc()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function captureTeardownEvictionListener(
  queryCache: QueryCache,
  runTeardown: () => void,
): WeakRef<object> {
  const originalSubscribe = queryCache.subscribe
  let subscribeCalls = 0
  let evictionListenerRef: WeakRef<object> | undefined
  queryCache.subscribe = ((listener) => {
    subscribeCalls += 1
    evictionListenerRef = new WeakRef(listener)
    return originalSubscribe(listener)
  }) as QueryCache['subscribe']
  try {
    runTeardown()
  } finally {
    queryCache.subscribe = originalSubscribe
  }
  expect(subscribeCalls).toBe(1)
  expect(typeof evictionListenerRef?.deref()).toBe('function')
  return evictionListenerRef!
}

describe.runIf(gcTestsEnabled)('SSR memory', () => {
  it('releases the request QueryClient, QueryCache, eviction listener, and TanStack Router after cleanup', async () => {
    const runRequest = async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { gcTime: 5 * 60 * 1000 } },
      })
      const queryCache = queryClient.getQueryCache()
      const fixture = createServerRouter()

      setupCoreRouterSsrQueryIntegration({
        router: fixture.router as any,
        queryClient,
      })
      fixture.attachServerSsr()
      queryClient.setQueryData(['data'], 'value')
      const dehydrated = (await fixture.router.options.dehydrate?.()) as {
        query: { stream: ReadableStream<Array<unknown>> }
      }
      const streamedQueriesPromise = readStream(dehydrated.query.stream)
      fixture.finishRender()
      await streamedQueriesPromise

      const evictionListenerRef = captureTeardownEvictionListener(
        queryCache,
        () => fixture.triggerCleanup(),
      )
      return {
        queryClientRef: new WeakRef(queryClient),
        queryCacheRef: new WeakRef(queryCache),
        routerRef: new WeakRef(fixture.router),
        evictionListenerRef,
      }
    }

    const refs = await runRequest()

    await forceGc()

    expect(refs.queryClientRef.deref()).toBeUndefined()
    expect(refs.queryCacheRef.deref()).toBeUndefined()
    expect(refs.evictionListenerRef.deref()).toBeUndefined()
    expect(refs.routerRef.deref()).toBeUndefined()
  })

  it('releases the Router even if the QueryClient stays referenced after cleanup', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
    })
    let fixture: ReturnType<typeof createServerRouter> | null =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: fixture.router as any,
      queryClient,
    })
    fixture.attachServerSsr()
    const dehydrated = (await fixture.router.options.dehydrate?.()) as {
      query: { stream: ReadableStream<Array<unknown>> }
    }
    const streamedQueriesPromise = readStream(dehydrated.query.stream)
    fixture.finishRender()
    await streamedQueriesPromise

    const routerRef = new WeakRef(fixture.router)
    const serverSsrRef = new WeakRef(fixture.router.serverSsr!)
    fixture.triggerCleanup()
    fixture = null

    queryClient.setQueryData(['post-teardown'], 'value')
    await forceGc()

    expect(routerRef.deref()).toBeUndefined()
    expect(serverSsrRef.deref()).toBeUndefined()
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    queryClient.clear()
  })

  it('releases the QueryClient, QueryCache, eviction listener, and TanStack Router even after post-teardown finite-gcTime writes', async () => {
    const runRequest = async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
      })
      const queryCache = queryClient.getQueryCache()
      const fixture = createServerRouter()

      setupCoreRouterSsrQueryIntegration({
        router: fixture.router as any,
        queryClient,
      })
      fixture.attachServerSsr()
      const evictionListenerRef = captureTeardownEvictionListener(
        queryCache,
        () => fixture.triggerCleanup(),
      )
      await queryClient.fetchQuery({
        queryKey: ['post-teardown-fetch'],
        queryFn: () => 'late-value',
        gcTime: 24 * 60 * 60 * 1000,
      })
      expect(queryCache.getAll()).toEqual([])

      return {
        queryClientRef: new WeakRef(queryClient),
        queryCacheRef: new WeakRef(queryCache),
        routerRef: new WeakRef(fixture.router),
        evictionListenerRef,
      }
    }

    const refs = await runRequest()

    await forceGc()

    expect(refs.queryClientRef.deref()).toBeUndefined()
    expect(refs.queryCacheRef.deref()).toBeUndefined()
    expect(refs.evictionListenerRef.deref()).toBeUndefined()
    expect(refs.routerRef.deref()).toBeUndefined()
  })
})
