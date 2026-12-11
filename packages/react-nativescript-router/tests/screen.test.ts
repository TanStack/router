import { createRootRoute, createRoute } from '@tanstack/react-router'
import { describe, expect, test, vi } from 'vitest'
import { createNativeScriptRouter } from '../src/router'
import { createNativeScreenSnapshot, getNativeStackAction } from '../src/screen'
import type { NativeScreenSnapshot } from '../src/screen'

vi.mock('@nativescript/core/abortcontroller', () => ({
  AbortController: globalThis.AbortController,
  AbortSignal: globalThis.AbortSignal,
}))
vi.mock('@nativescript/core/utils', () => ({
  openUrlAsync: vi.fn(),
}))

function screen(
  historyIndex: number,
  locationKey: string,
  href: string,
  revision = 1,
): NativeScreenSnapshot {
  return {
    historyIndex,
    locationKey,
    href,
    revision,
    state: {} as NativeScreenSnapshot['state'],
    routeContext: {} as NativeScreenSnapshot['routeContext'],
    routeOptions: {},
  }
}

describe('getNativeStackAction', () => {
  test.each([
    [undefined, screen(0, 'root', '/'), 'initialize'],
    [screen(0, 'root', '/'), screen(1, 'details', '/details'), 'push'],
    [screen(2, 'two', '/two'), screen(0, 'root', '/'), 'pop'],
    [screen(1, 'old', '/one'), screen(1, 'new', '/two'), 'replace'],
    [screen(1, 'same', '/one'), screen(1, 'same', '/one?tab=2'), 'update'],
    [screen(1, 'same', '/one'), screen(1, 'same', '/one', 2), 'update'],
    [screen(1, 'same', '/one'), screen(1, 'same', '/one'), 'none'],
  ] as const)('%s -> %s is %s', (current, next, expected) => {
    expect(getNativeStackAction(current, next)).toBe(expected)
  })
})

describe('createNativeScreenSnapshot', () => {
  test('uses the committed history entry for a masked location', async () => {
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
    })
    const photoRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$photoId',
    })
    const router = createNativeScriptRouter({
      routeTree: rootRoute.addChildren([indexRoute, photoRoute]),
    })
    await router.load()

    await router.navigate({
      to: '/photos/$photoId',
      params: { photoId: '42' },
      mask: { to: '/' },
    })

    expect(router.history.location.state.__TSR_index).toBe(1)
    expect(router.state.location.pathname).toBe('/photos/42')
    const snapshot = createNativeScreenSnapshot(router, router.state)
    expect(snapshot).toMatchObject({
      historyIndex: 1,
      locationKey: router.history.location.state.__TSR_key,
    })
  })
})
