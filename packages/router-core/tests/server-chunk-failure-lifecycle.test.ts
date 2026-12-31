import { describe, expect, onTestFinished, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

describe('server route chunk failure lifecycle', () => {
  test('calls onError once and loads the errorComponent when lazy options reject', async () => {
    const chunkError = new Error('route options failed')
    const capturedErrors: Array<unknown> = []
    const events: Array<string> = []

    const ErrorBoundary = Object.assign(() => null, {
      preload: () => {
        events.push('errorComponent-preload')
        return Promise.resolve()
      },
    })

    const rootRoute = new BaseRootRoute({})
    const chunkedRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/chunked',
      onError: (error: unknown) => {
        capturedErrors.push(error)
        events.push('onError')
      },
      errorComponent: ErrorBoundary as any,
    }).lazy(() => Promise.reject(chunkError))
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([chunkedRoute]),
      history: createMemoryHistory({ initialEntries: ['/chunked'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/chunked')

    const match = router.state.matches.find(
      (item) => item.routeId === chunkedRoute.id,
    )
    expect(capturedErrors).toEqual([chunkError])
    expect(match?.status).toBe('error')
    expect(match?.error).toBe(chunkError)
    expect(events).toEqual(['onError', 'errorComponent-preload'])
    expect(response.status).toBe(500)
  })

  test('a notFound thrown from onError for a route chunk failure sets 404 instead of 500', async () => {
    const chunkError = new Error('route options failed')

    const rootRoute = new BaseRootRoute({})
    const chunkedRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/chunked',
      onError: () => {
        throw notFound()
      },
      notFoundComponent: () => null,
    }).lazy(() => Promise.reject(chunkError))
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([chunkedRoute]),
      history: createMemoryHistory({ initialEntries: ['/chunked'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/chunked')

    const match = router.state.matches.find(
      (item) => item.routeId === chunkedRoute.id,
    )
    expect(response.status).toBe(404)
    expect(match?.status).toBe('notFound')
    expect(match?.error).toEqual(expect.objectContaining({ isNotFound: true }))
  })

  test('a route file that fails after the request closed leaves no unhandled rejection', async () => {
    const rootError = new Error('root options failed')
    const abortError = new Error('request closed')
    const rootChunkGate = createControlledPromise<never>()
    const rootChunkStarted = createControlledPromise<void>()
    const rootRoute = new BaseRootRoute({
      errorComponent: () => null,
    }).lazy(() => {
      rootChunkStarted.resolve()
      return rootChunkGate
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([childRoute]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
      isServer: true,
    })
    const controller = new AbortController()
    const unhandled: Array<unknown> = []
    const onUnhandled = (error: unknown) => {
      unhandled.push(error)
    }
    process.on('unhandledRejection', onUnhandled)
    onTestFinished(() => {
      process.off('unhandledRejection', onUnhandled)
    })

    const responsePromise = loadServerResponse(
      router,
      '/child',
      controller.signal,
    )
    await rootChunkStarted

    controller.abort(abortError)
    await expect(responsePromise).rejects.toBe(abortError)
    rootChunkGate.reject(rootError)
    await new Promise<void>((resolve) => setTimeout(resolve, 0))

    expect(unhandled).toEqual([])
  })

  test('a required ancestor lazy chunk failure wins over a deeper loader notFound', async () => {
    const chunkError = new Error('ancestor lazy chunk failed')
    const rootRoute = new BaseRootRoute({})
    const ancestorRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/ancestor',
      errorComponent: () => null,
    }).lazy(() => Promise.reject(chunkError))
    const childRoute = new BaseRoute({
      getParentRoute: () => ancestorRoute,
      path: '/child',
      loader: () => {
        throw notFound()
      },
      notFoundComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        ancestorRoute.addChildren([childRoute]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/ancestor/child'] }),
      isServer: true,
    })

    const response = await loadServerResponse(router, '/ancestor/child')

    expect(response.status).toBe(500)
    expect(
      router.state.matches.find((match) => match.routeId === ancestorRoute.id),
    ).toMatchObject({ status: 'error', error: chunkError })
  })
})
