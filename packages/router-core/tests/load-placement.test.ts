import { createMemoryHistory } from '@tanstack/history'
import { expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  isNotFound,
  isNotFoundMatch,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
import type { AnyRouteMatch } from '../src'

test('a targeted miss does not make an interrupted layout refresh fresh', async () => {
  const gate = createControlledPromise<string>()
  const loader = vi
    .fn()
    .mockReturnValueOnce('old')
    .mockReturnValueOnce(gate)
    .mockReturnValue('new')
  const root = new BaseRootRoute({})
  const section = new BaseRoute({
    getParentRoute: () => root,
    path: 'section',
    staleTime: Infinity,
    loader,
    notFoundComponent: () => null,
  })
  const item = new BaseRoute({
    getParentRoute: () => section,
    path: 'item',
    loader: {
      staleReloadMode: 'blocking',
      handler: vi
        .fn()
        .mockReturnValueOnce('ok')
        .mockImplementation(() => {
          throw notFound({ routeId: section.id })
        }),
    },
  })
  const outside = new BaseRoute({ getParentRoute: () => root, path: 'outside' })
  const router = createTestRouter({
    routeTree: root.addChildren([section.addChildren([item]), outside]),
    history: createMemoryHistory({ initialEntries: ['/section/item'] }),
  })
  await router.load()
  await router.invalidate()
  expect(router.state.matches[1]?.status).toBe('notFound')
  await router.navigate({ to: '/outside' })
  gate.resolve('superseded')
  await router.navigate({ to: '/section' })
  await expect.poll(() => router.state.matches[1]?.loaderData).toBe('new')
})

test.each(['error', 'missing', 'targeted'] as const)(
  'leaving a child %s caches only the successful layout result',
  async (kind) => {
    const root = new BaseRootRoute({})
    const loader = vi.fn(() => (kind === 'targeted' ? undefined : 'ready'))
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      staleTime: Infinity,
      gcTime: Infinity,
      loader,
      errorComponent: () => null,
      notFoundComponent: () => null,
    })
    const item = new BaseRoute({
      getParentRoute: () => section,
      path: 'item',
      loader: () => {
        if (kind === 'error') {
          throw new Error('offline')
        }
        throw notFound({
          routeId: kind === 'targeted' ? section.id : undefined,
          data: 'missing',
        })
      },
    })
    const other = new BaseRoute({
      getParentRoute: () => section,
      path: 'other',
    })
    const outside = new BaseRoute({
      getParentRoute: () => root,
      path: 'outside',
    })
    const router = createTestRouter({
      routeTree: root.addChildren([
        section.addChildren([item, other]),
        outside,
      ]),
      history: createMemoryHistory({ initialEntries: ['/section/item'] }),
    })
    await router.load()
    const active = router.state.matches[1]!
    expect(active.error).toBeDefined()
    await router.navigate({ to: '/outside' })
    const cached: Array<AnyRouteMatch> = []
    router.clearCache({
      filter(match) {
        if (match.routeId === section.id) {
          cached.push(match)
        }
        return false
      },
    })
    expect(cached).toHaveLength(1)
    expect(cached[0]).toMatchObject({
      status: 'success',
      error: undefined,
      loaderData: active.loaderData,
    })
    expect(isNotFoundMatch(cached[0]!)).toBe(false)
    expect(active.error).toBeDefined()
    await router.navigate({ to: '/section/other' })
    expect(router.state.matches[1]?.error).toBeUndefined()
    expect(loader).toHaveBeenCalledOnce()
  },
)

test('a child miss leaves the accepted parent loader snapshot unchanged', async () => {
  let parent: AnyRouteMatch | undefined
  const root = new BaseRootRoute({
    loader: () => 'ready',
    notFoundComponent: () => null,
  })
  const child = new BaseRoute({
    getParentRoute: () => root,
    path: '/',
    loader: async ({ parentMatchPromise }) => {
      parent = await parentMatchPromise
      throw notFound()
    },
  })
  const router = createTestRouter({ routeTree: root.addChildren([child]) })
  await router.load()
  expect(isNotFoundMatch(router.state.matches[0]!)).toBe(true)
  expect(parent?.loaderData).toBe('ready')
  expect(isNotFoundMatch(parent!)).toBe(false)
})

test('a failed loader behind a displaced URL miss needs its first result before reload policy applies', async () => {
  const root = new BaseRootRoute({ errorComponent: () => null })
  const loader = vi
    .fn(() => 'ready')
    .mockImplementationOnce(() => {
      throw new Error('offline')
    })
  const shouldReload = vi.fn(() => {
    throw new Error('nothing to reload')
  })
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts',
    loader,
    shouldReload,
  })
  const valid = new BaseRoute({ getParentRoute: () => posts, path: 'valid' })
  const router = createTestRouter({
    routeTree: root.addChildren([posts.addChildren([valid])]),
    history: createMemoryHistory({ initialEntries: ['/posts/unknown'] }),
  })
  await router.load()
  await router.navigate({ to: '/posts/valid' })
  expect(shouldReload).not.toHaveBeenCalled()
  expect(router.state.matches[1]?.loaderData).toBe('ready')
})

test.each([
  [true, false, 'loader'],
  [true, true, 'loader'],
  [false, false, 'loader'],
  [false, true, 'loader'],
  [true, true, 'beforeLoad'],
  [false, true, 'beforeLoad'],
] as const)(
  'required layout reports its original import failure (server=%s, retry=%s, hook=%s)',
  async (isServer, retry, hook) => {
    const gate = createControlledPromise<void>()
    const started = createControlledPromise<void>()
    const ready = createControlledPromise<void>()
    const cause = new Error('section import')
    const root = new BaseRootRoute({}).lazy(async () => {
      await gate
      return { options: { id: '__root__' } }
    })
    const onError = vi.fn(() => {
      throw redirect({ to: '/login' })
    })
    const lazy = vi
      .fn(async () => ({ options: { id: '/section' } }))
      .mockImplementationOnce(async () => {
        started.resolve()
        await ready
        throw cause
      })
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      onError,
    }).lazy(lazy)
    const item = new BaseRoute({
      getParentRoute: () => section,
      path: 'item',
      [hook]: () => {
        throw hook === 'loader' ? new Error('item') : notFound()
      },
    })
    const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
    const path = '/section/item'
    const router = createTestRouter({
      routeTree: root.addChildren([section.addChildren([item]), login]),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer,
    })
    const load = isServer ? loadServerResponse(router, path) : router.load()
    await started
    const joined = router.loadRouteChunk(section)
    ready.resolve()
    await expect(joined).rejects.toBe(cause)
    if (retry) {
      await router.loadRouteChunk(section)
    }
    gate.resolve()
    const response = await load
    expect(
      response?.headers.get('Location') ?? router.state.location.pathname,
    ).toBe('/login')
    expect(onError).toHaveBeenCalledExactlyOnceWith(cause)
    expect(lazy).toHaveBeenCalledTimes(retry ? 2 : 1)
  },
)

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
