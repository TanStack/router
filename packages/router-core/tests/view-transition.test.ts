import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, redirect } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { HistoryAction } from '@tanstack/history'
import type { AnyRouter, ViewTransitionOptions } from '../src'

const browser = document as any

function setup(options: {
  typesSupported: boolean
  defaultViewTransition?: boolean | ViewTransitionOptions
}) {
  const startViewTransition = vi.fn((argument: any) => ({
    updateCallbackDone: (argument.update ?? argument)(),
  }))
  browser.startViewTransition = startViewTransition
  vi.stubGlobal('CSS', { supports: () => options.typesSupported })

  const loader = vi.fn<() => unknown>()
  const signedIn = vi.fn(() => true)
  const root = new BaseRootRoute({})
  const page = (path: string) =>
    new BaseRoute({ getParentRoute: () => root, path, loader })
  const account = new BaseRoute({
    getParentRoute: () => root,
    path: '/account',
    beforeLoad: () => {
      if (!signedIn()) {
        throw redirect({ to: '/other' })
      }
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([
      page('/'),
      page('/page'),
      page('/other'),
      account,
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    defaultViewTransition: options.defaultViewTransition,
  })
  return { router, startViewTransition, loader, signedIn }
}

/** Shows `/`. `actions` has the action of every page that appears later. */
async function mount() {
  const actions: Array<HistoryAction | undefined> = []
  const { router, loader, signedIn } = setup({
    typesSupported: true,
    defaultViewTransition: {
      types: ({ action }) => {
        actions.push(action)
        return false
      },
    },
  })
  // Like the adapters.
  const unsubscribe = router.history.subscribe(router.load)
  await router.load()
  expect(actions.splice(0)).toEqual([undefined])
  return { router, actions, loader, signedIn, unsubscribe }
}

const isShown = (router: AnyRouter, href: string) =>
  vi.waitFor(() => {
    expect(router.state.status).toBe('idle')
    expect(router.state.resolvedLocation?.href).toBe(href)
  })

afterEach(() => {
  delete browser.startViewTransition
  vi.unstubAllGlobals()
})

describe.each([true, false])(
  'the browser knows transition types: %s',
  (typesSupported) => {
    test.each([{ types: ['slide', 'fast'] }, { types: [] }])(
      'passes $types',
      async ({ types }) => {
        const { router, startViewTransition } = setup({ typesSupported })
        await router.load()

        await router.navigate({ to: '/page', viewTransition: { types } })

        expect(startViewTransition).toHaveBeenCalledExactlyOnceWith(
          typesSupported
            ? { update: expect.any(Function), types }
            : expect.any(Function),
        )
        expect(router.state.location.pathname).toBe('/page')
      },
    )

    test('a function that returns false skips the transition', async () => {
      const types = vi.fn(() => false as const)
      const { router, startViewTransition } = setup({
        typesSupported,
        defaultViewTransition: { types },
      })
      await router.load()
      types.mockClear()

      await router.navigate({ to: '/page' })

      expect(types).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ pathChanged: true, hashChanged: false }),
      )
      expect(startViewTransition).not.toHaveBeenCalled()
      expect(router.state.matches.at(-1)?.pathname).toBe('/page')
    })
  },
)

test('a navigation can opt out of the default transition', async () => {
  const { router, startViewTransition } = setup({
    typesSupported: true,
    defaultViewTransition: true,
  })
  await router.load()
  startViewTransition.mockClear()

  await router.navigate({ to: '/page', viewTransition: false })
  expect(startViewTransition).not.toHaveBeenCalled()

  await router.navigate({ to: '/' })
  expect(startViewTransition).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
  )
})

test('a finished navigation does not pass its transition on', async () => {
  const { router, startViewTransition } = setup({ typesSupported: true })
  router.history.subscribe(router.load)
  await router.load()
  await router.navigate({ to: '/page', viewTransition: true })
  router.history.back()
  await isShown(router, '/')
  expect(startViewTransition).toHaveBeenCalledOnce()
})

test('router.invalidate() reloads the page without a transition', async () => {
  const { router, startViewTransition, loader } = setup({
    typesSupported: true,
    defaultViewTransition: true,
  })
  await router.load()
  startViewTransition.mockClear()
  loader.mockClear()

  await router.invalidate()
  expect(loader).toHaveBeenCalledOnce()
  expect(startViewTransition).not.toHaveBeenCalled()
})

test('a function knows what the history did', async () => {
  const { router, actions } = await mount()
  const steps: Array<[HistoryAction, string, () => void]> = [
    ['PUSH', '/page', () => router.navigate({ to: '/page' })],
    [
      'REPLACE',
      '/other',
      () => router.navigate({ to: '/other', replace: true }),
    ],
    ['PUSH', '/page', () => router.history.push('/page')],
    ['BACK', '/other', () => router.history.back()],
    ['FORWARD', '/page', () => router.history.forward()],
    ['GO', '/', () => router.history.go(-2)],
  ]
  for (const [action, href, navigate] of steps) {
    navigate()
    await isShown(router, href)
    expect(actions.splice(0)).toEqual([action])
  }
})

// The example of the navigation guide.
test('a function can tell the first page, Back and a new search apart', async () => {
  const { router, startViewTransition } = setup({
    typesSupported: true,
    defaultViewTransition: {
      types: ({ fromLocation, pathChanged, action }) => {
        if (!fromLocation || !pathChanged) {
          return false
        }
        return [action === 'BACK' ? 'slide-right' : 'slide-left']
      },
    },
  })
  router.history.subscribe(router.load)
  const steps: Array<[Array<Array<string>>, string, () => void]> = [
    [[], '/', () => router.load()],
    [[['slide-left']], '/page', () => router.navigate({ to: '/page' })],
    [
      [],
      '/page?tab=1',
      () => router.navigate({ to: '/page', search: { tab: 1 } }),
    ],
    [[], '/page', () => router.history.back()],
    [[['slide-right']], '/', () => router.history.back()],
    [[['slide-left']], '/page', () => router.history.forward()],
  ]
  for (const [transitions, href, navigate] of steps) {
    navigate()
    await isShown(router, href)
    expect(
      startViewTransition.mock.calls.splice(0).map(([{ types }]) => types),
    ).toEqual(transitions)
  }
})

test('a redirect keeps the action of its navigation', async () => {
  const { router, actions, signedIn } = await mount()
  await router.navigate({ to: '/account' })
  await router.navigate({ to: '/page' })
  actions.length = 0
  signedIn.mockReturnValue(false)

  router.history.back()
  await isShown(router, '/other')
  await router.navigate({ to: '/account' })
  await isShown(router, '/other')

  expect(actions).toEqual(['BACK', 'PUSH'])
})

test('a page that loads again and redirects is replaced', async () => {
  const { router, actions, signedIn } = await mount()
  await router.navigate({ to: '/account' })
  await router.navigate({ to: '/page' })
  router.history.back()
  await isShown(router, '/account')
  actions.length = 0

  signedIn.mockReturnValue(false)
  await router.invalidate()
  await isShown(router, '/other')
  expect(actions).toEqual(['REPLACE'])
})

test('there is no action without an event of the history', async () => {
  const { router, actions, unsubscribe } = await mount()
  await router.navigate({ to: '/page' })
  router.history.back()
  await isShown(router, '/')
  unsubscribe()
  actions.length = 0

  await router.load()
  await router.navigate({ to: '/other' })
  await router.navigate({ to: '/page', replace: true })
  expect(actions).toEqual([undefined, undefined, undefined])
})

test.each<[string, string, (router: AnyRouter) => unknown]>([
  ['it loads again', '/page', (router) => router.navigate({ to: '/page' })],
  [
    'its entry is replaced',
    '/other',
    (router) => router.navigate({ to: '/other', replace: true }),
  ],
])(
  'a navigation keeps its action when %s before its page appears',
  async (_name, href, change) => {
    const { router, actions, loader } = await mount()
    let finishLoading!: () => void
    loader.mockClear()
    loader.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
    )
    void router.navigate({ to: '/page' })
    await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())

    change(router)
    finishLoading()
    await isShown(router, href)
    expect(actions).toEqual(['PUSH'])
  },
)

test('Back while a page loads has its own action', async () => {
  const { router, actions, loader } = await mount()
  await router.navigate({ to: '/other' })
  actions.length = 0
  loader.mockClear()
  loader.mockReturnValueOnce(new Promise(() => {}))
  void router.navigate({ to: '/page', replace: true })
  await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())

  router.history.back()
  await isShown(router, '/')
  expect(actions).toEqual(['BACK'])
})

test.each(['onLoad', 'onBeforeRouteMount', 'onResolved'] as const)(
  'a listener of `%s` that navigates has its own action',
  async (event) => {
    const { router, actions } = await mount()
    const unsubscribe = router.subscribe(event, () => {
      unsubscribe()
      void router.navigate({ to: '/other', replace: true })
    })

    void router.navigate({ to: '/page' })
    await isShown(router, '/other')
    expect(actions).toEqual(['PUSH', 'REPLACE'])
  },
)

// Not documented, but many apps do this to add their own work.
test('an app can wrap the function that starts the transition', async () => {
  const { router, startViewTransition } = setup({ typesSupported: true })
  await router.load()
  const start = router.startViewTransition
  const wrapped = vi.fn((update: () => Promise<void>) => start(update))
  router.startViewTransition = wrapped
  const types = vi.fn(() => ['slide'])

  await router.navigate({ to: '/page', viewTransition: { types } })

  expect(wrapped).toHaveBeenCalledOnce()
  expect(types).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ pathChanged: true, hashChanged: false }),
  )
  expect(startViewTransition).toHaveBeenCalledExactlyOnceWith({
    update: expect.any(Function),
    types: ['slide'],
  })
  expect(router.state.matches.at(-1)?.pathname).toBe('/page')
})

test('a page that an app shows without a transition leaves no action behind', async () => {
  const { router, actions } = await mount()
  await router.navigate({ to: '/page' })
  actions.length = 0
  const start = router.startViewTransition
  // For example while the tab is hidden.
  router.startViewTransition = (update) => update()
  router.history.back()
  await isShown(router, '/')

  router.startViewTransition = start
  await router.navigate({ to: '/other', replace: true })
  expect(actions).toEqual(['REPLACE'])
})
