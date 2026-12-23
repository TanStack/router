import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

async function setup() {
  const loader = vi.fn(() => ({}))
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    validateSearch: (s: Record<string, unknown>) => ({ tab: s.tab }),
    loader,
  })
  const router: any = createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  const go = (tab?: string) =>
    router.navigate({ to: '/', search: tab ? { tab } : {} })
  // Stale reloads run in the background, so give them time to start.
  const settle = () => new Promise((r) => setTimeout(r, 50))
  return { loader, go, settle }
}

test('returning before a navigation resolves does not reload', async () => {
  const { loader, go, settle } = await setup()
  void go('people')
  await go()
  await settle()
  expect(loader).toHaveBeenCalledTimes(1)
})

test('repeating a pending navigation does not reload', async () => {
  const { loader, go, settle } = await setup()
  void go('people')
  await go('people')
  await settle()
  expect(loader).toHaveBeenCalledTimes(1)
})