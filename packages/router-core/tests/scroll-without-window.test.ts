// @vitest-environment node
import { createMemoryHistory } from '@tanstack/history'
import { afterEach, expect, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Native apps run the client router without a window. Their adapters only
// provide `self` and a global `scrollTo`.
test('a navigation scrolls to the top without a window', async () => {
  const scrollTo = vi.fn()
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('scrollTo', scrollTo)
  // Errors in listeners of router events only end up here.
  const onError = vi.spyOn(console, 'error').mockImplementation(() => {})

  const root = new BaseRootRoute({})
  const router = createTestRouter({
    routeTree: root.addChildren([
      new BaseRoute({ getParentRoute: () => root, path: '/' }),
      new BaseRoute({ getParentRoute: () => root, path: '/posts' }),
    ]),
    history: createMemoryHistory(),
    isServer: false,
    origin: 'http://localhost',
  })
  router.startTransition = (publish) => {
    publish()
    return Promise.resolve(true)
  }
  await router.load()
  scrollTo.mockClear()

  await router.navigate({ to: '/posts' })

  expect(router.state.location.pathname).toBe('/posts')
  expect(onError).not.toHaveBeenCalled()
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
    top: 0,
    left: 0,
    behavior: undefined,
  })
})
