import { QueryClient, QueryObserver } from '@tanstack/query-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupCoreRouterSsrQueryIntegration } from '../src'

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

  it('keeps teardown idempotent if cleanup is invoked more than once', () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const cleanupListeners = new Array<() => void>()
    const serverSsr = {
      onRenderFinished: () => {},
      onCleanup: (listener: () => void) => {
        cleanupListeners.push(listener)
      },
    }
    const router: TestRouter = {
      isServer: true,
      options: {},
    }
    const subscribeSpy = vi.spyOn(queryClient.getQueryCache(), 'subscribe')

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    router.serverSsr = serverSsr
    router.serverSsrLifecycle?.onServerSsrAttach.forEach((listener) => {
      listener(serverSsr)
    })

    for (const listener of cleanupListeners) {
      listener()
      listener()
    }

    expect(subscribeSpy).toHaveBeenCalledTimes(1)
    queryClient.setQueryData(['after-double-cleanup'], 'value')
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('warns in development, clears stale eviction, and bounds listeners when a QueryClient is reused sequentially', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    let activeListeners = 0
    const originalSubscribe = queryCache.subscribe.bind(queryCache)
    vi.spyOn(queryCache, 'subscribe').mockImplementation((listener) => {
      activeListeners++
      const unsubscribe = originalSubscribe(listener)
      let unsubscribed = false
      return () => {
        if (!unsubscribed) {
          unsubscribed = true
          activeListeners--
        }
        unsubscribe()
      }
    })
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined)

    // Request 1
    const request1 = createServerRouter()
    setupCoreRouterSsrQueryIntegration({
      router: request1.router as any,
      queryClient,
    })
    expect(consoleWarn).not.toHaveBeenCalled()
    request1.attachServerSsr()
    queryClient.setQueryData(['req-1'], 'one')
    const dehydrated1 = (await request1.router.options.dehydrate?.()) as {
      query: {
        initial?: Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        stream: ReadableStream<Array<unknown>>
      }
    }
    const stream1Promise = readStream(dehydrated1.query.stream)
    request1.finishRender()
    expect(await stream1Promise).toEqual([])
    request1.triggerCleanup()

    expect(activeListeners).toBe(1)
    expect(queryCache.hasListeners()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    // Request 2 reuses the same QueryClient
    const request2 = createServerRouter()
    setupCoreRouterSsrQueryIntegration({
      router: request2.router as any,
      queryClient,
    })
    expect(consoleWarn).toHaveBeenCalledTimes(1)
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Router')
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Query')
    expect(activeListeners).toBe(0)
    expect(queryCache.hasListeners()).toBe(false)

    request2.attachServerSsr()
    queryClient.setQueryData(['req-2'], 'two')
    expect(queryClient.getQueryData(['req-2'])).toBe('two')

    const dehydrated2 = (await request2.router.options.dehydrate?.()) as {
      query: {
        initial?: Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        stream: ReadableStream<
          Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        >
      }
    }
    expect(dehydrated2.query.initial).toMatchObject([
      { queryKey: ['req-2'], state: { data: 'two' } },
    ])

    const stream2Promise = readStream(dehydrated2.query.stream)
    await queryClient.fetchQuery({
      queryKey: ['req-2-streamed'],
      queryFn: () => 'streamed-two',
    })
    request2.finishRender()
    expect(await stream2Promise).toMatchObject([
      [{ queryKey: ['req-2-streamed'], state: { data: 'streamed-two' } }],
    ])
    request2.triggerCleanup()

    expect(activeListeners).toBe(1)
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    // Request 3 verifies listener count remains bounded at 1 across repeated reuse
    const request3 = createServerRouter()
    setupCoreRouterSsrQueryIntegration({
      router: request3.router as any,
      queryClient,
    })
    expect(consoleWarn).toHaveBeenCalledTimes(2)
    expect(activeListeners).toBe(0)
    request3.attachServerSsr()
    request3.triggerCleanup()

    expect(activeListeners).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps post-teardown listener count bounded at 1 when setup runs twice concurrently on the same QueryClient', () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    let activeListeners = 0
    const originalSubscribe = queryCache.subscribe.bind(queryCache)
    const subscribeSpy = vi
      .spyOn(queryCache, 'subscribe')
      .mockImplementation((listener) => {
        activeListeners++
        const unsubscribe = originalSubscribe(listener)
        let unsubscribed = false
        return () => {
          if (!unsubscribed) {
            unsubscribed = true
            activeListeners--
          }
          unsubscribe()
        }
      })

    const request1 = createServerRouter()
    const request2 = createServerRouter()
    setupCoreRouterSsrQueryIntegration({
      router: request1.router as any,
      queryClient,
    })
    setupCoreRouterSsrQueryIntegration({
      router: request2.router as any,
      queryClient,
    })
    request1.attachServerSsr()
    request2.attachServerSsr()

    queryClient.setQueryData(['concurrent'], 'value')
    request1.triggerCleanup()
    request2.triggerCleanup()

    expect(subscribeSpy).toHaveBeenCalledTimes(1)
    expect(activeListeners).toBe(1)
    queryClient.setQueryData(['after-concurrent-cleanup'], 'late')
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not evict queries for an active overlapping SSR request when another request sharing the QueryClient cleans up', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const requestA = createServerRouter()
    const requestB = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: requestA.router as any,
      queryClient,
    })
    setupCoreRouterSsrQueryIntegration({
      router: requestB.router as any,
      queryClient,
    })
    requestA.attachServerSsr()
    requestB.attachServerSsr()

    const ignoredSignalStarted = createDeferred<void>()
    const ignoredSignalData = createDeferred<string>()
    const requestAInFlight = queryClient.fetchQuery({
      queryKey: ['req-a-in-flight'],
      queryFn: () => {
        ignoredSignalStarted.resolve()
        return ignoredSignalData.promise
      },
    })
    requestAInFlight.catch(() => {})
    await ignoredSignalStarted.promise

    requestA.triggerCleanup()
    expect(queryCache.hasListeners()).toBe(false)

    await expect(
      queryClient.ensureQueryData({
        queryKey: ['req-b-ensured'],
        queryFn: () => 'ensured-b',
      }),
    ).resolves.toBe('ensured-b')
    queryClient.setQueryData(['req-b-set'], 'set-b')

    expect(queryClient.getQueryData(['req-b-ensured'])).toBe('ensured-b')
    expect(queryClient.getQueryData(['req-b-set'])).toBe('set-b')

    const dehydratedB = (await requestB.router.options.dehydrate?.()) as {
      query: {
        initial?: Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        stream: ReadableStream<Array<unknown>>
      }
    }
    expect(dehydratedB.query.initial).toMatchObject([
      { queryKey: ['req-b-ensured'], state: { data: 'ensured-b' } },
      { queryKey: ['req-b-set'], state: { data: 'set-b' } },
    ])

    const streamBPromise = readStream(dehydratedB.query.stream)
    requestB.finishRender()
    expect(await streamBPromise).toEqual([])
    requestB.triggerCleanup()

    ignoredSignalData.resolve('late-a-result')
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(queryCache.hasListeners()).toBe(true)
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)

    queryClient.setQueryData(['after-both-requests'], 'late')
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('disarms post-teardown eviction when an integrated TanStack Router instance is reused across SSR requests', () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined)
    const router: TestRouter = {
      isServer: true,
      options: {},
    }

    const attachFreshServerSsr = () => {
      const cleanupListeners = new Array<() => void>()
      let cleanedUp = false
      const serverSsr = {
        onRenderFinished: () => {},
        onCleanup: (listener: () => void) => {
          if (!cleanedUp) {
            cleanupListeners.push(listener)
          }
        },
      }
      router.serverSsr = serverSsr
      router.serverSsrLifecycle?.onServerSsrAttach.forEach((listener) => {
        listener(serverSsr)
      })
      return () => {
        if (cleanedUp) {
          return
        }
        cleanedUp = true
        cleanupListeners.splice(0).forEach((listener) => listener())
        router.serverSsr = undefined
      }
    }

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })

    // Request 1
    const cleanupRequest1 = attachFreshServerSsr()
    expect(consoleWarn).not.toHaveBeenCalled()
    queryClient.setQueryData(['req-1'], 'one')
    expect(queryClient.getQueryData(['req-1'])).toBe('one')
    cleanupRequest1()
    expect(queryCache.getAll()).toEqual([])
    expect(queryCache.hasListeners()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    // Request 2 reuses the same integrated TanStack Router instance
    const cleanupRequest2 = attachFreshServerSsr()
    expect(consoleWarn).toHaveBeenCalledTimes(1)
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Router')
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Query')
    expect(queryCache.hasListeners()).toBe(false)

    queryClient.setQueryData(['req-2'], 'two')
    expect(queryClient.getQueryData(['req-2'])).toBe('two')

    cleanupRequest2()
    expect(queryCache.getAll()).toEqual([])
    expect(queryCache.hasListeners()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    queryClient.setQueryData(['after-req-2'], 'late')
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('disarms post-teardown eviction on attach when Request B sets up before Request A cleans up', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const consoleWarn = vi
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined)
    const requestA = createServerRouter()
    const requestB = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: requestA.router as any,
      queryClient,
    })
    requestA.attachServerSsr()

    // Request B runs setup before Request A tears down
    setupCoreRouterSsrQueryIntegration({
      router: requestB.router as any,
      queryClient,
    })
    expect(consoleWarn).not.toHaveBeenCalled()

    // Request A finishes and attaches post-teardown eviction
    requestA.triggerCleanup()
    expect(queryCache.hasListeners()).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    // Request B attaches after Request A's teardown and disarms eviction
    requestB.attachServerSsr()
    expect(consoleWarn).toHaveBeenCalledTimes(1)
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Router')
    expect(consoleWarn.mock.calls[0]?.[0]).toContain('TanStack Query')
    expect(queryCache.hasListeners()).toBe(false)

    queryClient.setQueryData(['req-b'], 'value-b')
    await expect(
      queryClient.ensureQueryData({
        queryKey: ['req-b-ensured'],
        queryFn: () => 'ensured-b',
      }),
    ).resolves.toBe('ensured-b')
    expect(queryClient.getQueryData(['req-b'])).toBe('value-b')
    expect(queryClient.getQueryData(['req-b-ensured'])).toBe('ensured-b')

    const dehydratedB = (await requestB.router.options.dehydrate?.()) as {
      query: {
        initial?: Array<{ queryKey: Array<unknown>; state: { data: unknown } }>
        stream: ReadableStream<Array<unknown>>
      }
    }
    expect(dehydratedB.query.initial).toMatchObject([
      { queryKey: ['req-b'], state: { data: 'value-b' } },
      { queryKey: ['req-b-ensured'], state: { data: 'ensured-b' } },
    ])

    const streamBPromise = readStream(dehydratedB.query.stream)
    requestB.finishRender()
    expect(await streamBPromise).toEqual([])
    requestB.triggerCleanup()

    queryClient.setQueryData(['after-req-b'], 'late')
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not wipe another active request cache when a cleaned-up request settles async dehydrate()', async () => {
    vi.useFakeTimers()
    const queryClient = track(
      new QueryClient({
        defaultOptions: {
          queries: { gcTime: 5 * 60 * 1000 },
        },
      }),
    )
    const queryCache = queryClient.getQueryCache()
    const dehydrateDeferred = createDeferred<{ fromA: boolean }>()
    const requestA = createServerRouter()
    requestA.router.options.dehydrate = () => dehydrateDeferred.promise
    const requestB = createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: requestA.router as any,
      queryClient,
    })
    setupCoreRouterSsrQueryIntegration({
      router: requestB.router as any,
      queryClient,
    })
    requestA.attachServerSsr()
    requestB.attachServerSsr()

    const dehydrateAPromise = requestA.router.options.dehydrate?.()
    requestA.triggerCleanup()

    queryClient.setQueryData(['b-after-a-teardown'], 'b-value')
    expect(queryClient.getQueryData(['b-after-a-teardown'])).toBe('b-value')

    dehydrateDeferred.resolve({ fromA: true })
    await expect(dehydrateAPromise).resolves.toBeUndefined()
    expect(queryClient.getQueryData(['b-after-a-teardown'])).toBe('b-value')

    requestB.triggerCleanup()
    expect(queryCache.getAll()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('evicts queries added during a single-request dehydrate() after cleanup without leaking timers', async () => {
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
})

const gcAvailable = typeof (globalThis as any).gc === 'function'
const gcTestsEnabled = process.env.RUN_SSR_GC_TESTS === '1' && gcAvailable

async function forceGc() {
  for (let index = 0; index < 6; index++) {
    ;(globalThis as any).gc()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

describe.runIf(gcTestsEnabled)('SSR memory', () => {
  it('releases the request QueryClient and Router after cleanup', async () => {
    let queryClient: QueryClient | null = new QueryClient({
      defaultOptions: { queries: { gcTime: 5 * 60 * 1000 } },
    })
    let fixture: ReturnType<typeof createServerRouter> | null =
      createServerRouter()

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

    const queryClientRef = new WeakRef(queryClient)
    const routerRef = new WeakRef(fixture.router)
    fixture.triggerCleanup()
    queryClient = null
    fixture = null

    await forceGc()

    expect(queryClientRef.deref()).toBeUndefined()
    expect(routerRef.deref()).toBeUndefined()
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

  it('releases the QueryClient and Router even after post-teardown finite-gcTime writes', async () => {
    let queryClient: QueryClient | null = new QueryClient({
      defaultOptions: { queries: { gcTime: 24 * 60 * 60 * 1000 } },
    })
    let fixture: ReturnType<typeof createServerRouter> | null =
      createServerRouter()

    setupCoreRouterSsrQueryIntegration({
      router: fixture.router as any,
      queryClient,
    })
    fixture.attachServerSsr()
    fixture.triggerCleanup()
    await queryClient.fetchQuery({
      queryKey: ['post-teardown-fetch'],
      queryFn: () => 'late-value',
      gcTime: 24 * 60 * 60 * 1000,
    })

    const queryClientRef = new WeakRef(queryClient)
    const routerRef = new WeakRef(fixture.router)
    queryClient = null
    fixture = null

    await forceGc()

    expect(queryClientRef.deref()).toBeUndefined()
    expect(routerRef.deref()).toBeUndefined()
  })
})
