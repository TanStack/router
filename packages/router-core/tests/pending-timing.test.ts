import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, notFound, redirect } from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { AnyRouter } from '../src'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Reports every update as rendered, like a framework adapter. */
function renderUpdates(router: AnyRouter) {
  router.startTransition = async (publish) => {
    publish()
    return true
  }
}

function setup(
  options: {
    guardMs?: number
    loaderMs?: number
    pendingMs?: number
    pendingMinMs?: number
  } = {},
) {
  const {
    guardMs = 0,
    loaderMs = 1000,
    pendingMs = 100,
    pendingMinMs = 0,
  } = options
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  // Has no pending component of its own.
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: '/parent',
    beforeLoad: () => (guardMs ? wait(guardMs) : undefined),
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: '/child',
    validateSearch: (search: Record<string, unknown>) => ({
      revision: Number(search.revision ?? 0),
    }),
    loader: () => wait(loaderMs),
    gcTime: 0,
    pendingMs,
    pendingMinMs,
    pendingComponent: () => null,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, parent.addChildren([child])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const visit = (revision: number) =>
    router.navigate({ to: '/parent/child', search: { revision } })
  const shown = () => {
    const match = router.state.matches.at(-1)!
    return match.routeId === child.id
      ? [match.status, match.search.revision]
      : match.routeId
  }
  return { router, visit, shown, home }
}

describe('pending UI timing', () => {
  test.each([
    { revisits: 0, name: 'a single navigation' },
    { revisits: 1, name: 'a navigation that replaces another one' },
    { revisits: 3, name: 'a navigation that replaces several others' },
  ])(
    'a page shows its pending UI below a parent without one: $name',
    async ({ revisits }) => {
      const { router, visit, shown, home } = setup({ guardMs: 10 })
      await router.load()

      let navigation = visit(0)
      for (let revision = 1; revision <= revisits; revision++) {
        await vi.advanceTimersByTimeAsync(20)
        navigation = visit(revision)
      }
      const elapsed = revisits * 20

      // A replacement keeps the time at which the first navigation asked for it.
      await vi.advanceTimersByTimeAsync(99 - elapsed)
      expect(shown()).toBe(home.id)
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual(['pending', revisits])

      await vi.runAllTimersAsync()
      await navigation
      expect(shown()).toEqual(['success', revisits])
    },
  )

  test.each(['beforeLoad', 'validateSearch'] as const)(
    'a page shows its pending UI while the file with its error view loads after a failed %s',
    async (hook) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        pendingMs: 100,
        pendingComponent: () => null,
        [hook]: () => {
          throw new Error('unavailable')
        },
      }).lazy(async () => {
        await wait(1000)
        return { options: { errorComponent: () => null } } as any
      })
      const router = createTestRouter({
        routeTree: root.addChildren([home, page]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      await router.load()
      const shown = () => {
        const { routeId, status } = router.state.matches.at(-1)!
        return [routeId, status]
      }

      const navigation = router.navigate({ to: '/page' })
      await vi.advanceTimersByTimeAsync(99)
      expect(shown()).toEqual([home.id, 'success'])
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual([page.id, 'pending'])

      await vi.runAllTimersAsync()
      await navigation
      expect(shown()).toEqual([page.id, 'error'])
    },
  )

  test('visible pending UI follows a replacement navigation once its parent is ready', async () => {
    const { router, visit, shown } = setup({ guardMs: 10 })
    await router.load()

    void visit(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(shown()).toEqual(['pending', 1])

    const navigation = visit(2)
    await vi.advanceTimersByTimeAsync(5)
    expect(shown()).toEqual(['pending', 1])
    await vi.advanceTimersByTimeAsync(5)
    expect(shown()).toEqual(['pending', 2])

    await vi.runAllTimersAsync()
    await navigation
    expect(shown()).toEqual(['success', 2])
  })

  test('visible pending UI follows a replacement navigation that already has its data', async () => {
    const { router, visit, shown } = setup({ loaderMs: 110, pendingMinMs: 100 })
    renderUpdates(router)
    await router.load()

    void visit(1)
    await vi.advanceTimersByTimeAsync(150)
    expect(shown()).toEqual(['pending', 1])

    const navigation = visit(2)
    await vi.advanceTimersByTimeAsync(0)
    expect(shown()).toEqual(['pending', 2])

    // The replacement does not start pendingMinMs again.
    await vi.advanceTimersByTimeAsync(49)
    expect(shown()).toEqual(['pending', 2])
    await vi.advanceTimersByTimeAsync(1)
    await navigation
    expect(shown()).toEqual(['success', 2])
  })

  test.each<{ name: string; options: Record<string, unknown> }>([
    {
      name: 'a layout',
      options: { pendingMs: 10, pendingComponent: () => null },
    },
    {
      name: 'a layout whose component is a chunk',
      options: {
        component: Object.assign(() => null, {
          preload: () => Promise.resolve(),
        }),
      },
    },
  ])(
    '$name above a loading page stays while a newer navigation runs its guard again',
    async ({ options }) => {
      let guardMs = 0
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/app',
        beforeLoad: () => wait(guardMs),
        ...options,
      })
      const [one, two] = (['/one', '/two'] as const).map(
        (path) =>
          new BaseRoute({
            getParentRoute: () => layout,
            path,
            loader: () => wait(1000),
            pendingMs: 10,
            pendingComponent: () => null,
          }),
      )
      const router = createTestRouter({
        routeTree: root.addChildren([home, layout.addChildren([one!, two!])]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      renderUpdates(router)
      await router.load()
      const shown = () =>
        router.state.matches
          .slice(1)
          .map((match) => `${match.routeId} ${match.status}`)

      void router.navigate({ to: '/app/one' })
      await vi.advanceTimersByTimeAsync(200)
      expect(shown()).toEqual(['/app success', '/app/one pending'])

      guardMs = 100
      const navigation = router.navigate({ to: '/app/two' })
      await vi.advanceTimersByTimeAsync(50)
      expect(shown()).toEqual(['/app success', '/app/one pending'])

      await vi.advanceTimersByTimeAsync(100)
      expect(shown()).toEqual(['/app success', '/app/two pending'])

      await vi.advanceTimersByTimeAsync(1000)
      await navigation
      expect(shown()).toEqual(['/app success', '/app/two success'])
    },
  )

  test.each([
    { forcePending: false, status: 'success' },
    { forcePending: true, status: 'pending' },
  ])(
    'a visible page is $status while its guard runs again with forcePending: $forcePending',
    async ({ forcePending, status }) => {
      const root = new BaseRootRoute({})
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/',
        beforeLoad: () => wait(1000),
        pendingMs: 0,
        pendingComponent: () => null,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([page]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      renderUpdates(router)
      const load = router.load()
      await vi.advanceTimersByTimeAsync(1000)
      await load
      expect(router.state.matches[1]!.status).toBe('success')

      const reload = router.invalidate({ forcePending })
      await vi.advanceTimersByTimeAsync(500)
      expect(router.state.matches[1]!.status).toBe(status)

      await vi.advanceTimersByTimeAsync(500)
      await reload
      expect(router.state.matches[1]!.status).toBe('success')
    },
  )

  test('a page with a synchronous guard and nothing to load shows no pending UI', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      beforeLoad: () => ({ user: 'user' }),
      pendingMs: 0,
      pendingMinMs: 500,
      pendingComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)
    await router.load()

    const navigation = router.navigate({ to: '/page' })
    await vi.advanceTimersByTimeAsync(0)
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'success',
    })
    await navigation
  })

  test.each<{
    name: string
    pendingMs: number
    layout?: () => Promise<void>
    page: Record<string, unknown>
  }>([
    {
      name: 'its loader reads from a cache',
      pendingMs: 0,
      page: { loader: () => Promise.resolve('data') },
    },
    {
      name: 'its guard reads from a cache',
      pendingMs: 0,
      page: { beforeLoad: () => Promise.resolve({ user: 'user' }) },
    },
    {
      name: 'its loader reads from a cache after the slow guard of a layout',
      pendingMs: 100,
      layout: () => wait(200),
      page: { loader: () => Promise.resolve('data') },
    },
  ])(
    'a page that is ready at once shows no pending UI: $name',
    async ({ pendingMs, layout, page: options }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const parent = new BaseRoute({
        getParentRoute: () => root,
        path: '/parent',
        beforeLoad: layout,
      })
      const page = new BaseRoute({
        getParentRoute: () => parent,
        path: '/page',
        pendingMs,
        pendingComponent: () => null,
        ...options,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([home, parent.addChildren([page])]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      renderUpdates(router)
      await router.load()

      const navigation = router.navigate({ to: '/parent/page' })
      await vi.advanceTimersByTimeAsync(layout ? 200 : 0)
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: page.id,
        status: 'success',
      })
      await navigation
    },
  )

  test('the first page of an app shows its pending UI in the current turn', async () => {
    const root = new BaseRootRoute({})
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      pendingMs: 0,
      pendingComponent: () => null,
      loader: () => wait(100),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)

    const load = router.load()
    // No timer has run yet: the browser cannot have painted an empty page.
    for (let i = 0; i < 20; i++) {
      await Promise.resolve()
    }
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'pending',
    })
    await vi.advanceTimersByTimeAsync(1_000)
    await load
  })

  test('a pending component gets the context of a synchronous beforeLoad', async () => {
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      id: 'layout',
      beforeLoad: () => wait(50),
    })
    const home = new BaseRoute({ getParentRoute: () => layout, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      beforeLoad: () => ({ user: 'user' }),
      loader: () => wait(100),
      pendingMs: 20,
      pendingComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([home, page])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)
    void router.load()
    await vi.advanceTimersByTimeAsync(50)

    const navigation = router.navigate({ to: '/page' })
    // The pending UI follows the guard of the layout in a task of its own.
    await vi.advanceTimersByTimeAsync(51)
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'pending',
      context: { user: 'user' },
    })
    await vi.advanceTimersByTimeAsync(1000)
    await navigation
  })

  test.each<[name: string, end: string, result: () => unknown]>([
    ['a redirect', '/login: success', () => redirect({ to: '/login' })],
    ['an error', '/account: error', () => new Error('No access')],
    ['notFound()', '/account: notFound', () => notFound()],
  ])(
    'a page whose guard ends at once with %s shows no pending UI',
    async (_name, end, result) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const login = new BaseRoute({
        getParentRoute: () => root,
        path: '/login',
      })
      const account = new BaseRoute({
        getParentRoute: () => root,
        path: '/account',
        beforeLoad: () => {
          throw result()
        },
        errorComponent: () => null,
        notFoundComponent: () => null,
        pendingMs: 0,
        pendingComponent: () => null,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([home, login, account]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      await router.load()
      const shown: Array<string> = []
      router.startTransition = async (publish) => {
        publish()
        const match = router.state.matches.at(-1)!
        shown.push(`${match.routeId}: ${match.status}`)
        return true
      }

      await router.navigate({ to: '/account' })
      expect(shown).toEqual([end])
    },
  )

  test('a page whose data is there shows its pending UI while its code loads', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    let code: Promise<void> | undefined
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader: () => 'data',
      component: Object.assign(() => null, {
        preload: () => (code ??= wait(200)),
      }),
      pendingMs: 100,
      pendingComponent: () => null,
    } as any)
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()
    void router.preloadRoute({ to: '/page' as string })
    await vi.advanceTimersByTimeAsync(0)

    const navigation = router.navigate({ to: '/page' as string })
    await vi.advanceTimersByTimeAsync(99)
    expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
    await vi.advanceTimersByTimeAsync(1)
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'pending',
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'success',
      loaderData: 'data',
    })
    await navigation
  })

  test.each<{
    name: string
    code: () => Promise<unknown>
    /** When the pending UI appears. */
    at: number
    options: Record<string, unknown>
    from?: 'file' | 'router'
  }>([
    {
      name: 'a page that loads',
      code: () => wait(300),
      at: 300,
      options: { loader: () => wait(1000) },
    },
    {
      name: 'a page whose guard runs',
      code: () => wait(300),
      at: 300,
      options: { beforeLoad: () => wait(1000) },
    },
    {
      name: 'a page whose guard runs, code that arrives within pendingMs',
      code: () => wait(50),
      at: 100,
      options: { beforeLoad: () => wait(1000) },
    },
    {
      name: 'a page without a pending component of its own',
      code: () => wait(50),
      at: 100,
      options: { loader: () => wait(1000) },
      from: 'router',
    },
    {
      name: 'a page whose pending component cannot be loaded',
      code: () => wait(300).then(() => Promise.reject('offline')),
      at: 300,
      options: { loader: () => wait(1000) },
    },
    {
      name: 'a page whose route file brings its pending component',
      code: () => wait(250),
      at: 300,
      options: { loader: () => wait(1000) },
      from: 'file',
    },
  ])(
    'pending UI appears once its own code is there: $name',
    async ({ code, at, options, from }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      let preloading: Promise<unknown> | undefined
      const pendingComponent = Object.assign(() => null, {
        preload: () => (preloading ??= code()),
      })
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        pendingMs: 100,
        ...options,
        ...(!from && { pendingComponent }),
      })
      if (from === 'file') {
        page.lazy(() =>
          wait(50).then(() => ({ options: { pendingComponent } }) as any),
        )
      }
      const router = createTestRouter({
        routeTree: root.addChildren([home, page]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        ...(from === 'router' && { defaultPendingComponent: pendingComponent }),
      } as any)
      await router.load()

      const navigation = router.navigate({ to: '/page' })
      await vi.advanceTimersByTimeAsync(at - 1)
      expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
      // The code arrives, and the pending UI follows in a task of its own.
      await vi.advanceTimersByTimeAsync(2)
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: page.id,
        status: 'pending',
      })
      await vi.runAllTimersAsync()
      await navigation
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: page.id,
        status: 'success',
      })
    },
  )

  test.each([
    { name: 'nothing else to load', child: {} },
    { name: 'a child that loads', child: { loader: () => wait(20) } },
  ])(
    'a cached page whose code is there shows no pending UI (with $name)',
    async ({ child: childOptions }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const options = { pendingMs: 0, pendingComponent: () => null }
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        loader: () => 'data',
        // Solid's `lazy()` still returns a promise once the code is there.
        component: Object.assign(() => null, {
          preload: () => Promise.resolve(),
        }),
        ...options,
      } as any)
      const child = new BaseRoute({
        getParentRoute: () => page,
        path: '/$id',
        ...options,
        ...childOptions,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([home, page.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/page/1'] }),
      })
      const load = router.load()
      await vi.runAllTimersAsync()
      await load
      await router.navigate({ to: '/' })
      const shown: Array<string> = []
      router.startTransition = async (publish) => {
        publish()
        shown.push(router.state.matches[1]!.status)
        return true
      }

      const navigation = router.navigate({ to: '/page/2' as string })
      await vi.runAllTimersAsync()
      await navigation
      expect(router.state.matches[2]).toMatchObject({
        routeId: child.id,
        status: 'success',
      })
      expect(shown).not.toContain('pending')
    },
  )

  test('pending UI replaces the error of a route file while the file loads again', async () => {
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      errorComponent: () => null,
    })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      pendingMs: 100,
      pendingComponent: () => null,
    }).lazy(
      vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockImplementation(() => wait(200).then(() => ({ options: {} }))),
    )
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
    })
    const shown = () =>
      router.state.matches
        .slice(1)
        .map((match) => (match.error ? 'error' : match.status))
    await router.load()
    expect(shown()).toEqual(['error', 'pending'])

    const retry = router.invalidate()
    await vi.advanceTimersByTimeAsync(100)
    expect(shown()).toEqual(['success', 'pending'])
    await vi.advanceTimersByTimeAsync(100)
    expect(shown()).toEqual(['success', 'success'])
    await retry
  })

  test.each([
    { replaced: false, name: 'the last one finished' },
    { replaced: true, name: 'another page replaced its pending UI' },
  ])('a visit waits for pendingMs after $name', async ({ replaced }) => {
    const { router, visit, shown, home } = setup()
    await router.load()

    for (const revision of [1, 2]) {
      const navigation = visit(revision)
      await vi.advanceTimersByTimeAsync(99)
      expect(shown()).toBe(home.id)
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual(['pending', revision])
      if (!replaced) {
        await vi.runAllTimersAsync()
        await navigation
        expect(shown()).toEqual(['success', revision])
      }
      await router.navigate({ to: '/' })
    }
  })

  test('a failed load shows no pending UI while a view transition delays it', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/page',
      loader: async () => {
        await wait(90)
        throw new Error('failed')
      },
      errorComponent: () => null,
      pendingMs: 100,
      pendingComponent: () => null,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, page]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      defaultViewTransition: true,
    })
    await router.load()
    // The browser updates the page once it has captured the old one.
    const browser = document as any
    browser.startViewTransition = (update: () => Promise<void>) => ({
      updateCallbackDone: wait(20).then(update),
    })
    try {
      const navigation = router.navigate({ to: '/page' })
      await vi.advanceTimersByTimeAsync(105)
      expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
      await vi.advanceTimersByTimeAsync(5)
      await navigation
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: page.id,
        status: 'error',
      })
    } finally {
      delete browser.startViewTransition
    }
  })

  test('a navigation that is replaced during pendingMinMs starts no view transition', async () => {
    const { router, visit, shown, home } = setup({
      loaderMs: 110,
      pendingMinMs: 100,
    })
    renderUpdates(router)
    router.update({ ...router.options, defaultViewTransition: true })
    await router.load()
    const startViewTransition = vi.fn((update: () => Promise<void>) => ({
      updateCallbackDone: update(),
    }))
    const browser = document as any
    browser.startViewTransition = startViewTransition
    try {
      const replaced = visit(1)
      await vi.advanceTimersByTimeAsync(150)
      expect(shown()).toEqual(['pending', 1])
      expect(startViewTransition).not.toHaveBeenCalled()

      await router.navigate({ to: '/' })
      expect(startViewTransition).toHaveBeenCalledOnce()
      await vi.runAllTimersAsync()
      await replaced
      expect(startViewTransition).toHaveBeenCalledOnce()
      expect(shown()).toBe(home.id)
    } finally {
      delete browser.startViewTransition
    }
  })

  test('pending UI that renders while the browser captures the old page stays for pendingMinMs', async () => {
    const { router, visit, shown } = setup({ loaderMs: 101, pendingMinMs: 50 })
    router.update({ ...router.options, defaultViewTransition: true })
    await router.load()
    router.startTransition = async (publish) => {
      publish()
      await wait(5)
      return true
    }
    const browser = document as any
    browser.startViewTransition = (update: () => Promise<void>) => ({
      updateCallbackDone: wait(10).then(update),
    })
    try {
      const navigation = visit(1)
      // Offered after 100 ms, rendered after 105 ms.
      await vi.advanceTimersByTimeAsync(154)
      expect(shown()).toEqual(['pending', 1])
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual(['success', 1])
      await vi.runAllTimersAsync()
      await navigation
    } finally {
      delete browser.startViewTransition
    }
  })

  test('visible pending UI does not start its minimum time again for another navigation', async () => {
    const { router, visit, shown } = setup({ loaderMs: 250, pendingMinMs: 200 })
    renderUpdates(router)
    await router.load()

    const first = visit(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(shown()).toEqual(['pending', 1])
    const second = visit(2)
    await vi.advanceTimersByTimeAsync(99)
    expect(shown()).toEqual(['pending', 2])
    await vi.advanceTimersByTimeAsync(1)
    expect(shown()).toEqual(['success', 2])
    await Promise.all([first, second])
  })

  test.each([
    { name: 'the defaults', options: {}, pendingMs: 1000, pendingMinMs: 500 },
    {
      name: 'the options of the router',
      options: { defaultPendingMs: 100, defaultPendingMinMs: 300 },
      pendingMs: 100,
      pendingMinMs: 300,
    },
  ])(
    'a page without pending options of its own follows $name',
    async ({ options, pendingMs, pendingMinMs }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        loader: () => wait(pendingMs + 1),
      })
      // Adapters declare the router default; core only reads it.
      const routerOptions = {
        routeTree: root.addChildren([home, page]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
        defaultPendingComponent: () => null,
        ...options,
      }
      const router = createTestRouter(routerOptions)
      renderUpdates(router)
      await router.load()
      const shown = () => {
        const { routeId, status } = router.state.matches.at(-1)!
        return [routeId, status]
      }

      const navigation = router.navigate({ to: '/page' })
      await vi.advanceTimersByTimeAsync(pendingMs - 1)
      expect(shown()).toEqual([home.id, 'success'])
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual([page.id, 'pending'])
      await vi.advanceTimersByTimeAsync(pendingMinMs - 1)
      expect(shown()).toEqual([page.id, 'pending'])
      await vi.advanceTimersByTimeAsync(1)
      expect(shown()).toEqual([page.id, 'success'])
      await navigation
    },
  )

  test('a page with an infinite pendingMs never shows its pending UI', async () => {
    const { router, visit, shown, home } = setup({ pendingMs: Infinity })
    await router.load()

    const navigation = visit(1)
    await vi.advanceTimersByTimeAsync(999)
    expect(shown()).toBe(home.id)
    // Only the loader waits.
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await navigation
    expect(shown()).toEqual(['success', 1])
  })

  test('a load that finishes before pendingMs shows no pending UI later', async () => {
    const { router, visit, shown, home } = setup({ loaderMs: 50 })
    await router.load()

    const navigation = visit(1)
    await vi.advanceTimersByTimeAsync(49)
    expect(shown()).toBe(home.id)
    await vi.advanceTimersByTimeAsync(1)
    await navigation
    for (let elapsed = 50; elapsed < 200; elapsed += 10) {
      expect(shown()).toEqual(['success', 1])
      await vi.advanceTimersByTimeAsync(10)
    }
  })

  // Waiting takes longer than `pendingMs`, but the end of the load needs no
  // pending UI any more.
  test.each<{
    last: string
    end: 'success' | 'error'
    layout?: Record<string, unknown>
    page: Record<string, unknown>
    /** What the route files of both have. */
    file?: Record<string, unknown>
  }>([
    {
      last: 'the data of its layout and its own arrive together',
      end: 'success',
      ...(() => {
        // Like the batched requests of an RPC client.
        let response: Promise<void> | undefined
        const loader = () => (response ??= wait(150))
        return { layout: { loader }, page: { loader } }
      })(),
    },
    {
      last: 'its code and the code of its pending UI arrive together',
      end: 'success',
      page: (() => {
        let chunk: Promise<void> | undefined
        const split = () => {
          let code: Promise<void> | undefined
          return Object.assign(() => null, {
            preload: () => (code ??= (chunk ??= wait(150)).then(() => {})),
          })
        }
        return { component: split(), pendingComponent: split() }
      })(),
    },
    {
      last: 'a slow connection brings its code before that of its pending UI',
      end: 'success',
      page: (() => {
        // It loads one file after the other.
        let connection: Promise<unknown> = Promise.resolve()
        const split = () => {
          let code: Promise<unknown> | undefined
          return Object.assign(() => null, {
            preload: () =>
              (code ??= connection = connection.then(() => wait(150))),
          })
        }
        return { component: split(), pendingComponent: split() }
      })(),
    },
    {
      last: 'the route files arrive after its data',
      end: 'success',
      page: { pendingComponent: undefined, loader: () => wait(10) },
      file: { component: () => null, pendingComponent: () => null },
    },
    {
      last: 'the route files arrive after its failure',
      end: 'error',
      page: {
        pendingComponent: undefined,
        loader: () => wait(10).then(() => Promise.reject('failed')),
      },
      file: { component: () => null, pendingComponent: () => null },
    },
  ])(
    'a page is shown at once when $last',
    async ({ end, layout: layoutOptions, page: pageOptions, file }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/layout',
        ...layoutOptions,
      })
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/page',
        pendingMs: 100,
        pendingMinMs: 500,
        pendingComponent: () => null,
        errorComponent: () => null,
        ...pageOptions,
      })
      if (file) {
        let files: Promise<any> | undefined
        const load = () => (files ??= wait(150).then(() => ({ options: file })))
        layout.lazy(load)
        page.lazy(load)
      }
      const router = createTestRouter({
        routeTree: root.addChildren([home, layout.addChildren([page])]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })
      renderUpdates(router)
      await router.load()

      const navigation = router.navigate({ to: '/layout/page' })
      await vi.advanceTimersByTimeAsync(149)
      expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
      await vi.advanceTimersByTimeAsync(1)
      expect(router.state.matches.at(-1)).toMatchObject({
        routeId: page.id,
        status: end,
      })
      await navigation
    },
  )

  test('a failed page shows its pending UI while its child still loads', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      loader: () => wait(50),
    })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      pendingMs: 100,
      pendingComponent: () => null,
      loader: () => wait(10).then(() => Promise.reject('failed')),
    })
    const child = new BaseRoute({
      getParentRoute: () => page,
      path: '/child',
      loader: () => wait(300),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([
        home,
        layout.addChildren([page.addChildren([child])]),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()

    const navigation = router.navigate({ to: '/layout/page/child' })
    await vi.advanceTimersByTimeAsync(99)
    expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
    await vi.advanceTimersByTimeAsync(1)
    expect(router.state.matches[2]).toMatchObject({
      routeId: page.id,
      status: 'pending',
    })
    await vi.advanceTimersByTimeAsync(200)
    expect(router.state.matches[2]).toMatchObject({
      routeId: page.id,
      status: 'error',
    })
    await navigation
  })

  test.each(['load', 'invalidate'] as const)(
    'pending UI replaces the error that a layout shows at once (%s)',
    async (retry) => {
      const root = new BaseRootRoute({})
      const layout = new BaseRoute({
        getParentRoute: () => root,
        path: '/layout',
        errorComponent: () => null,
      })
      const page = new BaseRoute({
        getParentRoute: () => layout,
        path: '/page',
        pendingMs: 100,
        pendingComponent: () => null,
        loader: vi
          .fn()
          .mockRejectedValueOnce(new Error('offline'))
          .mockImplementation(() => wait(50)),
      })
      const router = createTestRouter({
        routeTree: root.addChildren([layout.addChildren([page])]),
        history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
      })
      const shown = () =>
        router.state.matches
          .slice(1)
          .map((match) => (match.error ? 'error' : match.status))
      await router.load()
      expect(shown()).toContain('error')

      const done = router[retry]()
      await vi.advanceTimersByTimeAsync(0)
      expect(shown()).toEqual(['success', 'pending'])
      await vi.advanceTimersByTimeAsync(50)
      expect(shown()).toEqual(['success', 'success'])
      await done
    },
  )

  test('a page that was preloaded replaces the error that its layout shows at once', async () => {
    const root = new BaseRootRoute({ errorComponent: () => null })
    const page = new BaseRoute({
      getParentRoute: () => root,
      path: '/',
      pendingMs: 100,
      pendingMinMs: 500,
      pendingComponent: () => null,
      loader: vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue('data'),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory(),
    })
    renderUpdates(router)
    await router.load()
    expect(router.state.matches[0]!.error).toBeDefined()

    await router.preloadRoute({ to: '/' })
    const navigation = router.navigate({ to: '/' })
    await vi.advanceTimersByTimeAsync(0)
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderData: 'data',
    })
    await navigation
  })

  test('a list waits for pendingMs after a refresh of its page has failed', async () => {
    const root = new BaseRootRoute({})
    const posts = new BaseRoute({
      getParentRoute: () => root,
      path: '/posts',
      validateSearch: (search: Record<string, unknown>) => ({
        page: Number(search.page ?? 1),
      }),
      loaderDeps: ({ search }) => ({ page: search.page }),
      loader: () => wait(50),
      pendingMs: 100,
      pendingMinMs: 500,
      pendingComponent: () => null,
      errorComponent: () => null,
    })
    const post = new BaseRoute({
      getParentRoute: () => posts,
      path: '/$id',
      loader: vi
        .fn()
        .mockResolvedValueOnce('post')
        .mockRejectedValue(new Error('offline')),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([posts.addChildren([post])]),
      history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
    })
    renderUpdates(router)
    void router.load()
    await vi.advanceTimersByTimeAsync(50)
    void router.invalidate()
    await vi.advanceTimersByTimeAsync(50)
    expect(router.state.matches[1]!.error).toEqual(new Error('offline'))

    const navigation = router.navigate({
      to: '/posts/$id',
      params: { id: '1' },
      search: { page: 2 },
    })
    await vi.advanceTimersByTimeAsync(49)
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      loaderDeps: { page: 1 },
    })
    await vi.runAllTimersAsync()
    await navigation
  })

  test.each<{ name: string; options: Record<string, unknown> }>([
    { name: 'a guard', options: { beforeLoad: () => wait(20) } },
    {
      name: 'a blocking loader',
      options: {
        loader: { staleReloadMode: 'blocking', handler: () => wait(20) },
      },
    },
  ])(
    'a cached page with $name and invalid data shows no pending UI before pendingMs',
    async ({ options }) => {
      const root = new BaseRootRoute({})
      const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
      const page = new BaseRoute({
        getParentRoute: () => root,
        path: '/page',
        staleTime: Infinity,
        pendingMs: 100,
        pendingMinMs: 500,
        pendingComponent: () => null,
        loader: () => wait(20),
        ...options,
      })
      const router = createTestRouter({
        routeTree: root.addChildren([home, page]),
        history: createMemoryHistory({ initialEntries: ['/page'] }),
      })
      renderUpdates(router)
      const load = router.load()
      await vi.advanceTimersByTimeAsync(40)
      await load
      await router.navigate({ to: '/' })
      await router.invalidate()

      const navigation = router.navigate({ to: '/page' })
      await vi.advanceTimersByTimeAsync(20)
      expect(router.state.matches[1]).toMatchObject({
        routeId: page.id,
        status: 'success',
      })
      await navigation
    },
  )

  test('a layout on screen stays while the code of its not-found view loads', async () => {
    const root = new BaseRootRoute({})
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      loader: () => wait(300),
      pendingMs: 100,
      pendingComponent: () => null,
      notFoundComponent: Object.assign(() => null, {
        preload: () => wait(200),
      }),
    })
    const page = new BaseRoute({ getParentRoute: () => layout, path: '/page' })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
    })
    const load = router.load()
    await vi.advanceTimersByTimeAsync(300)
    await load

    await router.invalidate()
    const navigation = router.navigate({ to: '/layout/unknown' as string })
    await vi.advanceTimersByTimeAsync(199)
    expect(router.state.matches.map((match) => match.status)).toEqual([
      'success',
      'success',
      'success',
    ])
    await vi.advanceTimersByTimeAsync(1)
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      _outlet: 'notFound',
    })
    await navigation
  })

  test('a not-found page stays on screen while the parents of its layout load again', async () => {
    const root = new BaseRootRoute({})
    const outer = new BaseRoute({
      getParentRoute: () => root,
      path: '/outer',
      loader: { staleReloadMode: 'blocking', handler: () => wait(10) },
    })
    const inner = new BaseRoute({
      getParentRoute: () => outer,
      path: '/inner',
      loader: { staleReloadMode: 'blocking', handler: () => wait(200) },
    })
    const layout = new BaseRoute({
      getParentRoute: () => inner,
      path: '/layout',
      loader: () => 'layout',
      pendingMs: 100,
      pendingComponent: () => null,
      notFoundComponent: () => null,
    })
    const page = new BaseRoute({ getParentRoute: () => layout, path: '/page' })
    const router = createTestRouter({
      routeTree: root.addChildren([
        outer.addChildren([inner.addChildren([layout.addChildren([page])])]),
      ]),
      history: createMemoryHistory({
        initialEntries: ['/outer/inner/layout/unknown'],
      }),
    })
    const load = router.load()
    await vi.advanceTimersByTimeAsync(200)
    await load
    expect(router.state.matches[3]).toMatchObject({ _outlet: 'notFound' })

    const shown: Array<string> = []
    router.startTransition = async (publish) => {
      publish()
      shown.push(router.state.matches[3]!.status)
      return true
    }
    const reload = router.invalidate()
    await vi.advanceTimersByTimeAsync(200)
    expect(shown).toEqual(['success'])
    await reload
  })

  test('a layout that will show a failure keeps its page until then', async () => {
    const root = new BaseRootRoute({ head: () => wait(200).then(() => ({})) })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      loader: () => 'layout',
      staleTime: Infinity,
      pendingMs: 1000,
      pendingComponent: () => null,
      errorComponent: () => null,
    })
    const home = new BaseRoute({ getParentRoute: () => layout, path: '/home' })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      loader: async () => {
        await wait(900)
        throw new Error('failed')
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([layout.addChildren([home, page])]),
      history: createMemoryHistory({ initialEntries: ['/layout/home'] }),
    })
    renderUpdates(router)
    const load = router.load()
    await vi.advanceTimersByTimeAsync(200)
    await load

    // The head takes the load past the time at which the layout could ask for
    // its pending UI.
    const navigation = router.navigate({ to: '/layout/page' })
    for (let elapsed = 0; elapsed < 1100; elapsed += 50) {
      expect(router.state.matches.map((match) => match.status)).toEqual([
        'success',
        'success',
        'success',
      ])
      await vi.advanceTimersByTimeAsync(50)
    }
    await navigation
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      error: new Error('failed'),
    })
  })

  test('the root stays while its guard runs after the file of a not-found view has loaded', async () => {
    let guardMs = 0
    const pending = { pendingMs: 100, pendingComponent: () => null }
    const root = new BaseRootRoute({
      ...pending,
      beforeLoad: () => wait(guardMs),
    })
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      ...pending,
      getParentRoute: () => root,
      path: '/layout',
    }).lazy(async () => {
      await wait(50)
      return { options: { notFoundComponent: () => null } } as any
    })
    const page = new BaseRoute({ getParentRoute: () => layout, path: '/page' })
    const router = createTestRouter({
      routeTree: root.addChildren([home, layout.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    const load = router.load()
    await vi.advanceTimersByTimeAsync(0)
    await load

    guardMs = 300
    const navigation = router.navigate({ to: '/layout/unknown' as string })
    for (let elapsed = 0; elapsed < 350; elapsed += 50) {
      expect(router.state.matches[0]?.status).toBe('success')
      await vi.advanceTimersByTimeAsync(50)
    }
    await navigation
    expect(router.state.matches[1]).toMatchObject({ _outlet: 'notFound' })
  })

  test('a layout stays while its guard runs again after a preload has used its data', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      beforeLoad: () => wait(50),
      loader: () => 'layout',
      pendingMs: 0,
      pendingMinMs: 0,
      pendingComponent: () => null,
    })
    const a = new BaseRoute({ getParentRoute: () => layout, path: '/a' })
    const b = new BaseRoute({
      getParentRoute: () => layout,
      path: '/b',
      beforeLoad: ({ preload }) => (preload ? wait(500) : undefined),
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, layout.addChildren([a, b])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)
    await router.load()

    // The preload is done after the visit that shares the layout's data.
    const preload = router.preloadRoute({ to: '/layout/b' })
    const visit = router.navigate({ to: '/layout/a' })
    await vi.advanceTimersByTimeAsync(600)
    await Promise.all([preload, visit])

    const navigation = router.navigate({ to: '/layout/b' })
    for (let elapsed = 0; elapsed < 100; elapsed += 10) {
      expect(router.state.matches[1]?.status).toBe('success')
      await vi.advanceTimersByTimeAsync(10)
    }
    await navigation
    expect(router.state.matches.at(-1)?.routeId).toBe(b.id)
  })

  const fail = () => {
    throw new Error('failed')
  }
  test.each<[name: string, page: Record<string, unknown>, end: string]>([
    ['data-only page', { ssr: 'data-only', loader: () => 'data' }, 'success'],
    [
      'data-only page that failed on the server',
      { ssr: 'data-only', loader: fail },
      'error',
    ],
    ['client-only page', { ssr: false }, 'success'],
    [
      'client-only page whose guard fails',
      { ssr: false, beforeLoad: fail },
      'error',
    ],
  ])(
    'the hydrated pending UI of a %s stays for pendingMinMs',
    async (_name, page, end) => {
      const create = (isServer: boolean) => {
        const root = new BaseRootRoute({})
        const pageRoute = new BaseRoute({
          getParentRoute: () => root,
          path: '/page',
          pendingMinMs: 100,
          pendingComponent: () => null,
          errorComponent: () => null,
          ...(page as {}),
        })
        return createTestRouter({
          routeTree: root.addChildren([pageRoute]),
          history: createMemoryHistory({ initialEntries: ['/page'] }),
          isServer,
        })
      }
      vi.stubGlobal(
        '$_TSR',
        await dehydrateToBootstrap(create(true), { routes: {} }),
      )
      const router = create(false)
      renderUpdates(router)
      await hydrate(router)
      expect(router.state.matches[1]?.status).toBe('pending')

      const load = router.load()
      await vi.advanceTimersByTimeAsync(99)
      expect(router.state.matches[1]?.status).toBe('pending')
      await vi.advanceTimersByTimeAsync(1)
      await load
      expect(router.state.matches[1]?.status).toBe(end)
    },
  )
})
