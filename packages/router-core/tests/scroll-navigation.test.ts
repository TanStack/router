import { createBrowserHistory, createMemoryHistory } from '@tanstack/history'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  getElementScrollRestorationEntry,
  getLocationChangeInfo,
  notFound,
  setupScrollRestoration,
} from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { RouterOptions } from '../src'

let windowTop: number

/** Moves the window like the user or `scrollTo()` does. */
function scrollWindow(top: number) {
  windowTop = top
  vi.stubGlobal('scrollY', top)
  document.dispatchEvent(new Event('scroll'))
}

/** A scrollable box whose position a test can read and change. */
function createBox(id?: string) {
  const box = document.createElement('div')
  if (id) {
    box.dataset.scrollRestorationId = id
  }
  box.scrollTo = ((options: ScrollToOptions) => {
    box.scrollTop = options.top!
  }) as typeof box.scrollTo
  document.body.append(box)
  return box
}

function scrollBox(box: Element, top: number) {
  box.scrollTop = top
  box.dispatchEvent(new Event('scroll'))
}

const scrollTo = vi.fn(({ top }: ScrollToOptions) => scrollWindow(top!))

beforeEach(() => {
  // Errors in listeners of router events only end up here.
  vi.spyOn(console, 'error')
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal('scrollX', 0)
  scrollWindow(0)
})

afterEach(() => {
  unsubscribe?.()
  expect(console.error).not.toHaveBeenCalled()
  vi.restoreAllMocks()
  scrollTo.mockClear()
  document.body.replaceChildren()
  sessionStorage.clear()
  history.scrollRestoration = 'auto'
  vi.unstubAllGlobals()
})

let release: (() => void) | undefined
let unsubscribe: (() => void) | undefined

/**
 * Pages `/a`, `/b` and `/c`. Their loaders wait for `release` after `holdLoader()`,
 * and the next call of one of them fails after `failLoader()`.
 */
function createPages(
  options: Partial<RouterOptions<any, any, any, any, any>> = {},
  /** What the browser does when pending UI or an error, which are short, appear. */
  onShortPage?: () => void,
) {
  release = undefined
  let gate: Promise<void> | undefined
  let failure: Error | undefined
  const load = async () => {
    await gate
    if (failure) {
      const error = failure
      failure = undefined
      throw error
    }
  }
  const root = new BaseRootRoute({})
  const router = createTestRouter({
    routeTree: root.addChildren([
      new BaseRoute({ getParentRoute: () => root, path: '/a', loader: load }),
      new BaseRoute({
        getParentRoute: () => root,
        path: '/b',
        validateSearch: (search: { color?: string }) => search,
        loader: load,
      }),
      new BaseRoute({ getParentRoute: () => root, path: '/c', loader: load }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
    defaultStaleReloadMode: 'blocking',
    ...options,
  })
  // The page is on screen as soon as it is published.
  router.startTransition = (publish) => {
    publish()
    if (router.state.matches.some((match) => match.status !== 'success')) {
      onShortPage?.()
    }
    return Promise.resolve(true)
  }
  // Like the framework adapters do.
  unsubscribe = router.history.subscribe(router.load)
  return {
    router,
    holdLoader: () => {
      gate = new Promise((resolve) => {
        release = () => {
          gate = undefined
          resolve()
        }
      })
    },
    failLoader: () => {
      failure = new Error('offline')
    },
  }
}

async function setup(...args: Parameters<typeof createPages>) {
  const pages = createPages(...args)
  await pages.router.load()
  scrollTo.mockClear()
  return pages
}

/** An element that a hash can point to, at 500. */
function createTarget(id: string) {
  const target = document.createElement('p')
  target.id = id
  target.scrollIntoView = vi.fn(() => scrollWindow(500))
  document.body.append(target)
  return target
}

describe.each([false, true])(
  'with scrollRestoration %s',
  (scrollRestoration) => {
    test('a reload leaves the window where the user has scrolled to', async () => {
      const { router, holdLoader } = await setup({ scrollRestoration })
      await router.navigate({ to: '/b' })
      scrollTo.mockClear()

      scrollWindow(300)
      holdLoader()
      const reload = router.invalidate()
      scrollWindow(700)
      release!()
      await reload

      expect(windowTop).toBe(700)
      expect(scrollTo).not.toHaveBeenCalled()
    })

    test('a reload leaves boxes where the user has scrolled to', async () => {
      const box = createBox('list')
      const { router, holdLoader } = await setup({ scrollRestoration })
      await router.navigate({ to: '/b' })

      scrollBox(box, 30)
      holdLoader()
      const reload = router.invalidate()
      scrollBox(box, 70)
      release!()
      await reload

      expect(box.scrollTop).toBe(70)
    })

    test('a box stays where the user scrolls it while the next page loads', async () => {
      const box = createBox('list')
      const { router, holdLoader } = await setup({ scrollRestoration })
      scrollBox(box, 30)
      holdLoader()
      const navigation = router.navigate({ to: '/b' })
      scrollBox(box, 70)
      release!()
      await navigation

      expect(box.scrollTop).toBe(70)
    })

    test('a reload after a blocked navigation leaves the window alone', async () => {
      const { router } = await setup({ scrollRestoration })
      const unblock = router.history.block({ blockerFn: () => true })
      scrollWindow(300)
      void router.navigate({ to: '/b' })
      await new Promise((resolve) => setTimeout(resolve))
      unblock()

      await router.invalidate()

      expect(router.state.location.pathname).toBe('/a')
      expect(windowTop).toBe(300)
    })

    test('a second navigation to the hash on screen scrolls to it again', async () => {
      const target = createTarget('section')
      const { router } = await setup({ scrollRestoration })

      await router.navigate({ to: '/a', hash: 'section' })
      expect(windowTop).toBe(500)
      scrollWindow(100)
      await router.navigate({
        to: '/a',
        hash: 'section',
        hashScrollIntoView: { block: 'center' },
      })

      expect(windowTop).toBe(500)
      expect(target.scrollIntoView).toHaveBeenLastCalledWith({
        block: 'center',
      })
    })

    test('a second navigation to the hash on screen leaves the window alone when `hashScrollIntoView` is false', async () => {
      createTarget('section')
      const { router } = await setup({ scrollRestoration })

      await router.navigate({ to: '/a', hash: 'section' })
      scrollWindow(100)
      await router.navigate({
        to: '/a',
        hash: 'section',
        hashScrollIntoView: false,
      })

      expect(windowTop).toBe(100)
    })

    test(`a navigation to the URL on screen ${scrollRestoration ? 'leaves the window alone' : 'moves the window to the top'}`, async () => {
      const { router } = await setup({ scrollRestoration })
      scrollWindow(300)

      await router.navigate({ to: '/a' })

      expect(windowTop).toBe(scrollRestoration ? 300 : 0)
    })

    test('a navigation that only changes the state moves the window to the top', async () => {
      const { router } = await setup({ scrollRestoration })
      scrollWindow(300)

      await router.navigate({ to: '/a', state: { step: 2 } as any })

      expect(windowTop).toBe(0)
    })

    test('a navigation with `resetScroll: false` leaves the window alone, also when it replaces the URL', async () => {
      const { router } = await setup({ scrollRestoration })
      scrollWindow(300)

      await router.navigate({ to: '/b', resetScroll: false })
      expect(windowTop).toBe(300)

      await router.navigate({
        to: '/b',
        search: { color: 'red' },
        replace: true,
        resetScroll: false,
      })
      expect(windowTop).toBe(300)

      router.history.push('/a')
      await vi.waitFor(() => expect(windowTop).toBe(0))
    })

    test('the way back to a hash leaves the window alone when its navigation had `hashScrollIntoView: false`', async () => {
      createTarget('section')
      const { router } = await setup({ scrollRestoration })
      await router.navigate({
        to: '/b',
        hash: 'section',
        hashScrollIntoView: false,
      })
      await router.navigate({ to: '/a' })
      scrollWindow(300)

      router.history.back()
      await vi.waitFor(() =>
        expect(router.state.resolvedLocation?.pathname).toBe('/b'),
      )

      expect(windowTop).toBe(300)
    })

    test('a blocked way back leaves the window alone', async () => {
      history.replaceState({}, '', '/a')
      const { router } = await setup({
        scrollRestoration,
        history: createBrowserHistory(),
      })
      await router.navigate({ to: '/b' })
      scrollWindow(300)
      const blocker = vi.fn(() => true)
      const unblock = router.history.block({ blockerFn: blocker })

      history.back()
      await vi.waitFor(() => expect(blocker).toHaveBeenCalled())
      await vi.waitFor(() => expect(location.pathname).toBe('/b'))
      await new Promise((resolve) => setTimeout(resolve))
      unblock()

      expect(windowTop).toBe(300)
      router.history.destroy()
    })

    test('going back before the next page appears leaves the window alone', async () => {
      const { router, holdLoader } = await setup({ scrollRestoration })
      scrollWindow(300)
      holdLoader()
      const navigation = router.navigate({ to: '/b' })
      scrollWindow(400)

      router.history.back()
      release!()
      await navigation

      expect(router.state.resolvedLocation?.pathname).toBe('/a')
      expect(windowTop).toBe(400)
    })

    test('a page that appears when it is loaded again after an error shows its hash', async () => {
      const { router, failLoader } = await setup({ scrollRestoration })
      failLoader()
      await router.navigate({ to: '/b', hash: 'section' })
      expect(windowTop).toBe(0)

      createTarget('section')
      await router.invalidate()

      expect(windowTop).toBe(500)
    })

    test('a page that appears when it is loaded again after an error does not start at the top', async () => {
      const { router, failLoader } = await setup({ scrollRestoration })
      failLoader()
      await router.navigate({ to: '/b' })
      // The layout above the error is long.
      scrollWindow(300)

      await router.invalidate()

      expect(windowTop).toBe(300)
    })

    test('a page that replaces the not-found view of the root shows its hash', async () => {
      let isMissing = true
      const root = new BaseRootRoute({
        loader: () => {
          if (isMissing) {
            throw notFound()
          }
        },
      })
      const { router } = await setup({
        scrollRestoration,
        routeTree: root.addChildren([
          new BaseRoute({ getParentRoute: () => root, path: '/a' }),
        ]),
        history: createMemoryHistory({ initialEntries: ['/a#section'] }),
      })
      createTarget('section')
      expect(windowTop).toBe(0)

      isMissing = false
      await router.invalidate()

      expect(windowTop).toBe(500)
    })

    test('the first page shows its hash when it loads twice before it appears', async () => {
      createTarget('section')
      const { router } = createPages({
        scrollRestoration,
        history: createMemoryHistory({ initialEntries: ['/a#section'] }),
      })
      const unsubscribeResolved = router.subscribe('onResolved', () => {
        unsubscribeResolved()
        void router.invalidate()
      })

      await router.load()

      await vi.waitFor(() => expect(windowTop).toBe(500))
    })
  },
)

describe('hydration after a reload', () => {
  /** Visits the page, reloads it and hydrates what the server has sent. */
  async function hydrateAfterReload(href: string) {
    createTarget('section')
    const options: Parameters<typeof createPages>[0] = {
      scrollRestoration: true,
      history: createMemoryHistory({ initialEntries: [href] }),
    }
    await setup(options)
    scrollWindow(300)
    dispatchEvent(new Event('pagehide'))
    unsubscribe!()

    const { router: server } = createPages({ ...options, isServer: true })
    vi.stubGlobal('$_TSR', await dehydrateToBootstrap(server, { routes: {} }))
    const { router } = createPages(options)
    // Nothing renders yet.
    router.startTransition = (publish) => {
      publish()
      return Promise.resolve(false)
    }
    // The user scrolls the page before the app starts.
    scrollWindow(120)
    await hydrate(router)
    return router
  }

  /** What the framework adapters do once the page is mounted. */
  function mount(router: Awaited<ReturnType<typeof hydrateAfterReload>>) {
    const location = router.stores.resolvedLocation.get()!
    router.emit({
      type: 'onRendered',
      ...getLocationChangeInfo(location, location),
    })
  }

  test.each(['/a', '/a#section'])(
    'leaves the window of %s where the user has scrolled to',
    async (href) => {
      const router = await hydrateAfterReload(href)
      mount(router)
      expect(windowTop).toBe(120)
    },
  )

  test('leaves the window where the user has scrolled to when the loaders run again', async () => {
    createTarget('section')
    const options = {
      history: createMemoryHistory({ initialEntries: ['/a#section'] }),
    }
    const { router: server } = createPages({ ...options, isServer: true })
    vi.stubGlobal('$_TSR', await dehydrateToBootstrap(server, { routes: {} }))
    const { router } = createPages(options)
    await hydrate(router)
    mount(router)
    scrollWindow(120)

    await router.invalidate()

    expect(windowTop).toBe(120)
  })

  test('shows the hash of a navigation before the first render', async () => {
    const router = await hydrateAfterReload('/a')
    await router.navigate({ to: '/b', hash: 'section' })
    mount(router)
    expect(windowTop).toBe(500)
  })
})

describe('the way back', () => {
  test('returns to the last position of the page, also when the user has scrolled it while the next page was loading', async () => {
    const box = createBox('main')
    const { router, holdLoader } = await setup({
      scrollRestoration: true,
      scrollToTopSelectors: ['[data-scroll-restoration-id="main"]'],
    })
    scrollBox(box, 30)
    scrollWindow(300)

    holdLoader()
    const navigation = router.navigate({ to: '/b' })
    scrollBox(box, 70)
    scrollWindow(700)
    release!()
    await navigation
    expect([box.scrollTop, windowTop]).toEqual([0, 0])

    router.history.back()
    await vi.waitFor(() =>
      expect([box.scrollTop, windowTop]).toEqual([70, 700]),
    )
  })

  test('returns to the saved positions, also when something has scrolled while the page was loading', async () => {
    const box = createBox('list')
    const { router, holdLoader } = await setup({ scrollRestoration: true })
    scrollBox(box, 30)
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    scrollBox(box, 50)

    holdLoader()
    router.history.back()
    scrollBox(box, 0)
    scrollWindow(700)
    release!()

    await vi.waitFor(() =>
      expect([box.scrollTop, windowTop]).toEqual([30, 300]),
    )
  })

  test('returns to the saved position when the page appears after an error', async () => {
    const { router, failLoader } = await setup({
      scrollRestoration: true,
      defaultStaleTime: 0,
      defaultGcTime: 0,
    })
    scrollWindow(800)
    await router.navigate({ to: '/b' })

    // The page with the error is too short for 800.
    scrollTo.mockImplementation(() => {})
    failLoader()
    router.history.back()
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)!.status).toBe('error'),
    )
    scrollTo.mockImplementation(({ top }: ScrollToOptions) =>
      scrollWindow(top!),
    )
    expect(windowTop).toBe(0)

    await router.invalidate()

    expect(windowTop).toBe(800)
  })

  test.each(['to another page', 'back'])(
    'returns to the position of the page when the next one is shorter and navigates %s while it mounts',
    async (where) => {
      const { router, holdLoader } = await setup({ scrollRestoration: true })
      scrollWindow(800)
      const { startTransition } = router
      router.startTransition = (publish, matches) => {
        router.startTransition = startTransition
        const shown = startTransition(publish, matches)
        holdLoader()
        if (where === 'back') {
          router.history.back()
        } else {
          // Like `<Navigate>` does.
          void router.navigate({ to: '/c', replace: true })
        }
        return shown
      }
      const navigation = router.navigate({ to: '/b' })
      await vi.waitFor(() => expect(release).toBeDefined())
      // The browser moves the window to the end of the shorter page.
      scrollWindow(100)
      release!()
      await navigation

      if (where !== 'back') {
        expect(router.state.location.pathname).toBe('/c')
        router.history.back()
      }
      await vi.waitFor(() =>
        expect(router.state.resolvedLocation?.pathname).toBe('/a'),
      )

      expect(windowTop).toBe(800)
    },
  )

  test('forgets what a blocked navigation with `resetScroll: false` has asked for', async () => {
    const { router } = await setup({ scrollRestoration: true })
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    const unblock = router.history.block({ blockerFn: () => true })
    void router.navigate({ to: '/a', resetScroll: false })
    await new Promise((resolve) => setTimeout(resolve))
    unblock()

    router.history.back()

    await vi.waitFor(() => expect(windowTop).toBe(300))
  })
})

describe('pending UI or an error that is shorter than the page', () => {
  const pendingOptions = {
    scrollRestoration: true,
    defaultPendingComponent: () => null,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  }
  let box: Element

  /** The browser moves everything that is longer than its content. */
  function clamp() {
    scrollWindow(0)
    scrollBox(box, 0)
  }

  beforeEach(() => {
    box = createBox('main')
  })

  test('does not lose the positions of a page that is loaded again', async () => {
    const onPending = vi.fn(clamp)
    const { router, holdLoader } = await setup(pendingOptions, onPending)
    scrollWindow(300)
    scrollBox(box, 30)
    onPending.mockClear()

    holdLoader()
    const reload = router.invalidate({ forcePending: true })
    await vi.waitFor(() => expect(onPending).toHaveBeenCalledOnce())
    release!()
    await reload

    expect([windowTop, box.scrollTop]).toEqual([300, 30])
  })

  test('does not lose the positions of the page that is left, and of the one that appears', async () => {
    const onPending = vi.fn(clamp)
    const { router, holdLoader } = await setup(pendingOptions, onPending)
    scrollWindow(300)
    scrollBox(box, 30)
    onPending.mockClear()

    holdLoader()
    const navigation = router.navigate({ to: '/b' })
    await vi.waitFor(() => expect(onPending).toHaveBeenCalledOnce())
    release!()
    await navigation
    // A box that does not scroll the page keeps its position.
    expect([windowTop, box.scrollTop]).toEqual([0, 30])

    router.history.back()
    await vi.waitFor(() =>
      expect([windowTop, box.scrollTop]).toEqual([300, 30]),
    )
  })

  test('does not lose the positions when the user goes back before the next page appears', async () => {
    const onPending = vi.fn(clamp)
    const { router, holdLoader } = await setup(pendingOptions, onPending)
    scrollWindow(300)
    scrollBox(box, 30)
    onPending.mockClear()

    holdLoader()
    const navigation = router.navigate({ to: '/b' })
    await vi.waitFor(() => expect(onPending).toHaveBeenCalledOnce())
    router.history.back()
    release!()
    await navigation

    expect(router.state.resolvedLocation?.pathname).toBe('/a')
    expect([windowTop, box.scrollTop]).toEqual([300, 30])
  })

  test('does not lose the position of a box that the page shows after an error', async () => {
    const onError = vi.fn(clamp)
    const { router, failLoader } = await setup(
      { scrollRestoration: true },
      onError,
    )
    scrollBox(box, 30)
    failLoader()
    await router.navigate({ to: '/b' })
    expect(onError).toHaveBeenCalledOnce()
    // Browsers do not move a box that is not longer than its content.
    box.scrollTop = 0

    await router.invalidate()

    expect(box.scrollTop).toBe(30)
  })
})

describe('a navigation', () => {
  test('scrolls to the hash of the first page', async () => {
    const target = createTarget('section')
    await setup({
      scrollRestoration: true,
      history: createMemoryHistory({ initialEntries: ['/a#section'] }),
    })

    expect(target.scrollIntoView).toHaveBeenCalledWith(true)
    expect(windowTop).toBe(500)
  })

  test('scrolls to a hash instead of a saved position, and back to the saved position instead of the hash', async () => {
    createTarget('section')
    const { router } = await setup({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    scrollTo.mockClear()

    await router.navigate({ to: '/a', hash: 'section' })
    expect(windowTop).toBe(500)
    expect(scrollTo).not.toHaveBeenCalled()

    scrollWindow(700)
    await router.navigate({ to: '/b' })
    router.history.back()
    await vi.waitFor(() => expect(windowTop).toBe(700))
  })

  test('through the history scrolls to a hash instead of a saved position', async () => {
    const target = createTarget('section')
    const { router } = await setup({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    scrollWindow(300)
    await router.navigate({ to: '/b' })

    router.history.push('/a#section')
    await vi.waitFor(() =>
      expect(router.state.resolvedLocation?.href).toBe('/a#section'),
    )

    expect(target.scrollIntoView).toHaveBeenCalledOnce()
    expect(windowTop).toBe(500)
  })

  test('leaves the window alone when `hashScrollIntoView` is false', async () => {
    const target = createTarget('section')
    const { router } = await setup({ scrollRestoration: true })
    scrollWindow(300)

    await router.navigate({
      to: '/b',
      hash: 'section',
      hashScrollIntoView: false,
    })

    expect(target.scrollIntoView).not.toHaveBeenCalled()
    expect(windowTop).toBe(300)
  })

  test.each(['push', 'replace'] as const)(
    'with history.%s() shows its hash after a blocked one with `hashScrollIntoView: false`',
    async (method) => {
      const target = createTarget('section')
      const { router } = await setup({ scrollRestoration: true })
      const blockerFn = vi.fn(() => true)
      const unblock = router.history.block({ blockerFn })
      void router.navigate({ to: '/b', hashScrollIntoView: false })
      await vi.waitFor(() => expect(blockerFn).toHaveBeenCalledOnce())
      unblock()

      router.history[method]('/c#section')

      await vi.waitFor(() =>
        expect(target.scrollIntoView).toHaveBeenCalledOnce(),
      )
    },
  )

  test('passes its options on to the browser', async () => {
    const target = createTarget('section')
    const { router } = await setup({
      scrollRestoration: true,
      scrollRestorationBehavior: 'smooth',
    })
    scrollWindow(300)

    await router.navigate({ to: '/b' })
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 0,
      left: 0,
      behavior: 'smooth',
    })

    router.history.back()
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith({
        top: 300,
        left: 0,
        behavior: 'smooth',
      }),
    )

    await router.navigate({
      to: '/b',
      hash: 'section',
      hashScrollIntoView: { block: 'center' },
    })
    expect(target.scrollIntoView).toHaveBeenLastCalledWith({ block: 'center' })
  })

  test('with `resetScroll: false` moves nothing, and the next one scrolls again', async () => {
    const box = createBox('main')
    const { router } = await setup({
      scrollRestoration: true,
      scrollToTopSelectors: ['[data-scroll-restoration-id="main"]'],
      getScrollRestorationKey: (location) => location.pathname,
    })
    // Another call changes nothing.
    setupScrollRestoration(router, true)
    await router.navigate({ to: '/b' })
    scrollWindow(200)
    scrollBox(box, 20)
    await router.navigate({ to: '/a' })
    scrollWindow(300)
    scrollBox(box, 30)

    await router.navigate({ to: '/b', resetScroll: false })
    expect([windowTop, box.scrollTop]).toEqual([300, 30])

    router.history.back()
    scrollWindow(500)
    scrollBox(box, 50)
    await vi.waitFor(() =>
      expect([windowTop, box.scrollTop]).toEqual([300, 30]),
    )
  })

  test('remembers the position that `resetScroll: false` has kept', async () => {
    const { router } = await setup({ scrollRestoration: true })
    scrollWindow(300)
    await router.navigate({ to: '/b', resetScroll: false })
    await router.navigate({ to: '/a' })
    expect(windowTop).toBe(0)

    router.history.back()
    await vi.waitFor(() => expect(windowTop).toBe(300))
  })

  test('moves nothing on a page for which `scrollRestoration` returns false', async () => {
    const box = createBox('list')
    const { router } = await setup({
      scrollRestoration: ({ location }) => location.pathname !== '/b',
    })
    scrollWindow(300)
    scrollBox(box, 30)

    await router.navigate({ to: '/b' })
    expect([windowTop, box.scrollTop]).toEqual([300, 30])

    await router.navigate({ to: '/a', search: { again: true } as any })
    expect(windowTop).toBe(0)
  })

  test('restores both directions of a new box with the same ID', async () => {
    const box = createBox('list')
    const { router } = await setup({ scrollRestoration: true })
    box.scrollLeft = 40
    scrollBox(box, 30)

    const unsubscribe = router.subscribe('onResolved', () => {
      box.remove()
      unsubscribe()
    })
    const navigation = router.navigate({ to: '/b' })
    const other = createBox('list')
    box.before(other)
    await navigation

    expect([other.scrollLeft, other.scrollTop]).toEqual([40, 30])
  })

  test('to the first page returns to the saved position, but a navigation before it scrolls to its hash', async () => {
    createTarget('section')
    const options: Parameters<typeof createPages>[0] = {
      scrollRestoration: true,
      getScrollRestorationKey: (location) => `first ${location.pathname}`,
    }
    const { router } = await setup(options)
    scrollWindow(300)
    await router.navigate({ to: '/b' })

    // The page after the tab has been reloaded.
    const { router: reloaded } = createPages({
      ...options,
      history: createMemoryHistory({ initialEntries: ['/a#section'] }),
    })
    await reloaded.load()
    expect(windowTop).toBe(300)

    // An app that navigates before it renders.
    const { router: early } = createPages({
      ...options,
      history: createMemoryHistory({ initialEntries: ['/c'] }),
    })
    await early.navigate({ to: '/a', hash: 'section' })
    expect(windowTop).toBe(500)
  })

  test('scrolls to a hash of the page on screen, also when both URLs share their positions', async () => {
    createTarget('section')
    const { router } = await setup({
      scrollRestoration: true,
      getScrollRestorationKey: (location) => location.pathname,
    })
    scrollWindow(300)

    await router.navigate({ to: '/a', hash: 'section' })

    expect(windowTop).toBe(500)
  })

  test('without `scrollRestoration` does not use the positions of another router', async () => {
    const getScrollRestorationKey = () => 'shared'
    const { router } = await setup({
      scrollRestoration: true,
      getScrollRestorationKey,
    })
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    unsubscribe!()
    const { router: other } = await setup({ getScrollRestorationKey })

    await other.navigate({ to: '/b' })

    expect(windowTop).toBe(0)
  })

  test('uses a `getScrollRestorationKey` that was set later', async () => {
    const { router } = await setup({ scrollRestoration: true })
    router.update({
      ...router.options,
      getScrollRestorationKey: (location) => `later ${location.pathname}`,
    })
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    expect(windowTop).toBe(0)

    await router.navigate({ to: '/a' })

    expect(windowTop).toBe(300)
  })

  test('finds a box in a form that has a field with the name `children`', async () => {
    const form = document.createElement('form')
    const box = createBox()
    form.append(document.createElement('p'), 'text', box)
    document.body.append(form)
    // Browsers return the field.
    Object.defineProperty(form, 'children', {
      value: document.createElement('input'),
    })
    const { router } = await setup({ scrollRestoration: true })
    scrollBox(box, 30)
    scrollWindow(300)
    await router.navigate({ to: '/b' })
    scrollBox(box, 0)

    router.history.back()

    await vi.waitFor(() =>
      expect([windowTop, box.scrollTop]).toEqual([300, 30]),
    )
  })

  test('forgets a box that was removed before the page is left', async () => {
    const box = createBox('list')
    const { router } = await setup({ scrollRestoration: true })
    scrollBox(box, 30)
    box.remove()

    await router.navigate({ to: '/b' })
    router.history.back()
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/a'))

    expect(
      getElementScrollRestorationEntry(router, { id: 'list' }),
    ).toBeUndefined()
  })

  test('ignores invalid selectors', async () => {
    const box = createBox('main')
    const { router } = await setup({
      scrollToTopSelectors: [
        '#',
        () => null,
        () => {
          throw new Error('not there')
        },
        '[data-scroll-restoration-id="main"]',
      ],
    })
    scrollBox(box, 30)

    await router.navigate({ to: '/b' })

    expect(box.scrollTop).toBe(0)
  })
})
