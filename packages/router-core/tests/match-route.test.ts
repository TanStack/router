import { describe, expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

async function createRouter(
  initialEntry: string,
  caseSensitive: boolean | undefined,
) {
  const rootRoute = new BaseRootRoute({})
  const aboutRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/About',
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([aboutRoute]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    caseSensitive,
  })
  await router.load()
  return router
}

describe('matchRoute and the router caseSensitive option', () => {
  test('does not match a different casing when the router is case sensitive', async () => {
    const router = await createRouter('/about', true)
    expect(router.matchRoute({ to: '/About' })).toBe(false)
  })

  test('matches the same casing when the router is case sensitive', async () => {
    const router = await createRouter('/About', true)
    expect(router.matchRoute({ to: '/About' })).toEqual({})
  })

  test('matches a different casing when the router is not case sensitive', async () => {
    const router = await createRouter('/about', undefined)
    expect(router.matchRoute({ to: '/About' })).toEqual({})
  })

  test('the deprecated caseSensitive option of the call wins over the router option', async () => {
    const sensitiveRouter = await createRouter('/about', true)
    expect(
      sensitiveRouter.matchRoute({ to: '/About' }, { caseSensitive: false }),
    ).toEqual({})

    const insensitiveRouter = await createRouter('/about', false)
    expect(
      insensitiveRouter.matchRoute({ to: '/About' }, { caseSensitive: true }),
    ).toBe(false)
  })
})
