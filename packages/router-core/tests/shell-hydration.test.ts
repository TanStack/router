import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  _getRenderedMatches,
  createControlledPromise,
} from '../src'
import { hydrate } from '../src/ssr/client'
import { createTestRouter, dehydrateToBootstrap } from './routerTestUtils'
import type { Atom } from '@tanstack/store'
import type { AnyRouteMatch } from '../src'

// TanStack Start does this for an app in SPA mode.
vi.mock('@tanstack/router-core/isSpaMode', () => ({ isSpaMode: true }))

afterEach(() => {
  vi.unstubAllGlobals()
})

const list = () => null
const form = () => null
const split = (preload = async () => {}) =>
  Object.assign(() => null, { preload })
const loaderMs = 5
const wait = () => new Promise<void>((resolve) => setTimeout(resolve, loaderMs))

/** Opens `url` in the document of a shell, or in the one of `page`. */
async function openShell(
  url: string,
  {
    page,
    shellUrl = '/',
    root: rootOptions,
    pages,
    docsFile,
    origin,
    ...options
  }: {
    page?: string
    shellUrl?: string
    root?: object
    pages?: Record<string, object>
    docsFile?: () => Promise<any>
    /** Of the browser. The build renders the shell on localhost. */
    origin?: string
    [routerOption: string]: unknown
  } = {},
) {
  const guard = vi.fn()
  const createRouter = (initialEntry: string, isServer: boolean) => {
    const root = new BaseRootRoute({
      beforeLoad: () => {
        guard(isServer ? 'server' : 'browser')
        return { user: 'Ada' }
      },
      head: ({ matches }) => ({ meta: [{ title: matches.at(-1)!.routeId }] }),
      notFoundComponent: () => null,
      ...rootOptions,
    })
    const docs = new BaseRoute({
      getParentRoute: () => root,
      path: '/docs',
      pendingComponent: list,
      ...pages?.['/docs'],
    })
    if (docsFile) {
      docs.lazy(docsFile)
    }
    return createTestRouter({
      routeTree: root.addChildren([
        docs.addChildren([
          new BaseRoute({
            getParentRoute: () => docs,
            path: '$name',
            ...pages?.['/docs/$name'],
          }),
        ]),
        ...Object.entries({
          '/': { pendingComponent: list },
          '/posts': { pendingComponent: list },
          '/settings': { pendingComponent: form, loader: wait },
          '/charts': { pendingComponent: split(), loader: wait },
          '/about': {},
          '/late': { pendingComponent: form, loader: wait },
          ...pages,
        })
          .filter(([path]) => !path.startsWith('/docs'))
          .map(
            ([path, page]) =>
              new BaseRoute({ getParentRoute: () => root, path, ...page }),
          ),
      ]),
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
      isServer,
      isShell: isServer && !page,
      isPrerendering: isServer,
      origin: isServer ? undefined : origin,
      ...options,
    })
  }
  vi.stubGlobal(
    '$_TSR',
    await dehydrateToBootstrap(createRouter(page ?? shellUrl, true), {
      routes: {},
    }),
  )
  const router = createRouter(url, false)
  const events: Array<string> = []
  router.subscribe('onResolved', (event) => {
    events.push(event.toLocation.pathname)
  })
  await hydrate(router)
  return {
    router,
    events,
    routeIds: () => router.state.matches.map((match) => match.routeId),
    guards: () => guard.mock.calls.flat(),
  }
}

test.each([
  { url: '/', routeId: '/' },
  // Their pending UI looks like the one in the document.
  { url: '/posts', routeId: '/posts' },
  { url: '/about', routeId: '/about' },
])('a shell hydrates with the matches of $url', async ({ url, routeId }) => {
  const { router, events, routeIds, guards } = await openShell(url, {
    defaultPendingComponent: list,
  })
  expect(routeIds()).toEqual(['__root__', routeId])
  expect(router.state.resolvedLocation).toBeUndefined()

  await router.load()

  expect(routeIds()).toEqual(['__root__', routeId])
  expect(router.state.status).toBe('idle')
  expect(router.state.resolvedLocation?.pathname).toBe(url)
  expect(events).toEqual([url])
  expect(guards()).toEqual(['server'])
})

test.each(['/', '/posts', '/settings'])(
  'infinite `pendingMs` does not hold %s back',
  async (url) => {
    const { router } = await openShell(url, {
      defaultPendingMs: Infinity,
      defaultPendingMinMs: 1000,
    })
    // An adapter reports what it has rendered. `pendingMinMs` starts then.
    router.startTransition = async (publish) => {
      publish()
      return true
    }
    const setTimeout = vi.spyOn(globalThis, 'setTimeout')
    onTestFinished(() => setTimeout.mockRestore())
    await router.load()

    // The loader of the page can wait.
    expect(
      setTimeout.mock.calls.filter(([, delay]) => delay! > loaderMs),
    ).toEqual([])
  },
)

describe.each([
  // The pending UI of the URL's own page does not wait for `pendingMs`.
  { url: '/settings', views: ['/settings pending', '/settings success'] },
  { url: '/charts', views: ['/charts pending', '/charts success'] },
  // Without pending UI to show, the page stays like in a navigation.
  { url: '/about', views: ['/about success'] },
  // The root shows the not-found view, also when a layout matches. It loads
  // like in any navigation.
  { url: '/unknown', views: ['__root__ success'], again: ['browser'] },
  {
    url: '/docs/intro/unknown',
    views: ['__root__ success'],
    again: ['browser'],
  },
])('$url', ({ url, views, again = [] }) => {
  test.each([1000, Infinity])(
    'hydrates with the page that the shell shows, `pendingMs` is %s',
    async (defaultPendingMs) => {
      const { router, events, guards } = await openShell(url, {
        defaultPendingMs,
        defaultPendingMinMs: 0,
      })
      // The adapters render it like the server did.
      expect(router.state.matches).toMatchObject([
        { routeId: '__root__', status: 'success', _outlet: undefined },
        {
          routeId: '/',
          status: 'pending',
          ssr: false,
          context: { user: 'Ada' },
        },
      ])
      expect(router.state.location.pathname).toBe(url)
      expect(router.state.resolvedLocation).toBeUndefined()
      expect(router.state.matches[0]!.meta).toEqual([{ title: '/' }])

      const published: Array<string> = []
      ;(router.stores.published as Atom<Array<AnyRouteMatch>>).subscribe(
        (matches) => {
          const { routeId, status } = _getRenderedMatches(matches).at(-1)!
          published.push(`${routeId} ${status}`)
        },
      )
      const load = router.load()
      expect(router.state.status).toBe('pending')
      await load

      expect(published).toEqual(views)
      expect(router.state.matches[0]!.meta).toEqual([
        { title: router.state.matches.at(-1)!.routeId },
      ])
      expect(router.state.status).toBe('idle')
      expect(router.state.resolvedLocation?.pathname).toBe(url)
      expect(events).toEqual([url])
      expect(guards()).toEqual(['server', ...again])

      // Later navigations wait for `pendingMs`.
      published.length = 0
      await router.navigate({ to: '/late' })
      expect(published).toEqual(['/late success'])
    },
  )
})

test('no pending UI shows until it is known who displays an unknown URL', async () => {
  const { router } = await openShell('/docs/intro/unknown', {
    // It could have a not-found view.
    docsFile: async () => {
      await wait()
      return { options: {} }
    },
  })
  const publish = vi.spyOn(router.stores, 'setMatches')
  await router.load()

  expect(publish).toHaveBeenCalledOnce()
  expect(router.state.matches[0]!._outlet).toBe('notFound')
})

test('a split not-found view replaces the page of a shell when its code arrives', async () => {
  const code = createControlledPromise<void>()
  const { router } = await openShell('/unknown', {
    root: { notFoundComponent: split(() => code) },
  })
  const publish = vi.spyOn(router.stores, 'setMatches')
  const load = router.load()
  await wait()
  expect(publish).not.toHaveBeenCalled()

  code.resolve()
  await load
  expect(router.state.matches[0]!._outlet).toBe('notFound')
})

test('split pending UI replaces the page of a shell when its code arrives', async () => {
  const code = createControlledPromise<void>()
  const data = createControlledPromise<void>()
  const { router, routeIds } = await openShell('/charts', {
    defaultPendingMinMs: 0,
    pages: {
      '/charts': { pendingComponent: split(() => code), loader: () => data },
    },
  })
  const load = router.load()
  await wait()
  expect(routeIds()).toEqual(['__root__', '/'])

  code.resolve()
  await vi.waitFor(() => expect(routeIds()).toEqual(['__root__', '/charts']))
  expect(router.state.matches[1]!.status).toBe('pending')

  data.resolve()
  await load
  expect(router.state.matches[1]!.status).toBe('success')
})

test('the pending UI of the shell has its code and its route context', async () => {
  let loaded = 0
  const { router } = await openShell('/settings', {
    pages: {
      '/': {
        context: () => ({ theme: 'dark' }),
        pendingComponent: split(async () => {
          await wait()
          loaded++
        }),
      },
    },
  })
  // On the server and in the browser.
  expect(loaded).toBe(2)
  expect(router.state.matches[1]!.context).toEqual({
    user: 'Ada',
    theme: 'dark',
  })
})

test.each(['/', '/settings'])(
  'the root shows the data of the shell until that for %s is there',
  async (url) => {
    const { router, guards } = await openShell(`${url}?lang=de`, {
      defaultPendingComponent: list,
      root: {
        loaderDeps: ({ search }: any) => ({ lang: search.lang ?? 'en' }),
        loader: async ({ deps }: any) => {
          await wait()
          return deps.lang
        },
      },
    })
    expect(router.state.matches).toMatchObject([
      {
        status: 'success',
        loaderData: 'en',
        loaderDeps: { lang: 'en' },
        search: { lang: 'de' },
      },
      { routeId: '/', status: 'pending' },
    ])
    const publish = vi.spyOn(router.stores, 'setMatches')
    await router.load()

    // Its pending UI waits for `pendingMs`.
    expect(publish).toHaveBeenCalledOnce()

    expect(router.state.matches).toMatchObject([
      { status: 'success', loaderData: 'de', search: { lang: 'de' } },
      { routeId: url, status: 'success' },
    ])
    expect(guards()).toEqual(['server', 'browser'])
  },
)

test('the page of the URL gets the route context of the shell', async () => {
  const { router } = await openShell('/settings', { defaultPendingMinMs: 0 })
  await router.load()

  expect(router.state.matches[1]).toMatchObject({
    routeId: '/settings',
    status: 'success',
    context: { user: 'Ada' },
  })
})

test('the first load repeats a `context` that failed for the shell', async () => {
  let calls = 0
  const { router } = await openShell('/settings', {
    defaultPendingMinMs: 0,
    root: {
      context: () => {
        // The server, the hydration and the first load.
        if (++calls === 2) {
          throw new Error('blocked storage')
        }
        return { theme: 'dark' }
      },
    },
  })
  await router.load()

  expect(router.state.matches[1]).toMatchObject({
    routeId: '/settings',
    status: 'success',
    context: { theme: 'dark', user: 'Ada' },
  })
})

describe.each(['/', '/settings'])('before the first load of %s', (url) => {
  test('an invalidation loads the root again', async () => {
    const loader = vi.fn(() => 'data')
    const { router, guards } = await openShell(url, {
      defaultPendingMinMs: 0,
      root: { loader },
    })
    await router.invalidate()

    expect(router.state.matches[0]).toMatchObject({
      status: 'success',
      invalid: false,
    })
    expect(loader).toHaveBeenCalledTimes(2)
    expect(guards()).toEqual(['server', 'browser'])
  })

  test('a navigation goes to the new URL', async () => {
    const { router, events, routeIds, guards } = await openShell(url, {
      defaultPendingMinMs: 0,
    })
    await router.navigate({ to: '/about' })

    expect(routeIds()).toEqual(['__root__', '/about'])
    expect(events).toEqual(['/about'])
    expect(guards()).toEqual(['server', 'browser'])
  })
})

// Many hosts send `404.html` for every unknown URL.
test('a prerendered page that is sent for an unknown URL is no shell', async () => {
  const { router, routeIds } = await openShell('/unknown', {
    page: '/404',
    pages: { '/404': { pendingComponent: form } },
  })
  expect(routeIds()).toEqual(['__root__'])
  expect(router.state.resolvedLocation?.pathname).toBe('/unknown')
})

test('a prerendered page keeps the layout that the server has finished', async () => {
  const beforeLoad = vi.fn()
  const loader = vi.fn(() => 'data')
  const { router, guards } = await openShell('/docs/intro', {
    page: '/docs/intro',
    pages: {
      '/docs': { beforeLoad, loader },
      '/docs/$name': { ssr: false, loader: wait },
    },
  })
  expect(router.state.matches).toMatchObject([
    { routeId: '__root__', status: 'success' },
    { routeId: '/docs', status: 'success', loaderData: 'data' },
    { routeId: '/docs/$name', status: 'pending' },
  ])
  await router.load()

  expect(router.state.matches.map(({ status }) => status)).toEqual([
    'success',
    'success',
    'success',
  ])
  // Only on the server.
  expect(beforeLoad).toHaveBeenCalledOnce()
  expect(loader).toHaveBeenCalledOnce()
  expect(guards()).toEqual(['server'])
})

test('a prerendered page keeps the failure that a data-only layout shows', async () => {
  const loader = vi.fn(() => {
    throw new Error('child failed')
  })
  const { router } = await openShell('/docs/intro', {
    page: '/docs/intro',
    pages: {
      '/docs': { ssr: 'data-only', errorComponent: () => null },
      '/docs/$name': { loader },
    },
  })
  await router.load()

  expect(router.state.matches[1]).toMatchObject({
    routeId: '/docs',
    status: 'success',
    _outlet: 'error',
  })
  // Only on the server.
  expect(loader).toHaveBeenCalledOnce()
})

// docs/router/guide/url-rewrites.md, "Subdomain to Path Routing"
test('a shell hydrates on a host where its own URL leads nowhere', async () => {
  const { router, routeIds, guards } = await openShell('/users', {
    origin: 'https://admin.example.com',
    rewrite: {
      input: ({ url }: { url: URL }) => {
        if (url.hostname.startsWith('admin.')) {
          url.pathname = '/admin' + url.pathname
        }
        return url
      },
    },
    pages: { '/admin/users': { pendingComponent: list, loader: wait } },
  })
  expect(routeIds()).toEqual(['__root__', '/admin/users'])
  expect(router.state.matches[1]!.status).toBe('pending')

  await router.load()

  expect(routeIds()).toEqual(['__root__', '/admin/users'])
  expect(router.state.matches[1]!.status).toBe('success')
  expect(guards()).toEqual(['server'])
})

// The development server renders a shell for each URL.
test('the shell of an unknown URL keeps its not-found view', async () => {
  const { router, routeIds } = await openShell('/unknown', {
    shellUrl: '/unknown',
  })
  expect(routeIds()).toEqual(['__root__'])
  expect(router.state.matches[0]!._outlet).toBe('notFound')
  expect(router.state.resolvedLocation?.pathname).toBe('/unknown')
})
