import { expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  isNotFoundMatch,
  notFound,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

test('a replacement during component preload cancels the unstarted refresh', async () => {
  const loader = vi.fn(() => 'initial')
  const preload = vi
    .fn()
    .mockReturnValueOnce(undefined)
    .mockImplementation(() => {
      void router.navigate({ to: '/other' })
    })
  const root = new BaseRootRoute({})
  const child = new BaseRoute({
    getParentRoute: () => root,
    path: 'child',
    shouldReload: true,
    loader,
    component: Object.assign(() => null, { preload }),
  })
  const other = new BaseRoute({ getParentRoute: () => root, path: 'other' })
  const router = createTestRouter({
    routeTree: root.addChildren([child, other]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
  })
  await router.load()
  await router.load()
  expect(router.state.location.pathname).toBe('/other')
  expect(loader).toHaveBeenCalledOnce()
})

test('a pending import can unblock a redirecting refresh after a foreground error', async () => {
  const pending = createControlledPromise<void>()
  const release = createControlledPromise<void>()
  const failure = new Error('pending import')
  const root = new BaseRootRoute({})
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: 'parent',
    loader: {
      staleReloadMode: 'blocking',
      handler: vi
        .fn()
        .mockReturnValueOnce('parent')
        .mockRejectedValue(new Error('refresh')),
    },
    onError: () => pending.reject(failure),
  })
  const onError = vi.fn(() => release.resolve())
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    pendingComponent: Object.assign(() => null, {
      preload: vi.fn().mockReturnValueOnce(undefined).mockReturnValue(pending),
    }),
    onError,
    loader: vi
      .fn()
      .mockReturnValueOnce('child')
      .mockImplementation(async () => {
        await release
        throw redirect({ to: '/login' })
      }),
  })
  const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
  const router = createTestRouter({
    routeTree: root.addChildren([parent.addChildren([child]), login]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
  })
  await router.load()
  const refresh = router.invalidate()
  try {
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure),
    )
  } finally {
    release.resolve()
    await refresh
  }
  expect(router.state.location.pathname).toBe('/login')
})

test('a late page cannot hide a child error behind a stale layout', async () => {
  const page = createControlledPromise<void>()
  const failed = createControlledPromise<void>()
  const childFailure = new Error('child')
  const root = new BaseRootRoute({})
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: 'layout',
    shouldReload: true,
    component: Object.assign(() => null, {
      preload: vi.fn().mockReturnValueOnce(undefined).mockReturnValue(page),
    }),
    loader: {
      staleReloadMode: 'blocking',
      handler: async ({ preload }) => {
        if (preload) {
          return 'accepted'
        }
        await failed
        throw new Error('refresh')
      },
    },
    onError: () => setTimeout(() => page.resolve(), 0),
  })
  const child = new BaseRoute({
    getParentRoute: () => layout,
    path: 'child',
    loader: () => {
      throw childFailure
    },
    onError: () => failed.resolve(),
    errorComponent: () => null,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([layout.addChildren([child])]),
    history: createMemoryHistory(),
  })
  await router.preloadRoute({ to: '/layout' })
  await router.navigate({ to: '/layout/child' })
  expect(router.state.matches[1]).toMatchObject({
    status: 'success',
    loaderData: 'accepted',
  })
  expect(router.state.matches[2]?.error).toBe(childFailure)
})

test.each(['options', 'component'])(
  'a refresh shares the %s failure without reporting it twice',
  async (source) => {
    const refresh = createControlledPromise<void>()
    const page = createControlledPromise<void>()
    const pending = createControlledPromise<void>()
    const error = new Error('layout unavailable')
    const preloadPage = vi
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined)
    const preloadPending = vi
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined)
    const lazy = vi.fn(async () => {
      throw error
    })
    const onError = vi.fn()
    const head = vi.fn(() => ({}))
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: 'layout',
      shouldReload: true,
      loader: async ({ preload }) => {
        if (preload) {
          return 'ready'
        }
        await refresh
        throw notFound({ routeId: child.id })
      },
      errorComponent: () => null,
      component: Object.assign(() => null, { preload: preloadPage }),
      pendingComponent: Object.assign(() => null, { preload: preloadPending }),
      onError,
      head,
    })
    if (source === 'options') {
      layout.lazy(lazy)
    }
    const child = new BaseRoute({
      getParentRoute: () => layout,
      path: 'child',
      notFoundComponent: () => null,
      loader:
        source === 'component'
          ? () => {
              throw new Error('child')
            }
          : undefined,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([child])]),
      history: createMemoryHistory(),
    })
    const to = '/layout/child'
    await router.load()
    await router.preloadRoute({ to: source === 'options' ? to : '/layout' })
    onError.mockClear()
    lazy.mockClear()
    preloadPage.mockClear()
    preloadPending.mockClear()
    if (source === 'component') {
      preloadPage.mockReturnValue(page)
      preloadPending.mockReturnValue(pending)
    }
    const navigation = router.navigate({ to })
    if (source === 'component') {
      await vi.waitFor(() => expect(preloadPending).toHaveBeenCalledOnce())
      pending.reject(new Error('pending'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      page.reject(error)
    }
    await navigation
    expect(router.state.matches[1]?.error).toBe(error)
    head.mockClear()
    refresh.resolve()
    await vi.waitFor(() => expect(head).toHaveBeenCalledOnce())
    expect(router.state.matches[1]).toMatchObject({ status: 'error', error })
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(source === 'options' ? lazy : preloadPage).toHaveBeenCalledOnce()
  },
)

test.each(['success', 'error', 'notFound'] as const)(
  'departure after a background %s preserves lifecycle membership and current data',
  async (outcome) => {
    let revision = 0
    const onLeave = vi.fn()
    const childOnLeave = vi.fn()
    const rootRoute = new BaseRootRoute({})
    const parentRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: () => {
        revision++
        if (revision > 1 && outcome !== 'success') {
          throw outcome === 'error' ? new Error('reload failed') : notFound()
        }
        return revision
      },
      errorComponent: () => null,
      notFoundComponent: () => null,
      onLeave,
    })
    const childRoute = new BaseRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      onLeave: childOnLeave,
    })
    const otherRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
    })
    const history = createMemoryHistory({ initialEntries: ['/parent/child'] })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([
        parentRoute.addChildren([childRoute]),
        otherRoute,
      ]),
      history,
    })
    try {
      await router.load()
      await router.invalidate()
      await expect.poll(() => router.state.matches[1]?.status).toBe(outcome)
      if (outcome === 'success') {
        await expect.poll(() => router.state.matches[1]?.loaderData).toBe(2)
      }
      expect(childOnLeave).not.toHaveBeenCalled()
      await router.navigate({ to: '/other' })
      expect(childOnLeave).toHaveBeenCalledOnce()
      expect(onLeave).toHaveBeenCalledOnce()
      expect(onLeave.mock.calls[0]![0]).toMatchObject({
        status: outcome,
        ...(outcome === 'success' && { loaderData: 2 }),
      })
      await router.invalidate()
      expect(childOnLeave).toHaveBeenCalledOnce()
    } finally {
      history.destroy()
    }
  },
)

test('a background boundary keeps the matched branch and its lifecycle stable', async () => {
  let parentLoads = 0
  const parentError = new Error('parent background reload failed')
  const childOnEnter = vi.fn()
  const childOnLeave = vi.fn()

  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => {
      if (++parentLoads === 2) {
        throw parentError
      }
      return `parent data ${parentLoads}`
    },
    errorComponent: () => null,
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: () => {
      return 'child data'
    },
    onEnter: childOnEnter,
    onLeave: childOnLeave,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
  })

  await router.load()
  await router.invalidate()

  await expect.poll(() => router.state.matches[1]?.status).toBe('error')

  expect(router.state.matches.map((match) => match.routeId)).toEqual([
    rootRoute.id,
    parentRoute.id,
    childRoute.id,
  ])
  expect(router.state.matches[1]).toMatchObject({
    status: 'error',
    error: parentError,
  })
  expect(router.state.matches[2]).toMatchObject({
    status: 'success',
    loaderData: 'child data',
  })
  expect(childOnEnter).toHaveBeenCalledTimes(1)
  expect(childOnLeave).not.toHaveBeenCalled()

  await router.invalidate()
  await expect.poll(() => router.state.matches[1]?.status).toBe('success')
  expect(childOnEnter).toHaveBeenCalledTimes(1)
  expect(childOnLeave).not.toHaveBeenCalled()
})

test('a background notFound stays private until its parent boundary is ready', async () => {
  const boundaryReady = createControlledPromise<void>()
  const ParentNotFound = Object.assign(() => null, {
    preload: () => boundaryReady,
  })
  let childLoads = 0

  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    notFoundComponent: ParentNotFound,
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: () => {
      if (++childLoads > 1) {
        throw notFound()
      }
      return 'initial child data'
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
  })

  await router.load()
  await router.invalidate({
    filter: (match) => match.routeId === childRoute.id,
  })
  await vi.waitFor(() => expect(childLoads).toBe(2))

  expect(router.state.matches.map((match) => match.status)).toEqual([
    'success',
    'success',
    'success',
  ])

  boundaryReady.resolve()
  await vi.waitFor(() => {
    expect(router.state.matches.map((match) => match.routeId)).toEqual([
      rootRoute.id,
      parentRoute.id,
      childRoute.id,
    ])
    expect(router.state.matches.find(isNotFoundMatch)).toMatchObject({
      routeId: parentRoute.id,
      status: 'success',
    })
    expect(router.state.matches[2]?.status).toBe('success')
  })
})

test.each(['layout', 'hidden'] as const)(
  'only a visible layout can publish its refresh after a child error (%s)',
  async (owner) => {
    const refresh = createControlledPromise<string>()
    const error = new Error('offline')
    const loader = vi
      .fn()
      .mockReturnValueOnce('old')
      .mockReturnValueOnce(refresh)
    const root = new BaseRootRoute({ errorComponent: () => null })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: 'posts',
      loader,
      shouldReload: () => refresh.status === 'pending',
      errorComponent: owner === 'layout' ? () => null : undefined,
    })
    const item = new BaseRoute({
      getParentRoute: () => layout,
      path: 'item',
      loader: () => {
        throw error
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([item])]),
      history: createMemoryHistory({ initialEntries: ['/posts'] }),
    })
    await router.load()
    await router.navigate({ to: '/posts/item' })
    const index = owner === 'layout' ? 1 : 0
    expect(router.state.matches[index]?.error).toBe(error)
    if (owner === 'layout') {
      refresh.resolve('new')
      await expect.poll(() => router.state.matches[1]?.loaderData).toBe('new')
    } else {
      refresh.reject(redirect({ to: '/' }))
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      expect(router.state.location.pathname).toBe('/posts/item')
      expect(router.state.matches[1]).toMatchObject({
        status: 'success',
        loaderData: 'old',
      })
    }
    expect(router.state.matches[index]?.error).toBe(error)
    await router.navigate({ to: '/posts' })
    expect(router.state.matches[index]?.error).toBeUndefined()
    expect(loader).toHaveBeenCalledTimes(2)
  },
)

test('foreground supersession aborts every loader in a background batch', async () => {
  let parentLoads = 0
  let childLoads = 0
  const backgroundSignals: Array<AbortSignal> = []

  const waitForAbort = (signal: AbortSignal) =>
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        },
        { once: true },
      )
    })

  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: ({ abortController }) => {
      if (++parentLoads > 1) {
        backgroundSignals.push(abortController.signal)
        return waitForAbort(abortController.signal)
      }
      return 'initial parent data'
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/child',
    loader: ({ abortController }) => {
      if (++childLoads > 1) {
        backgroundSignals.push(abortController.signal)
        return waitForAbort(abortController.signal)
      }
      return 'initial child data'
    },
  })
  const otherRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([
      parentRoute.addChildren([childRoute]),
      otherRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
  })

  await router.load()
  const revalidation = router.invalidate()
  await vi.waitFor(() => expect(backgroundSignals).toHaveLength(2))

  await router.navigate({ to: '/other' })
  await revalidation

  expect(backgroundSignals[0]).not.toBe(backgroundSignals[1])
  expect(backgroundSignals.every((signal) => signal.aborted)).toBe(true)
  expect(router.state.matches.at(-1)?.routeId).toBe(otherRoute.id)
})
