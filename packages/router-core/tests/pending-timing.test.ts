import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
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
  options: { guardMs?: number; loaderMs?: number; pendingMinMs?: number } = {},
) {
  const { guardMs = 0, loaderMs = 1000, pendingMinMs = 0 } = options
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
    pendingMs: 100,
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

  test('a layout above a loading page stays while a newer navigation runs its guard again', async () => {
    const pending = { pendingMs: 10, pendingComponent: () => null }
    let guardMs = 0
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/app',
      beforeLoad: () => wait(guardMs),
      ...pending,
    })
    const [one, two] = (['/one', '/two'] as const).map(
      (path) =>
        new BaseRoute({
          getParentRoute: () => layout,
          path,
          loader: () => wait(1000),
          ...pending,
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
  })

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

  test('a failure is shown at once when the code of its layout arrives last', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      component: Object.assign(() => null, { preload: () => wait(50) }),
    } as any)
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      pendingMs: 100,
      pendingMinMs: 500,
      pendingComponent: () => null,
      errorComponent: () => null,
      loader: async () => {
        await wait(10)
        throw new Error('failed')
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, layout.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)
    await router.load()

    const navigation = router.navigate({ to: '/layout/page' } as any)
    await vi.advanceTimersByTimeAsync(49)
    expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
    await vi.advanceTimersByTimeAsync(1)
    expect(router.state.matches.at(-1)).toMatchObject({
      routeId: page.id,
      status: 'error',
    })
    await navigation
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

  test('pending UI stays for pendingMinMs when a layout then shows a failure', async () => {
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      errorComponent: () => null,
    })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/page',
      pendingMs: 100,
      pendingMinMs: 500,
      pendingComponent: () => null,
      loader: async () => {
        await wait(110)
        throw new Error('failed')
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, layout.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    renderUpdates(router)
    await router.load()

    const navigation = router.navigate({ to: '/layout/page' })
    await vi.advanceTimersByTimeAsync(599)
    expect(router.state.matches.at(-1)?.status).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    await navigation
    expect(router.state.matches[1]?.error).toEqual(new Error('failed'))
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
      vi.stubGlobal('window', {
        $_TSR: await dehydrateToBootstrap(create(true), { routes: {} }),
      })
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
