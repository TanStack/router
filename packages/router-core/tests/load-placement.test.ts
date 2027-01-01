import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  isNotFound,
  notFound,
  redirect,
} from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
import type { AnyRouteMatch } from '../src'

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
  expect(isNotFound(router.state.matches[0]!.error)).toBe(true)
  expect(parent?.loaderData).toBe('ready')
  expect(parent!.error).toBeUndefined()
})

test.each([true, false])(
  'a required layout reports its import failure (server=%s)',
  async (isServer) => {
    const cause = new Error('section import')
    const root = new BaseRootRoute({})
    const onError = vi.fn(() => {
      throw redirect({ to: '/login' })
    })
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      component: () => null,
      onError,
    }).lazy(async () => {
      throw cause
    })
    const item = new BaseRoute({
      getParentRoute: () => section,
      path: 'item',
      notFoundComponent: () => null,
      loader: () => notFound(),
    })
    const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
    const path = '/section/item'
    const router = createTestRouter({
      routeTree: root.addChildren([section.addChildren([item]), login]),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer,
    })
    const response = await (isServer
      ? loadServerResponse(router, path)
      : router.load())
    expect(
      response?.headers.get('Location') ?? router.state.location.pathname,
    ).toBe('/login')
    expect(onError).toHaveBeenCalledExactlyOnceWith(cause)
  },
)

test.each(['beforeLoad', 'loader'] as const)(
  'keeps the handling layout and skips hidden routes after a %s failure',
  async (hook) => {
    for (const failure of [
      new Error('offline'),
      undefined,
      notFound({ data: 'item' }),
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
      const groupLoader = vi.fn(() => undefined)
      const group = new BaseRoute({
        getParentRoute: () => section,
        path: 'group',
        loader: groupLoader,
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
        expect(layout.error).toEqual(
          missing ? { ...failure, routeId: section.id } : failure,
        )
        expect(onEnter).not.toHaveBeenCalled()
        // A failed guard loads nothing below the layout that displays it.
        expect(groupLoader).toHaveBeenCalledTimes(hook === 'loader' ? 1 : 0)
        groupLoader.mockClear()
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

test.each([
  ['a failed guard', false],
  ['a failed guard', true],
  ['a failed loader', false],
  ['a failed loader', true],
  ['a failed data-only loader', true],
  ['an unknown URL', false],
  ['an unknown URL', true],
] as const)(
  'the first load shows %s in the layout whose lazy file has the view, like later ones (server=%s)',
  async (cause, isServer) => {
    const failure = new Error('failed')
    const fail = () => {
      throw failure
    }
    const views = { errorComponent: () => null, notFoundComponent: () => null }
    const root = new BaseRootRoute(views)
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      ssr: cause === 'a failed data-only loader' ? 'data-only' : true,
      loader: () => 'section',
    }).lazy(async () => ({ options: views }) as any)
    const item = new BaseRoute({
      getParentRoute: () => section,
      path: 'item',
      beforeLoad: cause === 'a failed guard' ? fail : undefined,
      loader: cause.endsWith('loader') ? fail : undefined,
    })
    // The requests of a server share the route definitions.
    const routeTree = root.addChildren([section.addChildren([item])])
    const isMiss = cause === 'an unknown URL'
    const path = isMiss ? '/section/unknown' : '/section/item'

    for (const load of ['first', 'second']) {
      const router = createTestRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [path] }),
        isServer,
      })
      if (isServer) {
        const response = await loadServerResponse(router, path)
        expect(response.status, load).toBe(isMiss ? 404 : 500)
      } else {
        await router.load()
      }

      expect(router.state.matches[0]!.error, load).toBeUndefined()
      // Only the routes down to the view load their data.
      expect(router.state.matches[1], load).toMatchObject({
        status: 'success',
        error: isMiss ? undefined : failure,
        loaderData: 'section',
      })
    }
  },
)

test('a hidden route does not keep the failure of an earlier load', async () => {
  let parentFails = false
  const root = new BaseRootRoute({})
  const parent = new BaseRoute({
    getParentRoute: () => root,
    path: 'parent',
    errorComponent: () => null,
    beforeLoad: () => {
      if (parentFails) {
        throw new Error('parent failed')
      }
    },
  })
  const child = new BaseRoute({
    getParentRoute: () => parent,
    path: 'child',
    errorComponent: () => null,
    loader: () => {
      throw new Error('child failed')
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([parent.addChildren([child])]),
    history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
  })
  await router.load()
  expect(router.state.matches[2]).toMatchObject({
    status: 'error',
    error: expect.objectContaining({ message: 'child failed' }),
  })

  parentFails = true
  await router.load()

  expect(router.state.matches[1]).toMatchObject({
    status: 'error',
    error: expect.objectContaining({ message: 'parent failed' }),
  })
  // The child was not loaded again: it has no result, not the old one.
  expect(router.state.matches[2]).toMatchObject({
    status: 'pending',
    error: undefined,
  })
})

test('a failed guard keeps its route from redirecting through a hidden loader', async () => {
  const failure = new Error('item guard')
  const sectionLoader = vi.fn(() => 'section')
  const groupLoader = vi.fn(() => {
    throw redirect({ to: '/login' })
  })
  const root = new BaseRootRoute({})
  const section = new BaseRoute({
    getParentRoute: () => root,
    path: 'section',
    errorComponent: () => null,
    loader: sectionLoader,
  })
  const group = new BaseRoute({
    getParentRoute: () => section,
    path: 'group',
    loader: groupLoader,
  })
  const item = new BaseRoute({
    getParentRoute: () => group,
    path: 'item',
    beforeLoad: () => {
      throw failure
    },
  })
  const login = new BaseRoute({ getParentRoute: () => root, path: 'login' })
  const router = createTestRouter({
    routeTree: root.addChildren([
      section.addChildren([group.addChildren([item])]),
      login,
    ]),
    history: createMemoryHistory({ initialEntries: ['/section/group/item'] }),
  })

  await router.load()

  expect(router.state.location.pathname).toBe('/section/group/item')
  expect(groupLoader).not.toHaveBeenCalled()
  expect(sectionLoader).toHaveBeenCalledOnce()
  expect(router.state.matches[1]).toMatchObject({
    status: 'success',
    loaderData: 'section',
    error: failure,
  })
})

test('errorComponent: false leaves a load error to the next handler', async () => {
  const failure = new Error('page failed')
  const create = (sectionHandles: boolean) => {
    const preload = vi.fn(async () => {})
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: sectionHandles ? () => null : undefined,
    })
    const page = new BaseRoute({
      getParentRoute: () => section,
      path: 'page',
      errorComponent: false,
      loader: () => {
        throw failure
      },
    })
    // Adapters declare the router default; core only reads it.
    const options = {
      routeTree: root.addChildren([section.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/section/page'] }),
      defaultErrorComponent: Object.assign(() => null, { preload }),
    }
    const router = createTestRouter(options)
    return { router, preload }
  }

  // A layout with a handler displays the error in its outlet.
  const handled = create(true)
  await handled.router.load()
  expect(handled.router.state.matches[1]).toMatchObject({
    status: 'success',
    error: failure,
  })
  expect(handled.router.state.matches[2]!.status).toBe('pending')
  expect(handled.preload).not.toHaveBeenCalled()

  // Without one, the router default replaces the failed route.
  const fallback = create(false)
  await fallback.router.load()
  expect(fallback.router.state.matches[2]).toMatchObject({
    status: 'error',
    error: failure,
  })
  expect(fallback.preload).toHaveBeenCalledOnce()
})

test.each(
  (['error', 'notFound'] as const).flatMap((kind) =>
    (['first load', 'refresh'] as const).flatMap((attempt) =>
      (['invalidate', 'return', 'descend'] as const).map((retry) => ({
        kind,
        attempt,
        retry,
      })),
    ),
  ),
)(
  'a route whose $attempt failed in a layout ($kind) shows nothing new before its retry has data ($retry)',
  async ({ kind, attempt, retry }) => {
    const data = createControlledPromise<string>()
    const failure = kind === 'error' ? new Error('offline') : notFound()
    const loader = vi.fn<() => unknown>()
    if (attempt === 'refresh') {
      loader.mockReturnValueOnce('old')
    }
    loader.mockRejectedValueOnce(failure).mockReturnValue(data)
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: () => null,
      notFoundComponent: () => null,
    })
    const posts = new BaseRoute({
      getParentRoute: () => section,
      path: 'posts',
      loader,
    })
    const post = new BaseRoute({ getParentRoute: () => posts, path: '$id' })
    const other = new BaseRoute({ getParentRoute: () => root, path: 'other' })
    const router = createTestRouter({
      routeTree: root.addChildren([
        section.addChildren([posts.addChildren([post])]),
        other,
      ]),
      history: createMemoryHistory({ initialEntries: ['/section/posts'] }),
    })
    await router.load()
    if (attempt === 'refresh') {
      await router.invalidate()
    }
    await vi.waitFor(() => expect(router.state.matches[1]!.error).toBeDefined())
    expect(router.state.matches.map((match) => match.status)).toEqual([
      'success',
      'success',
      'pending',
    ])
    const loads = loader.mock.calls.length
    if (retry === 'return') {
      await router.navigate({ to: '/other' })
    }
    const shown = () =>
      router.state.matches.map((match) => [match.routeId, match.error])
    const before = shown()

    const done =
      retry === 'invalidate'
        ? router.invalidate()
        : retry === 'return'
          ? router.navigate({ to: '/section/posts' })
          : router.navigate({ to: '/section/posts/$id', params: { id: '1' } })
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(loads + 1))
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(shown()).toEqual(before)

    data.resolve('ready')
    await done
    expect(router.state.matches[1]!.error).toBeUndefined()
    expect(router.state.matches[2]).toMatchObject({
      status: 'success',
      loaderData: 'ready',
    })
  },
)

test.each(['section', 'page'] as const)(
  'the next navigation refreshes a cached page after the guard of the %s failed',
  async (guarded) => {
    const loader = vi.fn().mockReturnValueOnce('old').mockReturnValue('new')
    const beforeLoad = vi.fn()
    const root = new BaseRootRoute({ errorComponent: () => null })
    const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      beforeLoad: guarded === 'section' ? beforeLoad : undefined,
    })
    const page = new BaseRoute({
      getParentRoute: () => section,
      path: 'page',
      beforeLoad: guarded === 'page' ? beforeLoad : undefined,
      loader,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([home, section.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/section/page'] }),
    })
    await router.load()
    await router.navigate({ to: '/' })
    beforeLoad.mockRejectedValueOnce(new Error('signed out'))
    await router.navigate({ to: '/section/page' })
    expect(router.state.matches[0]!.error).toEqual(new Error('signed out'))

    await router.navigate({ to: '/section/page', hash: 'comments' })
    expect(router.state.matches[0]!.error).toBeUndefined()
    await vi.waitFor(() =>
      expect(router.state.matches[2]!.loaderData).toBe('new'),
    )
  },
)

test('a page loads again when its refresh failed together with that of its layout', async () => {
  const load = (name: string) =>
    vi
      .fn()
      .mockResolvedValueOnce(`old ${name}`)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(`new ${name}`)
  const loaders = [load('posts'), load('post')]
  const root = new BaseRootRoute({})
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts',
    staleTime: Infinity,
    loader: loaders[0],
  })
  const post = new BaseRoute({
    getParentRoute: () => posts,
    path: '$id',
    staleTime: Infinity,
    loader: loaders[1],
  })
  const router = createTestRouter({
    routeTree: root.addChildren([posts.addChildren([post])]),
    history: createMemoryHistory({ initialEntries: ['/posts/1'] }),
  })
  await router.load()
  await router.invalidate()
  await vi.waitFor(() => expect(router.state.matches[1]!.status).toBe('error'))

  await router.navigate({ to: '.', search: { tab: 'comments' } } as any)
  await vi.waitFor(() =>
    expect(router.state.matches.slice(1)).toMatchObject([
      { status: 'success', loaderData: 'new posts' },
      { status: 'success', loaderData: 'new post' },
    ]),
  )
  expect(loaders.map((loader) => loader.mock.calls.length)).toEqual([3, 3])
})

test.each(['is still on screen', 'is cached'] as const)(
  'a page whose guard failed once does not load its data again (%s)',
  async (state) => {
    let offline = false
    const loader = vi.fn(() => 'data')
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: () => null,
    })
    const home = new BaseRoute({ getParentRoute: () => section, path: 'home' })
    const page = new BaseRoute({
      getParentRoute: () => section,
      path: 'page',
      staleTime: Infinity,
      beforeLoad: () => {
        if (offline) {
          throw new Error('offline')
        }
      },
      loader,
    })
    const router = createTestRouter({
      routeTree: root.addChildren([section.addChildren([home, page])]),
      history: createMemoryHistory({ initialEntries: ['/section/page'] }),
    })
    await router.load()
    if (state === 'is cached') {
      await router.navigate({ to: '/section/home' })
    }

    offline = true
    await router.navigate({ to: '/section/page' })
    expect(router.state.matches[1]!.error).toEqual(new Error('offline'))

    offline = false
    await router.navigate({ to: '/section/page' })
    expect(router.state.matches[1]!.error).toBeUndefined()
    expect(router.state.matches[2]).toMatchObject({
      status: 'success',
      loaderData: 'data',
    })
    expect(loader).toHaveBeenCalledOnce()
  },
)

test('a failed reload does not bring the cached data back', async () => {
  const handler = vi
    .fn()
    .mockResolvedValueOnce('old')
    .mockRejectedValueOnce(notFound())
    .mockResolvedValue('new')
  const root = new BaseRootRoute({ notFoundComponent: () => null })
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const post = new BaseRoute({
    getParentRoute: () => root,
    path: 'post',
    staleTime: Infinity,
    // Only the second visit asks for new data.
    shouldReload: vi.fn().mockReturnValueOnce(true),
    loader: { staleReloadMode: 'blocking', handler },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, post]),
    history: createMemoryHistory({ initialEntries: ['/post'] }),
  })
  await router.load()
  await router.navigate({ to: '/' })
  await router.navigate({ to: '/post' })
  expect(router.state.matches[0]!._outlet).toBe('notFound')

  await router.navigate({ to: '/post', hash: 'comments' })
  expect(router.state.matches[0]!._outlet).toBeUndefined()
  expect(router.state.matches[1]).toMatchObject({
    status: 'success',
    loaderData: 'new',
  })
  expect(handler).toHaveBeenCalledTimes(3)
})

test.each(
  (['/section/home', '/'] as const).flatMap((from) => [
    { from, hook: 'loader', failure: new Error('offline') },
    { from, hook: 'loader', failure: notFound() },
    { from, hook: 'beforeLoad', failure: new Error('offline') },
    { from, hook: 'beforeLoad', failure: notFound() },
  ]),
)(
  'a failed page is pending below its layout while the code of the view loads (from $from, $hook, $failure)',
  async ({ from, hook, failure }) => {
    const code = createControlledPromise<void>()
    const view = Object.assign(() => null, { preload: () => code })
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: view,
      notFoundComponent: view,
    })
    const start = new BaseRoute({ getParentRoute: () => root, path: '/' })
    const home = new BaseRoute({ getParentRoute: () => section, path: 'home' })
    const page = new BaseRoute({
      getParentRoute: () => section,
      path: 'page',
      [hook]: () => Promise.reject(failure),
    })
    // Adapters declare the router default; core only reads it.
    const options = {
      routeTree: root.addChildren([start, section.addChildren([home, page])]),
      history: createMemoryHistory({ initialEntries: [from] }),
      defaultPendingComponent: () => null,
      defaultPendingMs: 10,
    }
    const router = createTestRouter(options)
    await router.load()

    const done = router.navigate({ to: '/section/page' })
    await new Promise<void>((resolve) => setTimeout(resolve, 40))
    expect(
      router.state.matches.map(({ routeId, status }) => [routeId, status]),
    ).toEqual([
      [root.id, 'success'],
      [section.id, 'success'],
      [page.id, 'pending'],
    ])

    code.resolve()
    await done
    expect(router.state.matches[1]).toMatchObject({
      status: 'success',
      error: failure,
    })
  },
)

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** A component whose code takes `ms`. */
const code = (ms: number) =>
  Object.assign(() => null, { preload: () => (ms ? wait(ms) : undefined) })

const view = code(0)

const failAfter = (ms: number, failure: unknown) => async () => {
  await wait(ms)
  throw failure
}

/** An app with the pages `/` and `/layout/page/child` that runs on fake timers. */
async function createApp(
  options: Partial<
    Record<'root' | 'home' | 'layout' | 'page' | 'child', object>
  >,
  layoutFile?: () => Promise<any>,
) {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const root = new BaseRootRoute(options.root)
  const home = new BaseRoute({
    getParentRoute: () => root,
    path: '/',
    ...options.home,
  })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: 'layout',
    ...options.layout,
  })
  if (layoutFile) {
    layout.lazy(layoutFile)
  }
  const page = new BaseRoute({
    getParentRoute: () => layout,
    path: 'page',
    pendingMs: 100,
    pendingMinMs: 500,
    pendingComponent: view,
    ...options.page,
  } as any)
  const child = new BaseRoute({
    getParentRoute: () => page,
    path: 'child',
    ...options.child,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([
      home,
      layout.addChildren([page.addChildren([child])]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  router.startTransition = async (publish) => {
    publish()
    return true
  }
  await router.load()

  /** The last route on screen, with the view that it shows. */
  const screen = () => {
    const match =
      router.state.matches.find(
        ({ status, _outlet }) => status !== 'success' || _outlet,
      ) ?? router.state.matches.at(-1)!
    const { routeId, status, _outlet } = match
    return `${routeId} ${(status === 'success' && _outlet) || status}`
  }
  return {
    router,
    screen,
    navigate: (to: string) => router.navigate({ to } as any),
  }
}

describe.each([
  ['code', { component: code(150) }],
  ['data', { loader: () => wait(150) }],
])('when the %s of its layout arrives last', (_, layout) => {
  test.each<
    [name: string, to: string, expected: string, page: object, child?: object]
  >([
    [
      'a loader error',
      '/layout/page',
      'error',
      { loader: failAfter(10, new Error('offline')) },
    ],
    [
      'a loader miss',
      '/layout/page',
      'notFound',
      { loader: failAfter(10, notFound()) },
    ],
    [
      'a loader error of its child',
      '/layout/page/child',
      'error',
      {},
      { loader: failAfter(10, new Error('offline')) },
    ],
    [
      'a loader miss of its child',
      '/layout/page/child',
      'notFound',
      {},
      { loader: failAfter(10, notFound()) },
    ],
    [
      'a validation error',
      '/layout/page',
      'error',
      {
        validateSearch: () => {
          throw new Error('invalid')
        },
      },
    ],
    ['an unknown URL', '/layout/page/missing', 'notFound', {}],
  ])('a page shows %s at once', async (_, to, expected, page, child) => {
    const { navigate, screen } = await createApp({
      layout,
      page: { errorComponent: view, notFoundComponent: view, ...page },
      child,
    })

    const done = navigate(to)
    await vi.advanceTimersByTimeAsync(149)
    expect(screen()).toBe('/ success')

    await vi.advanceTimersByTimeAsync(1)
    expect(screen()).toBe(`/layout/page ${expected}`)
    await done
  })

  test.each([
    ['loader', { loader: failAfter(10, new Error('offline')) }],
    ['guard', { beforeLoad: failAfter(10, new Error('offline')) }],
  ])('the layout shows the error of a %s at once', async (_, page) => {
    const { navigate, screen } = await createApp({
      layout: { errorComponent: view, ...layout },
      page: { pendingComponent: undefined, ...page },
      child: {
        component: code(300),
        pendingMs: 100,
        pendingMinMs: 500,
        pendingComponent: view,
      },
    })

    const done = navigate('/layout/page/child')
    await vi.advanceTimersByTimeAsync(170)
    expect(screen()).toBe('/layout error')
    await done
  })
})

const throwOffline = () => {
  throw new Error('offline')
}

test.each<[name: string, layoutMs: number, page: object]>([
  ['loader', 0, { loader: failAfter(10, new Error('offline')) }],
  [
    'loader before the code of its layout has arrived',
    50,
    { loader: failAfter(10, new Error('offline')) },
  ],
  ['synchronous guard', 0, { beforeLoad: throwOffline }],
  ['search validation', 0, { validateSearch: throwOffline }],
])(
  'a page shows its pending UI after pendingMs while the code of its error view loads: failed %s',
  async (_, layoutMs, page) => {
    const { navigate, screen } = await createApp({
      layout: { component: code(layoutMs) },
      page: { errorComponent: code(300), ...page },
    })

    const done = navigate('/layout/page')
    await vi.advanceTimersByTimeAsync(99)
    expect(screen()).toBe('/ success')

    await vi.advanceTimersByTimeAsync(1)
    expect(screen()).toBe('/layout/page pending')

    await vi.advanceTimersByTimeAsync(500)
    expect(screen()).toBe('/layout/page error')
    await done
  },
)

test.each<[kind: string, viewMs: number, end: number, failure: unknown]>([
  ['error', 0, 600, new Error('offline')],
  ['error', 700, 810, new Error('offline')],
  ['notFound', 0, 600, notFound()],
  ['notFound', 700, 810, notFound()],
])(
  'the pending UI of a page stays until its layout can show the failure (%s view, %i ms of code)',
  async (kind, viewMs, end, failure) => {
    const { navigate, screen } = await createApp({
      layout: {
        errorComponent: code(viewMs),
        notFoundComponent: code(viewMs),
        pendingMs: 100,
        pendingComponent: view,
      },
      page: { loader: failAfter(110, failure) },
      // Arrives while the failure waits.
      child: { component: code(150) },
    })

    const done = navigate('/layout/page/child')
    await vi.advanceTimersByTimeAsync(90)
    for (let elapsed = 100; elapsed < end; elapsed += 10) {
      await vi.advanceTimersByTimeAsync(10)
      expect(screen()).toBe('/layout/page pending')
    }
    await vi.advanceTimersByTimeAsync(10)
    expect(screen()).toBe(`/layout ${kind}`)
    await done
  },
)

test('a page shows its pending UI on the visit after a layout showed the failure of its guard', async () => {
  const beforeLoad = vi
    .fn(() => wait(200))
    .mockImplementationOnce(failAfter(10, new Error('signed out')))
  const { navigate, screen } = await createApp({
    layout: { errorComponent: view },
    page: { beforeLoad, pendingMinMs: 0 },
  })
  const failed = navigate('/layout/page')
  await vi.advanceTimersByTimeAsync(10)
  await failed
  expect(screen()).toBe('/layout error')

  const done = navigate('/layout/page')
  await vi.advanceTimersByTimeAsync(99)
  expect(screen()).toBe('/layout error')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout/page pending')
  await vi.advanceTimersByTimeAsync(100)
  expect(screen()).toBe('/layout/page success')
  await done
})

test('a layout whose loader failed is not rendered without its data on the next load', async () => {
  const loader = vi
    .fn(() => wait(50))
    .mockImplementationOnce(failAfter(10, new Error('offline')))
  const { navigate, router, screen } = await createApp({
    root: { errorComponent: view },
    layout: { loader },
    page: { beforeLoad: () => {}, loader: () => wait(300) },
  })
  const failed = navigate('/layout/page')
  await vi.advanceTimersByTimeAsync(300)
  await failed
  expect(screen()).toBe('__root__ error')

  const done = router.invalidate()
  await vi.advanceTimersByTimeAsync(49)
  expect(screen()).toBe('__root__ error')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout/page success')
  await done
})

test('the failure of a guard stays with the view that was chosen for it when the file of a layout arrives later', async () => {
  const data = createControlledPromise<string>()
  const loader = vi.fn(() => data)
  let online = false
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const store = new BaseRoute({
    getParentRoute: () => root,
    path: 'store',
    loader,
    notFoundComponent: () => null,
  })
  const shelf = new BaseRoute({
    getParentRoute: () => store,
    path: 'shelf',
    loader: () => 'books',
  }).lazy(async () => {
    if (!online) {
      throw new Error('offline')
    }
    return { options: { notFoundComponent: () => null } } as any
  })
  const sold = new BaseRoute({
    getParentRoute: () => shelf,
    path: 'sold',
    beforeLoad: () => {
      throw notFound()
    },
  })
  const book = new BaseRoute({ getParentRoute: () => shelf, path: 'book' })
  const router = createTestRouter({
    routeTree: root.addChildren([
      home,
      store.addChildren([shelf.addChildren([sold, book])]),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()

  const navigation = router.navigate({ to: '/store/shelf/sold' })
  await vi.waitFor(() => expect(loader).toHaveBeenCalled())
  online = true
  const preload = router.preloadRoute({ to: '/store/shelf/book' })
  await vi.waitFor(() =>
    expect(shelf.options.notFoundComponent).toBeInstanceOf(Function),
  )
  data.resolve('open')
  await Promise.all([navigation, preload])

  // The shelf has not loaded its data: this navigation needs nothing below
  // the store.
  expect(
    router.state.matches
      .filter(({ error }) => isNotFound(error))
      .map(({ routeId, loaderData }) => [routeId, loaderData]),
  ).toEqual([[store.id, 'open']])
})

test('a page whose loader failed together with that of its layout is not rendered without its data on the next load', async () => {
  const failsOnce = (ms: number) =>
    vi
      .fn(() => wait(ms))
      .mockImplementationOnce(failAfter(10, new Error('offline')))
  const { navigate, router, screen } = await createApp({
    layout: { loader: failsOnce(20) },
    page: { loader: failsOnce(50), pendingComponent: undefined },
  })
  const failed = navigate('/layout/page')
  await vi.advanceTimersByTimeAsync(10)
  await failed
  expect(screen()).toBe('/layout error')

  const done = router.invalidate()
  await vi.advanceTimersByTimeAsync(49)
  expect(screen()).toBe('/layout error')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout/page success')
  await done
})

test('the page on screen keeps its context while the file of a layout loads for an unknown URL', async () => {
  const context = { user: 'Ada' }
  const { navigate, router, screen } = await createApp(
    {
      root: {
        // Runs again on the way to the unknown URL, and longer than `pendingMs`.
        beforeLoad: vi
          .fn(() => wait(150).then(() => context))
          .mockImplementationOnce(() => Promise.resolve(context)),
      },
      layout: { pendingMs: 100, pendingMinMs: 0, pendingComponent: view },
    },
    () => wait(150).then(() => ({ options: { notFoundComponent: view } })),
  )
  const done = navigate('/layout/missing')
  for (let elapsed = 0; elapsed < 300; elapsed += 10) {
    expect(screen()).toBe('/ success')
    expect(router.state.matches[0]!.context).toMatchObject(context)
    await vi.advanceTimersByTimeAsync(10)
  }
  expect(screen()).toBe('/layout notFound')
  await done
})

test.each(['validateSearch', 'beforeLoad'] as const)(
  'a layout keeps its context while the code of the view for an error of its %s loads',
  async (hook) => {
    let failing: string | undefined
    const run = (name: string, result: object) => () => {
      if (name === failing) {
        throw new Error('signed out')
      }
      return result
    }
    const { navigate, router, screen } = await createApp({
      layout: {
        validateSearch: run('validateSearch', {}),
        beforeLoad: run('beforeLoad', { role: 'editor' }),
        loader: () => 'data',
        errorComponent: code(200),
      },
      page: { loader: () => wait(1000), pendingMinMs: 0 },
    })
    // The data of the layout is cached.
    await navigate('/layout')
    await navigate('/')
    void navigate('/layout/page')
    await vi.advanceTimersByTimeAsync(100)
    expect(screen()).toBe('/layout/page pending')

    failing = hook
    const done = navigate('/layout/page/child')
    for (let elapsed = 0; elapsed < 200; elapsed += 10) {
      expect(screen()).toBe('/layout/page pending')
      expect(router.state.matches[1]!.context).toMatchObject({ role: 'editor' })
      await vi.advanceTimersByTimeAsync(10)
    }
    expect(screen()).toBe('/layout error')
    await done
  },
)

test('an unknown URL shows no pending UI when the file of the layout above it is there at once', async () => {
  const { navigate, screen } = await createApp(
    {
      root: { notFoundComponent: view },
      layout: { pendingMs: 0, pendingComponent: view },
    },
    () => Promise.resolve({ options: {} }),
  )
  const done = navigate('/layout/missing')
  await vi.advanceTimersByTimeAsync(0)
  expect(screen()).toBe('__root__ notFound')
  await done
})

test('a layout does not show its pending UI early when a second navigation takes over', async () => {
  const { navigate, screen } = await createApp({
    layout: {
      beforeLoad: () => wait(20),
      pendingMs: 100,
      pendingComponent: view,
    },
    page: { component: code(60), pendingComponent: undefined },
  })
  void navigate('/layout/page')
  // The guard has ended, only the code of the page is missing.
  await vi.advanceTimersByTimeAsync(40)

  const done = navigate('/layout/page/child')
  await vi.advanceTimersByTimeAsync(79)
  expect(screen()).toBe('/ success')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout/page/child success')
  await done
})

test('a page replaces pending UI at once that was visible for pendingMinMs in earlier loads', async () => {
  const { navigate, screen } = await createApp({
    home: {
      beforeLoad: vi
        .fn(() => wait(300))
        .mockImplementationOnce(() => Promise.resolve()),
    },
    layout: {
      loader: () => wait(150),
      pendingMs: 0,
      pendingMinMs: 200,
      pendingComponent: view,
    },
  })
  void navigate('/layout/page')
  await vi.advanceTimersByTimeAsync(160)
  void navigate('/')
  await vi.advanceTimersByTimeAsync(60)
  expect(screen()).toBe('/layout pending')

  const done = navigate('/layout/page/child')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout/page/child success')
  await done
})

test('a page replaces the not-found view of an unknown URL below it at once', async () => {
  const { navigate, screen } = await createApp({
    root: { notFoundComponent: view },
    layout: { loader: () => 'data', pendingComponent: view, pendingMinMs: 500 },
  })
  await navigate('/layout/missing')
  expect(screen()).toBe('__root__ notFound')

  const done = navigate('/layout')
  await vi.advanceTimersByTimeAsync(1)
  expect(screen()).toBe('/layout success')
  await done
})

test.each<[page: object, guardMs: number, takeOverMs: number]>([
  [{ component: code(50) }, 0, 20],
  [{ component: code(50) }, 10, 20],
  [{ loader: () => wait(50) }, 0, 70],
  [{ loader: () => wait(50) }, 10, 70],
])(
  'pending UI stays for pendingMinMs when a navigation within the page takes over (page: %o, guard of the layout: %i ms)',
  async (page, guardMs, takeOverMs) => {
    const { navigate, router, screen } = await createApp({
      layout: {
        beforeLoad: () => (guardMs ? wait(guardMs) : undefined),
        pendingMs: 100,
        pendingComponent: view,
      },
      page: { loader: () => 'data', pendingMs: 0, ...page },
    })
    void navigate('/layout/page')
    await vi.advanceTimersByTimeAsync(takeOverMs)
    expect(screen()).toBe('/layout/page pending')

    const done = router.navigate({ to: '/layout/page', hash: 'top' })
    await vi.advanceTimersByTimeAsync(499 - takeOverMs)
    expect(screen()).toBe('/layout/page pending')
    // The time can start again when the new load gets to the page.
    await vi.advanceTimersByTimeAsync(takeOverMs + guardMs + 1)
    expect(screen()).toBe('/layout/page success')
    await done
  },
)

test.each(['section', 'posts'] as const)(
  'a route whose shouldReload threw loads again on the next visit (errorComponent on %s)',
  async (handler) => {
    let broken = false
    const loader = vi.fn(() => 'data')
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: handler === 'section' ? () => null : undefined,
    })
    const posts = new BaseRoute({
      getParentRoute: () => section,
      path: 'posts',
      loader,
      errorComponent: handler === 'posts' ? () => null : undefined,
      shouldReload: () => {
        if (broken) {
          throw new Error('shouldReload failed')
        }
        return false
      },
    })
    const router = createTestRouter({
      routeTree: root.addChildren([section.addChildren([posts])]),
      history: createMemoryHistory({ initialEntries: ['/section/posts'] }),
    })
    await router.load()
    const displaying = handler === 'section' ? 1 : 2

    broken = true
    await router.navigate({ to: '/section/posts', hash: 'a' })
    expect(router.state.matches[displaying]!.error).toEqual(
      new Error('shouldReload failed'),
    )
    expect(loader).toHaveBeenCalledOnce()

    broken = false
    await router.navigate({ to: '/section/posts', hash: 'b' })
    expect(router.state.matches[displaying]!.error).toBeUndefined()
    expect(loader).toHaveBeenCalledTimes(2)
  },
)

test('a shouldReload that throws is an error even while the loader already runs', async () => {
  const failure = new Error('shouldReload failed')
  const refresh = createControlledPromise<string>()
  const loader = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce('old')
    .mockReturnValueOnce(refresh)
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts',
    loader,
    shouldReload: ({ preload }) => {
      if (!preload) {
        throw failure
      }
      return true
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, posts]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  await router.preloadRoute({ to: '/posts' })
  const preload = router.preloadRoute({ to: '/posts' })
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))

  const navigation = router.navigate({ to: '/posts' })
  refresh.resolve('new')
  await Promise.all([preload, navigation])

  expect(router.state.matches[1]).toMatchObject({
    status: 'error',
    error: failure,
  })
})

test.each(['root', 'section'] as const)(
  'a load error of the route that displays a URL miss wins over the miss (handler on %s)',
  async (handler) => {
    const failure = new Error('section failed')
    const errorComponent = () => null
    const root = new BaseRootRoute({
      errorComponent: handler === 'root' ? errorComponent : undefined,
    })
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      notFoundComponent: () => null,
      errorComponent: handler === 'section' ? errorComponent : undefined,
      loader: () => {
        throw failure
      },
    })
    const page = new BaseRoute({ getParentRoute: () => section, path: 'page' })
    const router = createTestRouter({
      routeTree: root.addChildren([section.addChildren([page])]),
      history: createMemoryHistory({ initialEntries: ['/section/missing'] }),
    })

    await router.load()

    expect(router.state.matches[handler === 'root' ? 0 : 1]).toMatchObject({
      status: handler === 'root' ? 'success' : 'error',
      error: failure,
    })
    expect(
      router.state.matches.filter((match) => match.error !== undefined),
    ).toHaveLength(1)
  },
)
