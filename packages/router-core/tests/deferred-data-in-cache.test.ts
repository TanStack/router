import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { createTestRouter } from './routerTestUtils'

function setup(gcTime?: number) {
  const signals: Array<AbortSignal> = []
  const requests: Array<ReturnType<typeof createControlledPromise<string>>> = []
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    staleTime: Infinity,
    gcTime,
    loader: ({ abortController: { signal } }) => {
      // Like `fetch(url, { signal })`, with a promise that `<Await>` shows.
      const request = createControlledPromise<string>()
      signal.addEventListener('abort', () => request.reject(signal.reason))
      request.catch(() => {})
      signals.push(signal)
      requests.push(request)
      return { request: request as Promise<string> }
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, page]),
    history: createMemoryHistory({ initialEntries: ['/page'] }),
  })
  const getRequest = () =>
    router.state.matches.at(-1)!.loaderData as { request: Promise<string> }
  return { router, signals, requests, getRequest }
}

describe('deferred data of a page that the visitor leaves', () => {
  test('is there when the visitor returns', async () => {
    const { router, signals, requests, getRequest } = setup()
    await router.load()
    await router.navigate({ to: '/' })
    requests[0]!.resolve('late data')

    await router.navigate({ to: '/page' })
    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(false)
    await expect(getRequest().request).resolves.toBe('late data')
  })

  test('is given up with the cached page', async () => {
    const { router, signals } = setup()
    await router.load()
    await router.navigate({ to: '/' })
    expect(signals[0]!.aborted).toBe(false)

    router.clearCache()
    expect(signals[0]!.aborted).toBe(true)
  })

  test('is given up at once when the page is not cached', async () => {
    const { router, signals } = setup(0)
    await router.load()
    await router.navigate({ to: '/' })
    await vi.waitFor(() => expect(signals[0]!.aborted).toBe(true))
  })
})
