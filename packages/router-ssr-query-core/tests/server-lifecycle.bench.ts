// @vitest-environment node

import { QueryClient } from '@tanstack/query-core'
import { afterAll, describe, expect, test } from 'vitest'
import { setupCoreRouterSsrQueryIntegration } from '../src'
import { renderScripts } from './utils'

let benchmarkSink = 0

describe('server request lifecycle', () => {
  const subscriptionClient = new QueryClient()
  const queryCache = subscriptionClient.getQueryCache()
  const listener = () => {}
  afterAll(() => subscriptionClient.clear())

  test('subscribe and unsubscribe from QueryCache', async ({ bench }) => {
    await bench('subscribe and unsubscribe from QueryCache', () => {
      const unsubscribe = queryCache.subscribe(listener)
      unsubscribe()
    }).run()
  })

  test('setup and cleanup before dehydrate', async ({ bench }) => {
    await bench('setup and cleanup before dehydrate', () => {
      const queryClient = new QueryClient()
      const fixture = createServerRouter()

      setupCoreRouterSsrQueryIntegration({
        router: fixture.router as any,
        queryClient,
      })
      fixture.attach()
      fixture.cleanup()
      benchmarkSink += fixture.cleanupListenerCount()
    }).run()
  })

  test('setup and dehydrate an empty request', async ({ bench }) => {
    await bench('setup and dehydrate an empty request', async () => {
      const queryClient = new QueryClient()
      const fixture = createServerRouter()

      setupCoreRouterSsrQueryIntegration({
        router: fixture.router as any,
        queryClient,
      })
      fixture.attach()
      const dehydrated = await fixture.router.options.dehydrate?.()
      fixture.finishRender()
      fixture.cleanup()
      benchmarkSink += dehydrated ? 1 : 0
    }).run()
  })

  test('write 100 loader queries without integration', async ({ bench }) => {
    await bench('write 100 loader queries without integration', () => {
      const queryClient = new QueryClient()
      populateQueryClient(queryClient, 100)
      benchmarkSink += queryClient.getQueryCache().getAll().length
      queryClient.clear()
    }).run()
  })

  test('write 100 loader queries before dehydrate', async ({ bench }) => {
    await bench('write 100 loader queries before dehydrate', () => {
      const queryClient = new QueryClient()
      const fixture = createServerRouter()

      setupCoreRouterSsrQueryIntegration({
        router: fixture.router as any,
        queryClient,
      })
      fixture.attach()
      populateQueryClient(queryClient, 100)
      benchmarkSink += queryClient.getQueryCache().getAll().length
      fixture.cleanup()
    }).run()
  })

  test.for([100, 1])(
    'send 100 late queries, %i per batch',
    async (size, { bench }) => {
      const renderPage = () => {
        const queryClient = new QueryClient()
        return renderScripts(queryClient, async () => {
          for (let sent = 0; sent < 100; sent += size) {
            await Promise.all(
              Array.from({ length: size }, (_, index) =>
                queryClient.fetchQuery({
                  queryKey: ['query', sent + index],
                  queryFn: () => `data-${index}`,
                }),
              ),
            )
          }
        })
      }

      const { late } = await renderPage()
      expect(late.join().match(/data-/g)).toHaveLength(100)
      await bench(`send 100 late queries, ${size} per batch`, async () => {
        benchmarkSink += (await renderPage()).late.length
      }).run()
    },
  )
})

function populateQueryClient(queryClient: QueryClient, queryCount: number) {
  for (let index = 0; index < queryCount; index++) {
    queryClient.setQueryData(['query', index], `data-${index}`)
  }
}

function createServerRouter() {
  const renderFinishedListeners = new Array<() => void>()
  const cleanupListeners = new Array<() => void>()
  const serverSsr = {
    onRenderFinished: (listener: () => void) => {
      renderFinishedListeners.push(listener)
    },
    onCleanup: (listener: () => void) => {
      cleanupListeners.push(listener)
    },
  }
  const router = {
    isServer: true,
    options: {} as { dehydrate?: () => unknown },
    serverSsr: undefined as typeof serverSsr | undefined,
    serverSsrLifecycle: undefined as
      | {
          onServerSsrAttach: Array<(value: typeof serverSsr) => void>
        }
      | undefined,
  }

  return {
    router,
    attach() {
      router.serverSsr = serverSsr
      router.serverSsrLifecycle?.onServerSsrAttach.forEach((listener) => {
        listener(serverSsr)
      })
    },
    finishRender() {
      for (const listener of renderFinishedListeners.splice(0)) {
        listener()
      }
    },
    cleanup() {
      for (const listener of cleanupListeners.splice(0)) {
        listener()
      }
    },
    cleanupListenerCount() {
      return cleanupListeners.length
    },
  }
}

void benchmarkSink
