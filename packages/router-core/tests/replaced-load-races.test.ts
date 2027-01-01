// @module-tag process
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// More turns than any wait of a load needs to notice that it is over.
const turns = Array.from({ length: 25 }, (_, index) => index)

async function pass(count: number) {
  for (let turn = 0; turn < count; turn++) {
    await Promise.resolve()
  }
}

const settleTimers = () => new Promise((resolve) => setTimeout(resolve, 0))

const never = () => new Promise<never>(() => {})

type Loader = (context: { abortController: AbortController }) => unknown

function setup(page: {
  beforeLoad?: () => unknown
  loader?: Loader
  [option: string]: unknown
}) {
  const login = vi.fn()
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const pageRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    staleTime: Infinity,
    ...(page as {}),
  })
  const other = new BaseRoute({
    getParentRoute: () => root,
    path: '/other',
    loader: () => 'other',
  })
  const loginRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/login',
    beforeLoad: login,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, pageRoute, other, loginRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return { router, login, home, other }
}

/** The last navigation wins, no matter what the replaced load receives. */
async function expectOther(
  { router, login, other }: ReturnType<typeof setup>,
  navigations: Array<Promise<void>>,
) {
  const followed = login.mock.calls.length
  navigations.push(router.navigate({ to: '/other' }))
  await Promise.all(navigations)
  await settleTimers()
  expect(login).toHaveBeenCalledTimes(followed)
  expect(router.state).toMatchObject({
    status: 'idle',
    location: { pathname: '/other' },
    resolvedLocation: { pathname: '/other' },
  })
  expect(router.state.matches.at(-1)).toMatchObject({
    routeId: other.id,
    status: 'success',
    loaderData: 'other',
    isFetching: false,
  })
}

const outcomes: Array<[name: string, finish: (search?: () => {}) => unknown]> =
  [
    ['succeeds', () => ({ ready: true })],
    [
      'fails',
      () => {
        throw new Error('failed')
      },
    ],
    [
      'redirects',
      (search) => {
        throw redirect({ to: '/login', search })
      },
    ],
  ]

describe.each(outcomes)('work of a replaced load that %s', (_name, finish) => {
  test.each(['beforeLoad', 'loader', 'head'] as const)(
    'at any time around the replacement does not win over it: %s',
    async (kind) => {
      for (const count of turns) {
        const gate = createControlledPromise<void>()
        const started = vi.fn()
        const context = setup({
          [kind]: () => {
            started()
            return gate.then(() => finish())
          },
        })
        await context.router.load()
        const first = context.router.navigate({ to: '/page' })
        await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())

        gate.resolve()
        await pass(count)
        await expectOther(context, [first])
      }
    },
  )

  test('at any time around the replacement does not win over it: background refresh', async () => {
    for (const count of turns) {
      const gate = createControlledPromise<void>()
      const loader = vi
        .fn()
        .mockReturnValueOnce('first')
        .mockImplementationOnce(() => gate.then(() => finish()))
      const context = setup({ loader })
      await context.router.navigate({ to: '/page' })
      await context.router.invalidate()
      await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))

      gate.resolve()
      await pass(count)
      await expectOther(context, [])
    }
  })

  test.each(['beforeLoad', 'loader', 'head'] as const)(
    'after the replacement calls no more user code: %s',
    async (kind) => {
      const gate = createControlledPromise<void>()
      const started = vi.fn()
      const late = vi.fn()
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      const context = setup({
        loader: kind === 'beforeLoad' ? late : undefined,
        head: late,
        onError: late,
        errorComponent: Object.assign(() => null, { preload: late }),
        [kind]: () => {
          started()
          return gate.then(() => finish(late))
        },
      })
      if (kind === 'beforeLoad') {
        // The route file is only needed once the guard is done.
        context.router.routesByPath['/page'].lazy(late)
      }
      await context.router.load()
      const first = context.router.navigate({ to: '/page' })
      await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())
      // It does not wait for the work of the first one either.
      await expectOther(context, [first])

      gate.resolve()
      await settleTimers()
      expect(late).not.toHaveBeenCalled()
      expect(log).not.toHaveBeenCalled()
      expect(context.router.state.location.pathname).toBe('/other')
    },
  )
})

test('a route file that arrives after its page was left imports no component', async () => {
  const file = createControlledPromise<any>()
  const requested = createControlledPromise<void>()
  const preload = vi.fn(async () => {})
  const { router } = setup({})
  router.routesByPath['/page'].lazy(() => {
    requested.resolve()
    return file
  })
  await router.load()

  void router.navigate({ to: '/page' })
  await requested
  await router.navigate({ to: '/other' })
  file.resolve({
    options: { component: Object.assign(() => null, { preload }) },
  })
  await settleTimers()

  expect(preload).not.toHaveBeenCalled()
})

test('data from before an invalidation does not survive it', async () => {
  for (const count of turns) {
    const gate = createControlledPromise<string>()
    const loader = vi.fn().mockReturnValueOnce(gate).mockReturnValue('new')
    const { router } = setup({ loader })
    await router.load()
    void router.navigate({ to: '/page' })
    await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())

    gate.resolve('old')
    await pass(count)
    void router.invalidate()
    await router.navigate({ to: '/' })
    await router.navigate({ to: '/page' })
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.loaderData).toBe('new'),
    )
  }
})

test('a load that shouldReload replaces starts no loader', async () => {
  let leave = false
  const loader = vi.fn(() => 'data')
  const context = setup({
    loader,
    shouldReload: () => {
      if (leave) {
        leave = false
        void context.router.navigate({ to: '/other' })
      }
      return true
    },
  })
  await context.router.navigate({ to: '/page' })
  await context.router.navigate({ to: '/' })
  leave = true
  await context.router.navigate({ to: '/page' })
  await settleTimers()
  expect(context.router.state.location.pathname).toBe('/other')
  expect(loader).toHaveBeenCalledOnce()
})

test('a load that shouldReload replaces starts no loader of its layout', async () => {
  let leave = false
  const loader = vi.fn(() => 'layout')
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
    loader,
    gcTime: 0,
  })
  const page: any = new BaseRoute({
    getParentRoute: () => layout,
    path: '/page',
    loader: () => 'page',
    shouldReload: () => {
      if (leave) {
        leave = false
        void router.navigate({ to: '/' })
      }
      return true
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, layout.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
  })
  await router.load()
  await router.navigate({ to: '/' })
  loader.mockClear()
  leave = true
  await router.navigate({ to: '/layout/page' } as any)
  await settleTimers()
  expect(router.state.location.pathname).toBe('/')
  expect(loader).not.toHaveBeenCalled()
})

test('a loader that its load planned right before it was replaced serves the next load', async () => {
  let reload = false
  const loader = vi.fn(() => 'layout')
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
    loader,
    gcTime: 0,
  })
  const page = new BaseRoute({
    getParentRoute: () => layout,
    path: '/page',
    loader: () => 'page',
    shouldReload: () => {
      if (reload) {
        reload = false
        void router.load()
      }
      return false
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, layout.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ['/layout/page'] }),
  })
  await router.load()
  await router.navigate({ to: '/' })
  loader.mockClear()
  reload = true
  await router.navigate({ to: '/layout/page' })
  expect(router.state.matches.map((match) => match.loaderData)).toEqual([
    undefined,
    'layout',
    'page',
  ])
  expect(loader).toHaveBeenCalledOnce()
})

describe('loaders that nothing uses anymore are aborted', () => {
  test('when a load is replaced before it could join them', async () => {
    const signals: Array<AbortSignal> = []
    let guard = Promise.resolve()
    const { router } = setup({
      beforeLoad: () => guard,
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return never()
      },
    })
    void router.navigate({ to: '/page' })
    await vi.waitFor(() => expect(signals).toHaveLength(1))

    guard = never()
    void router.load()
    await settleTimers()
    expect(signals[0]!.aborted).toBe(false)

    await router.navigate({ to: '/other' })
    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(true)
  })

  test('when a preload of a route without preloading ran in between', async () => {
    const signals: Array<AbortSignal> = []
    const { router } = setup({
      preload: false,
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return never()
      },
    })
    await router.load()
    void router.navigate({ to: '/page' })
    await vi.waitFor(() => expect(signals).toHaveLength(1))

    await router.preloadRoute({ to: '/page' })
    await router.navigate({ to: '/other' })
    expect(signals).toHaveLength(1)
    expect(signals[0]!.aborted).toBe(true)
  })

  test('when an invalidation cancels their preload', async () => {
    const signals: Array<AbortSignal> = []
    const { router } = setup({
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return never()
      },
    })
    await router.load()
    void router.preloadRoute({ to: '/page' })
    await vi.waitFor(() => expect(signals).toHaveLength(1))

    await router.invalidate()
    expect(signals[0]!.aborted).toBe(true)
  })

  test('when their load has left for a document while a preload shared them', async () => {
    const signals: Array<AbortSignal> = []
    const data = createControlledPromise<string>()
    const root = new BaseRootRoute({})
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      path: '/layout',
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return data
      },
    })
    const mail = new BaseRoute({
      getParentRoute: () => layout,
      path: '/mail',
      loader: () => redirect({ href: 'mailto:someone@example.com' }),
    })
    const page = new BaseRoute({ getParentRoute: () => layout, path: '/page' })
    const router = createTestRouter({
      routeTree: root.addChildren([home, layout.addChildren([mail, page])]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })
    await router.load()
    const replace = vi.fn()
    vi.stubGlobal('window', { location: { replace } })

    // A mail link leaves the page open.
    void router.navigate({ to: '/layout/mail' })
    const preload = router.preloadRoute({ to: '/layout/page' })
    await vi.waitFor(() => expect(replace).toHaveBeenCalledOnce())
    data.resolve('data')
    await preload
    await settleTimers()
    expect(signals.map((signal) => signal.aborted)).toEqual([false])

    router.clearCache()
    expect(signals.map((signal) => signal.aborted)).toEqual([true])
  })

  test('but not while refreshed data is still on screen', async () => {
    const signals: Array<AbortSignal> = []
    const guard = createControlledPromise<void>()
    const { router } = setup({
      gcTime: 0,
      loader: ({ abortController }) => {
        signals.push(abortController.signal)
        return signals.length
      },
    })
    router.routesByPath['/other'].options.beforeLoad = () => guard
    await router.navigate({ to: '/page' })
    await router.invalidate()
    await vi.waitFor(() =>
      expect(router.state.matches.at(-1)?.loaderData).toBe(2),
    )

    const next = router.navigate({ to: '/other' })
    await settleTimers()
    expect(signals.map((signal) => signal.aborted)).toEqual([true, false])
    guard.resolve()
    await next
    expect(signals.map((signal) => signal.aborted)).toEqual([true, true])
  })
})

test('a redirect that leaves the app ends the load without pending UI', async () => {
  vi.useFakeTimers()
  let signal: AbortSignal | undefined
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: '/layout',
    pendingMs: 100,
    pendingComponent: () => null,
    loader: ({ abortController }) => {
      signal = abortController.signal
      return never()
    },
  })
  const page = new BaseRoute({
    getParentRoute: () => layout,
    path: '/page',
    loader: () => redirect({ href: 'https://other.example/' }),
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, layout.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  const replace = vi.fn()
  vi.stubGlobal('window', { location: { replace } })

  void router.navigate({ to: '/layout/page' })
  await vi.advanceTimersByTimeAsync(0)
  expect(replace).toHaveBeenCalledExactlyOnceWith('https://other.example/')
  expect(signal?.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(200)
  expect(router.state.matches.at(-1)?.routeId).toBe(home.id)
})
