import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

function setupRouter({
  initialEntry,
  trailingSlash,
}: {
  initialEntry: string
  trailingSlash?: 'preserve'
}) {
  const rootRoute = new BaseRootRoute()
  const routeTree = rootRoute.addChildren([
    new BaseRoute({ getParentRoute: () => rootRoute, path: '/about' }),
    new BaseRoute({ getParentRoute: () => rootRoute, path: '/docs' }),
  ])
  const history = createMemoryHistory({ initialEntries: [initialEntry] })
  const router = createTestRouter({
    routeTree,
    history,
    trailingSlash,
  })
  return { router, history }
}

describe('#9351 commitLocation trailing-slash changes', () => {
  test('preserve mode: navigating /about -> /about/ updates history', async () => {
    const { router, history } = setupRouter({
      initialEntry: '/about',
      trailingSlash: 'preserve',
    })
    await router.load()

    await router.navigate({ to: '/about/' })

    expect(history.location.href).toBe('/about/')
  })

  test('preserve mode: navigating /about/ -> /about updates history', async () => {
    const { router, history } = setupRouter({
      initialEntry: '/about/',
      trailingSlash: 'preserve',
    })
    await router.load()

    await router.navigate({ to: '/about' })

    expect(history.location.href).toBe('/about')
  })

  test('hash ending in / is a different location', async () => {
    const { router, history } = setupRouter({
      initialEntry: '/docs#section',
    })
    await router.load()

    await router.navigate({ to: '/docs', hash: 'section/' })

    expect(history.location.href).toBe('/docs#section/')
  })
})
