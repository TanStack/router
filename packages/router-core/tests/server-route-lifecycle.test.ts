import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

test('server match readers share one snapshot per request', async () => {
  const root = new BaseRootRoute({})
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/$id',
    loader: ({ params }) => params.id,
  })
  const routeTree = root.addChildren([page])
  await Promise.all(
    ['a', 'b'].map(async (id) => {
      const router = createTestRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [`/${id}`] }),
        isServer: true,
      })
      const reader = router.stores.getMatchStore(page.id)
      expect(reader.get()).toBeUndefined()
      await router.load()
      const { matches } = router.state
      expect(router.stores.ids.get()).toEqual([root.id, page.id])
      expect(matches[1]?.loaderData).toBe(id)
      expect(reader.get()).toBe(matches[1])
      expect(router.state.matches).toBe(matches)
    }),
  )
})

test('server onEnter runs after loaded matches are published', async () => {
  const events: Array<string> = []
  const onEnter = vi.fn((match) => {
    expect(router.state.matches.at(-1)).toBe(match)
    events.push(`enter:${match.routeId}:${match.loaderData}`)
  })
  const rootRoute = new BaseRootRoute({})
  const fooRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/foo',
    beforeLoad: () => {
      events.push('beforeLoad:/foo')
      return { ready: true }
    },
    loader: ({ context }) => {
      events.push(`loader:/foo:${context.ready}`)
      return 'foo data'
    },
    onEnter,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([fooRoute]),
    isServer: true,
  })

  expect((await loadServerResponse(router, '/foo')).status).toBe(200)
  expect(events).toEqual([
    'beforeLoad:/foo',
    'loader:/foo:true',
    `enter:${fooRoute.id}:foo data`,
  ])
  expect(onEnter).toHaveBeenCalledWith(
    expect.objectContaining({
      routeId: fooRoute.id,
      status: 'success',
      loaderData: 'foo data',
      context: expect.objectContaining({ ready: true }),
    }),
  )
})
