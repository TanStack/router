import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { AnyRouter } from '../src'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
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
})
