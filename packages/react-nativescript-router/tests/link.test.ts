import { createRootRoute, createRoute } from '@tanstack/react-router'
import { expect, test, vi } from 'vitest'
import { isNativeScriptLinkActive } from '../src/Link'
import { createNativeScriptRouter } from '../src/router'

vi.mock('@nativescript/core/abortcontroller', () => ({
  AbortController: globalThis.AbortController,
  AbortSignal: globalThis.AbortSignal,
}))
vi.mock('@nativescript/core/utils', () => ({
  openUrlAsync: vi.fn(),
}))

test('resolves relative-search destinations from the location being tested', async () => {
  const rootRoute = createRootRoute()
  const searchRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/search',
    validateSearch: (search: Record<string, unknown>) => ({
      q: String(search.q ?? ''),
    }),
  })
  const router = createNativeScriptRouter({
    routeTree: rootRoute.addChildren([searchRoute]),
    initialPath: '/search?q=a',
  })
  await router.load()
  const firstLocation = router.state.location

  await router.navigate({ to: '/search', search: { q: 'b' } })
  const secondLocation = router.state.location
  expect(secondLocation.search).toEqual({ q: 'b' })

  for (const location of [firstLocation, secondLocation]) {
    expect(
      isNativeScriptLinkActive(
        router,
        location,
        { to: '/search', search: true },
        undefined,
      ),
    ).toBe(true)
    expect(
      isNativeScriptLinkActive(router, location, { search: true }, undefined),
    ).toBe(true)
  }
  expect(
    isNativeScriptLinkActive(
      router,
      firstLocation,
      { to: '/search', search: { q: 'b' } },
      undefined,
    ),
  ).toBe(false)
})
