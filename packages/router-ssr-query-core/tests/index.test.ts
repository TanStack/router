import { QueryClient } from '@tanstack/query-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupCoreRouterSsrQueryIntegration } from '../src'

type TestRouter = {
  isServer: boolean
  options: {
    dehydrate?: () => unknown | Promise<unknown>
    hydrate?: (dehydrated: any) => unknown | Promise<unknown>
  }
  serverSsr?: {
    pushDehydrated: <T>(array: Array<T>, item: T) => void
    onRenderFinished: (listener: () => void) => void
    onCleanup: (listener: () => void) => void
  }
  serverSsrLifecycle?: {
    onServerSsrAttach: Array<
      (serverSsr: NonNullable<TestRouter['serverSsr']>) => void
    >
  }
}

type DehydratedQueries = Array<{
  queryKey: Array<unknown>
  promise?: Promise<unknown>
  state: { data: unknown; status: string }
}>

function dehydrate(router: TestRouter) {
  return router.options.dehydrate!() as Promise<{
    query: { initial: DehydratedQueries; late: Array<DehydratedQueries> }
  }>
}

function createServerRouter() {
  const renderFinishedListeners = new Array<() => void>()
  const cleanupListeners = new Array<() => void>()
  let cleanedUp = false
  const serverSsr = {
    pushDehydrated: <T>(array: Array<T>, item: T) => {
      array.push(item)
    },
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

function createDeferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function createDehydratedQuery(data: string) {
  return {
    queryHash: JSON.stringify([data]),
    queryKey: [data],
    state: {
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
    },
  }
}

const trackedQueryClients = new Set<QueryClient>()
function track<T extends QueryClient>(client: T): T {
  trackedQueryClients.add(client)
  return client
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const client of trackedQueryClients) {
    client.clear()
  }
  trackedQueryClients.clear()
})

describe('setupCoreRouterSsrQueryIntegration', () => {
  it('uses custom dehydration options for initial and late queries', async () => {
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

    const dehydrated = await dehydrate(router)

    expect(dehydrated.query.initial).toMatchObject([
      { queryKey: ['include'], state: { data: 'initial-serialized' } },
    ])

    const includedDeferred = createDeferred<string>()
    const skippedDeferred = createDeferred<string>()
    const included = queryClient.fetchQuery({
      queryKey: ['late'],
      queryFn: () => includedDeferred.promise,
    })
    const skipped = queryClient.fetchQuery({
      queryKey: ['skip-late'],
      queryFn: () => skippedDeferred.promise,
    })

    includedDeferred.resolve('next')
    skippedDeferred.resolve('ignored')
    await Promise.all([included, skipped])
    await queryClient.fetchQuery({
      queryKey: ['skip-alone'],
      queryFn: () => 'ignored',
    })
    finishRender()

    expect(dehydrated.query.late).toMatchObject([
      [{ queryKey: ['late'], state: { data: 'next-serialized' } }],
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

    const dehydrated = await dehydrate(router)

    expect(dehydrated.query.initial).toMatchObject([
      { queryKey: ['pending'], state: { status: 'pending' } },
    ])
    expect(dehydrated.query.initial[0]?.promise).toBeInstanceOf(Promise)

    queryData.resolve('data')
    await pendingQuery
    finishRender()

    expect(dehydrated.query.late).toEqual([])
    triggerCleanup()
  })

  it('uses custom hydration options for initial and late queries', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const late = [
      [createDehydratedQuery('first'), createDehydratedQuery('second')],
    ]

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
      query: { initial: [createDehydratedQuery('initial')], late },
    })

    expect(queryClient.getQueryData(['initial'])).toBe('initial-hydrated')
    expect(queryClient.getQueryData(['first'])).toBe('first-hydrated')
    expect(queryClient.getQueryData(['second'])).toBe('second-hydrated')

    late.push([createDehydratedQuery('third')])
    expect(queryClient.getQueryData(['third'])).toBe('third-hydrated')
  })

  it('hydrates the other late queries when one batch fails', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const error = new Error('hydration failed')
    const late = [
      [createDehydratedQuery('fails')],
      [createDehydratedQuery('early')],
    ]
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      hydrateOptions: {
        defaultOptions: {
          deserializeData: (data) => {
            if (data === 'fails') {
              throw error
            }
            return data
          },
        },
      },
    })
    await router.options.hydrate?.({ query: { initial: [], late } })
    late.push([createDehydratedQuery('fails')])
    late.push([createDehydratedQuery('later')])

    expect(queryClient.getQueryData(['early'])).toBe('early')
    expect(queryClient.getQueryData(['later'])).toBe('later')
    expect(consoleError.mock.calls).toEqual([
      ['Error hydrating queries:', error],
      ['Error hydrating queries:', error],
    ])
  })

  it('rejects when initial hydration fails', async () => {
    const queryClient = track(new QueryClient())
    const router: TestRouter = { isServer: false, options: {} }
    const error = new Error('initial hydration failed')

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
        query: { initial: [createDehydratedQuery('initial')], late: [] },
      }),
    ).rejects.toBe(error)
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
    const dehydrated = await dehydrate(router)
    expect(queryClient.getQueryCache().hasListeners()).toBe(true)

    finishRender()
    expect(dehydrated.query.late).toEqual([])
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

    const dehydrated = await dehydrate(router)
    finishRender()

    expect(dehydrated.query.initial).toMatchObject([{ queryKey: ['query'] }])
    expect(getAllMutations).not.toHaveBeenCalled()
    expect(shouldDehydrateMutation).not.toHaveBeenCalled()
    expect(dehydrated.query.late).toEqual([])
    triggerCleanup()
  })

  it('returns no query data when cleanup occurs during dehydration', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const deferred = createDeferred<void>()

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
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)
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
    const dehydrated = await dehydrate(router)
    const getAll = vi.spyOn(queryClient.getQueryCache(), 'getAll')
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
    expect(dehydrated.query.late).toMatchObject([
      [{ queryKey: ['first'] }, { queryKey: ['second'] }],
      [{ queryKey: ['later'] }],
    ])
    triggerCleanup()
  })

  it('sends queries that change right before rendering ends', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()
    const deferred = createDeferred<string>()

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const dehydrated = await dehydrate(router)
    const query = queryClient.fetchQuery({
      queryKey: ['last'],
      queryFn: () => deferred.promise,
    })
    queryClient.setQueryData(['last'], 'data')
    finishRender()

    expect(dehydrated.query.late).toMatchObject([
      [{ queryKey: ['last'], state: { data: 'data' } }],
    ])
    deferred.resolve('data')
    await query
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

    const dehydrated = await dehydrate(router)
    queryClient.setDefaultOptions({
      ...queryClient.getDefaultOptions(),
      dehydrate: {
        ...queryClient.getDefaultOptions().dehydrate,
        serializeData: (data) => `${data}-later`,
      },
    })
    await queryClient.fetchQuery({
      queryKey: ['late'],
      queryFn: () => 'late',
    })
    finishRender()

    expect(dehydrated.query.initial[0]?.state.data).toBe('initial-current')
    expect(dehydrated.query.late[0]?.[0]?.state.data).toBe('late-current')
    triggerCleanup()
  })

  it('sends the other late queries when one batch cannot be dehydrated', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, finishRender, triggerCleanup } =
      createServerRouter()
    const error = new Error('serialize failed')
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
      dehydrateOptions: {
        serializeData: (data) => {
          if (data === 'fails') {
            throw error
          }
          return data
        },
      },
    })
    attachServerSsr()
    const dehydrated = await dehydrate(router)
    for (const data of ['fails', 'later', 'fails']) {
      await queryClient.fetchQuery({
        queryKey: [data],
        queryFn: () => data,
        staleTime: 0,
      })
    }
    finishRender()

    expect(dehydrated.query.late).toMatchObject([[{ queryKey: ['later'] }]])
    expect(consoleError.mock.calls).toEqual([
      ['Error dehydrating queries:', error],
    ])
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)
    triggerCleanup()
  })

  it('aborts an in-flight render query on cleanup', async () => {
    const queryClient = track(new QueryClient())
    const { router, attachServerSsr, triggerCleanup } = createServerRouter()
    const queryStarted = createDeferred<void>()
    let aborted = false

    setupCoreRouterSsrQueryIntegration({
      router: router as any,
      queryClient,
    })
    attachServerSsr()
    const dehydrated = await dehydrate(router)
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
    queryClient.setQueryData(['in-flight'], 'partial')
    triggerCleanup()
    await Promise.resolve()

    expect(dehydrated.query.late).toEqual([])
    expect(queryClient.getQueryCache().getAll()).toEqual([])
    expect(queryClient.getQueryCache().hasListeners()).toBe(false)
    expect(aborted).toBe(true)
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
    await dehydrate(fixture.router)
    fixture.finishRender()

    const queryClientRef = new WeakRef(queryClient)
    const routerRef = new WeakRef(fixture.router)
    fixture.triggerCleanup()
    queryClient = null
    fixture = null

    await forceGc()

    expect(queryClientRef.deref()).toBeUndefined()
    expect(routerRef.deref()).toBeUndefined()
  })
})
