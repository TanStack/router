import { createMemoryHistory } from '@tanstack/history'
import { expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  isNotFound,
  isNotFoundMatch,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'

test.each([false, true])(
  'a required layout import redirects even with an eager component (server=%s)',
  async (isServer) => {
    const root = new BaseRootRoute({})
    const failure = new Error('failed to load options')
    const lazy = vi.fn(async () => {
      throw failure
    })
    const onError = vi.fn(() => {
      throw redirect({ to: '/login' })
    })
    const parent = new BaseRoute({
      getParentRoute: () => root,
      path: 'parent',
      component: () => null,
      onError,
    }).lazy(lazy)
    const child = new BaseRoute({
      getParentRoute: () => parent,
      path: 'child',
      loader: () => notFound(),
      notFoundComponent: () => null,
    })
    const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
    const path = '/parent/child'
    const router = createTestRouter({
      routeTree: root.addChildren([parent.addChildren([child]), login]),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer,
    })
    if (isServer) {
      expect(
        (await loadServerResponse(router, path)).headers.get('Location'),
      ).toBe('/login')
    } else {
      await router.load()
      expect(router.state.location.pathname).toBe('/login')
    }
    expect(lazy).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
  },
)

test.each(['beforeLoad', 'loader'] as const)(
  'keeps the handling layout and skips hidden routes after a %s failure',
  async (hook) => {
    for (const failure of [
      new Error('offline'),
      undefined,
      Object.freeze(notFound({ data: 'item' })),
    ]) {
      const missing = isNotFound(failure)
      const root = new BaseRootRoute({})
      const loader = vi.fn(() => undefined)
      const section = new BaseRoute({
        getParentRoute: () => root,
        path: 'section',
        loader,
        shouldReload: false,
        errorComponent: () => null,
        notFoundComponent: () => null,
      })
      const onEnter = vi.fn()
      const group = new BaseRoute({
        getParentRoute: () => section,
        path: 'group',
        onEnter,
      })
      const onError = vi.fn()
      const item = new BaseRoute({
        getParentRoute: () => group,
        path: 'item',
        onError,
        [hook]: () => {
          throw failure
        },
      })
      const other = new BaseRoute({
        getParentRoute: () => section,
        path: 'other',
      })
      const path = '/section/group/item'
      const options = {
        routeTree: root.addChildren([
          section.addChildren([group.addChildren([item]), other]),
        ]),
        defaultErrorComponent: () => null,
        defaultNotFoundComponent: () => null,
      }
      for (const isServer of [false, true]) {
        const router = createTestRouter({
          ...options,
          history: createMemoryHistory({ initialEntries: [path] }),
          isServer,
        })
        if (isServer) {
          const response = await loadServerResponse(router, path)
          expect(response.status).toBe(missing ? 404 : 500)
        } else {
          await router.load()
        }
        const layout = router.state.matches[1]!
        expect(layout.status).toBe('success')
        expect(isNotFoundMatch(layout)).toBe(missing)
        expect(layout.error).toEqual(
          missing ? { ...failure, routeId: section.id } : failure,
        )
        expect(onEnter).not.toHaveBeenCalled()
        if (!isServer) {
          await router.navigate({ to: '/section/other' })
          expect(router.state.matches[1]!.error).toBeUndefined()
          expect(loader).toHaveBeenCalledOnce()
        }
      }
      expect(onError).toHaveBeenCalledTimes(missing ? 0 : 2)
    }
  },
)
