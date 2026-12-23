import { createMemoryHistory } from '@tanstack/history'
import { expect, onTestFinished, test, vi } from 'vitest'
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
  expect(handled.router.state.matches[2]!.status).toBe('success')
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

test.each(['invalidate', 'return', 'descend'] as const)(
  'a route whose first load failed in a layout shows nothing new before its retry has data (%s)',
  async (retry) => {
    const data = createControlledPromise<string>()
    const loader = vi
      .fn<() => unknown>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValue(data)
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: () => null,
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
    expect(router.state.matches[1]!.error).toBeDefined()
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
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))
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

test.each([
  ['a loader error', 'loader', new Error('offline')],
  ['a loader miss', 'loader', notFound()],
  ['a guard error', 'beforeLoad', new Error('offline')],
  ['a guard miss', 'beforeLoad', notFound()],
])(
  'a layout stays on screen while the code of its view for %s loads',
  async (_, hook, failure) => {
    const code = createControlledPromise<void>()
    const view = Object.assign(() => null, { preload: () => code })
    const root = new BaseRootRoute({})
    const section = new BaseRoute({
      getParentRoute: () => root,
      path: 'section',
      errorComponent: view,
      notFoundComponent: view,
    })
    const home = new BaseRoute({ getParentRoute: () => section, path: 'home' })
    const page = new BaseRoute({
      getParentRoute: () => section,
      path: 'page',
      [hook]: () => Promise.reject(failure),
    })
    // Adapters declare the router default; core only reads it.
    const options = {
      routeTree: root.addChildren([section.addChildren([home, page])]),
      history: createMemoryHistory({ initialEntries: ['/section/home'] }),
      defaultPendingComponent: () => null,
      defaultPendingMs: 10,
    }
    const router = createTestRouter(options)
    await router.load()

    const done = router.navigate({ to: '/section/page' })
    await new Promise<void>((resolve) => setTimeout(resolve, 40))
    expect(router.state.matches[1]!.status).toBe('success')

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

/** Navigates to or below a page in a new layout whose code takes `layoutMs`. */
async function openPage(
  to: string,
  layoutMs: number,
  viewMs: number,
  pageOptions: object,
  childOptions?: object,
) {
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  const code = (ms: number) =>
    Object.assign(() => null, { preload: () => (ms ? wait(ms) : undefined) })
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const layout = new BaseRoute({
    getParentRoute: () => root,
    path: 'layout',
    component: code(layoutMs),
  } as any)
  const page = new BaseRoute({
    getParentRoute: () => layout,
    path: 'page',
    pendingMs: 100,
    pendingMinMs: 500,
    pendingComponent: () => null,
    errorComponent: code(viewMs),
    notFoundComponent: code(viewMs),
    ...pageOptions,
  } as any)
  const child = new BaseRoute({
    getParentRoute: () => page,
    path: 'child',
    ...childOptions,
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
  return {
    done: router.navigate({ to } as any),
    shownPage: () => router.state.matches[2],
  }
}

const failingLoader = (failure: unknown) => ({
  loader: async () => {
    await wait(10)
    throw failure
  },
})

test.each<
  [name: string, to: string, expected: object, page: object, child?: object]
>([
  [
    'a loader error',
    '/layout/page',
    { status: 'error', error: new Error('offline') },
    failingLoader(new Error('offline')),
  ],
  [
    'a loader miss',
    '/layout/page',
    { status: 'notFound' },
    failingLoader(notFound()),
  ],
  [
    'a loader error of its child',
    '/layout/page/child',
    { status: 'success', error: new Error('offline') },
    {},
    failingLoader(new Error('offline')),
  ],
  [
    'a loader miss of its child',
    '/layout/page/child',
    { status: 'success', _notFound: true },
    {},
    failingLoader(notFound()),
  ],
  [
    'a validation error',
    '/layout/page',
    { status: 'error', error: expect.objectContaining({ message: 'invalid' }) },
    {
      validateSearch: () => {
        throw new Error('invalid')
      },
    },
  ],
  [
    'an unknown URL',
    '/layout/page/missing',
    { status: 'success', _notFound: true },
    {},
  ],
])(
  'a page shows %s at once when the code of its layout arrives last',
  async (_, to, expected, pageOptions, childOptions) => {
    const { done, shownPage } = await openPage(
      to,
      150,
      0,
      pageOptions,
      childOptions,
    )

    await vi.advanceTimersByTimeAsync(149)
    expect(shownPage()).toBeUndefined()

    await vi.advanceTimersByTimeAsync(1)
    expect(shownPage()).toMatchObject(expected)
    await done
  },
)

test.each([0, 50])(
  'a failed page shows its pending UI after pendingMs while the code of its view loads (layout code after %i ms)',
  async (layoutMs) => {
    const { done, shownPage } = await openPage(
      '/layout/page',
      layoutMs,
      300,
      failingLoader(new Error('offline')),
    )

    await vi.advanceTimersByTimeAsync(99)
    expect(shownPage()).toBeUndefined()

    await vi.advanceTimersByTimeAsync(1)
    expect(shownPage()!.status).toBe('pending')

    await vi.advanceTimersByTimeAsync(500)
    expect(shownPage()).toMatchObject({
      status: 'error',
      error: new Error('offline'),
    })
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
