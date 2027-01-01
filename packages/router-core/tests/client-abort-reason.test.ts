import { beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'

// The router reuses one abort reason for the signals it aborts. Every test
// starts from a freshly evaluated router module, as a page load does.
beforeEach(() => {
  vi.resetModules()
})

async function setup(
  aboutBeforeLoad?: (context: { abortController: AbortController }) => void,
) {
  const { BaseRootRoute, BaseRoute } = await import('../src')
  const { createTestRouter } = await import('./routerTestUtils')
  const signals: Array<AbortSignal> = []
  const loader = ({
    abortController,
  }: {
    abortController: AbortController
  }) => {
    signals.push(abortController.signal)
    return null
  }
  const rootRoute = new BaseRootRoute({})
  const homeRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })
  const aboutRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/about',
    beforeLoad: aboutBeforeLoad,
  })
  const postsRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    gcTime: 0,
    loader,
  })
  const usersRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/users',
    gcTime: 0,
    loader,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      aboutRoute,
      postsRoute,
      usersRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return { router, signals }
}

test('unloaded loader signals are aborted with an AbortError', async () => {
  const { router, signals } = await setup()

  await router.navigate({ to: '/posts' })
  await router.navigate({ to: '/users' })
  await router.navigate({ to: '/' })

  expect(signals).toHaveLength(2)
  for (const signal of signals) {
    expect(signal.aborted).toBe(true)
    expect(signal.reason.name).toBe('AbortError')
  }
})

test("a hook's own abort reason is not reused for other signals", async () => {
  // The first signal the router wants to abort was already aborted by its hook.
  const { router, signals } = await setup(({ abortController }) => {
    abortController.abort('mine')
  })
  await router.preloadRoute({ to: '/about' })

  await router.navigate({ to: '/posts' })
  await router.navigate({ to: '/' })

  expect(signals).toHaveLength(1)
  expect(signals[0]!.aborted).toBe(true)
  expect(signals[0]!.reason.name).toBe('AbortError')
})
