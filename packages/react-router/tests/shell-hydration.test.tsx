import { createContext, runInContext } from 'node:vm'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/router-core'
import { hydrate } from '../src/ssr/client'
import { attachRouterServerSsrUtils } from '../src/ssr/server'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  useLoaderData,
  useMatch,
  useRouteContext,
} from '../src'
import type { RouteComponent } from '../src'

// TanStack Start does this for an app in SPA mode.
vi.mock('@tanstack/router-core/isSpaMode', () => ({ isSpaMode: true }))

/** The pending UI of the pages, what the header shows and the not-found view. */
type Views = Partial<
  Record<'header' | 'root' | 'home' | 'posts' | 'missing', RouteComponent>
>

/** Longer than the import of the split pending UI below. */
const loader = () => new Promise<void>((resolve) => setTimeout(resolve, 20))

function createRoutes(views: Views, homeLoader: typeof loader | undefined) {
  const Header = views.header ?? Language
  const rootRoute = createRootRoute({
    beforeLoad: () => ({ user: 'Ada' }),
    loaderDeps: ({ search }: { search: { lang?: string } }) => ({
      lang: search.lang,
    }),
    loader: ({ deps }) => (deps.lang === 'de' ? 'Deutsch' : 'English'),
    shellComponent: ({ children }) => <main>{children}</main>,
    component: () => (
      <>
        <header>
          <Header />
        </header>
        <Outlet />
        <footer>Footer</footer>
      </>
    ),
    notFoundComponent: views.missing ?? missing,
    pendingComponent: views.root,
  })
  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    component: () => (
      <section>
        <h1>Posts</h1>
        <Outlet />
      </section>
    ),
    pendingComponent: views.posts,
  })
  return rootRoute.addChildren([
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      context: () => ({ greeting: 'Hello' }),
      loader: homeLoader,
      component: () => <p>Home</p>,
      pendingComponent: views.home,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/search',
      // The mount adds it to the URL.
      validateSearch: () => ({ page: 1 }),
      loader,
      component: () => <p>Results</p>,
      pendingComponent: () => <p>Searching</p>,
    }),
    postsRoute.addChildren([
      createRoute({
        getParentRoute: () => postsRoute,
        path: '$postId',
        loader,
        component: () => <p>Post</p>,
      }),
    ]),
  ])
}

/** Opens `url` in a shell or in a complete document that shows `page`. */
async function openDocument(
  url: string,
  createViews: (isServer: boolean) => Views,
  {
    page = '/',
    isShell = true,
    homeLoader = loader,
  }: {
    page?: string
    isShell?: boolean
    homeLoader?: typeof loader | null
  } = {},
) {
  const createApp = (initialEntry: string, isServer: boolean) =>
    createRouter({
      routeTree: createRoutes(createViews(isServer), homeLoader ?? undefined),
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
      isServer,
      isShell: isServer && isShell,
      isPrerendering: isServer,
      defaultPendingMinMs: 0,
    })
  const server = createApp(page, true)
  const client = createApp(url, false)
  const container = document.createElement('div')
  document.body.append(container)
  const onError = vi.fn()
  const messages = vi.spyOn(console, 'error').mockImplementation(onError)
  // `act` would hydrate all boundaries before the first load publishes.
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  let root: ReturnType<typeof hydrateRoot> | undefined
  onTestFinished(() => {
    root?.unmount()
    server.serverSsr?.cleanup()
    vi.unstubAllGlobals()
    messages.mockRestore()
    container.remove()
  })

  attachRouterServerSsrUtils({ router: server, manifest: undefined })
  await server.load()
  await server.serverSsr!.dehydrate()
  container.innerHTML = renderToString(<RouterProvider router={server} />)

  const bootstrap = createContext({
    document: { currentScript: document.createElement('script') },
  })
  bootstrap.self = bootstrap
  for (const { children } of server.serverSsr!.takeInitialHydrationScriptTags()!
    .before) {
    runInContext(children!, bootstrap)
  }
  vi.stubGlobal('$_TSR', bootstrap.$_TSR)
  await hydrate(client)
  return {
    container,
    onError,
    render() {
      root = hydrateRoot(container, <RouterProvider router={client} />, {
        onRecoverableError: onError,
      })
    },
  }
}

/** Collects what is visible, from now on. */
function recordViews(container: Element) {
  const views: Array<string | null> = []
  const record = () => {
    const visible = container.cloneNode(true) as Element
    // React hides what a suspended boundary has shown.
    visible
      .querySelectorAll('[style*="display: none"]')
      .forEach((element) => element.remove())
    views.push(visible.textContent)
  }
  const observer = new MutationObserver(record)
  observer.observe(container, {
    attributes: true,
    childList: true,
    subtree: true,
  })
  onTestFinished(() => observer.disconnect())
  record()
  return views
}

const missing = () => <p>Nothing here</p>
const root = () => <p>Loading</p>
const home = () => <p>Loading home</p>
const posts = () => <p>Loading posts</p>
const split = (component: () => React.ReactNode, delay = 5) =>
  lazyRouteComponent(
    () =>
      new Promise<{ default: () => React.ReactNode }>((resolve) =>
        setTimeout(resolve, delay, { default: component }),
      ),
  )
function Language() {
  return useLoaderData({ from: '__root__' })
}
function Progress() {
  return useMatch({ from: '/', shouldThrow: false })?.isFetching || 'idle'
}
function Greeting() {
  const { greeting, user } = useRouteContext({ from: '/' })
  return <p>{`${greeting} ${user}`.toUpperCase()}</p>
}

// Issue #8473
describe.each<{
  name: string
  pendingUi: () => Views
  page?: string
  shell: string
}>([
  { name: 'without pending UI', pendingUi: () => ({}), shell: '' },
  {
    name: 'with pending UI for the root only',
    pendingUi: () => ({ root }),
    shell: '',
  },
  {
    name: 'with pending UI for each page',
    pendingUi: () => ({ root, home, posts }),
    shell: 'Loading home',
  },
  {
    name: 'of a page below a layout',
    pendingUi: () => ({ home, posts }),
    page: '/posts/5',
    shell: 'Loading posts',
  },
  {
    name: 'with pending UI for one page',
    pendingUi: () => ({ home: Greeting }),
    shell: 'HELLO ADA',
  },
  {
    name: 'with split pending UI',
    pendingUi: () => ({
      home: split(home),
      posts: split(posts),
    }),
    shell: 'Loading home',
  },
])('a shell $name', ({ pendingUi, page, shell }) => {
  test.each([
    ['/', 'EnglishHome'],
    ['/posts/2', 'EnglishPostsPost'],
    ['/unknown', 'EnglishNothing here'],
    // The root shows the not-found view, not the layout.
    ['/posts/2/unknown', 'EnglishNothing here'],
    // The root has other data for these.
    ['/?lang=de', 'DeutschHome'],
    ['/posts/2?lang=de', 'DeutschPostsPost'],
  ])('hydrates at %s', async (url, content) => {
    const { container, onError, render } = await openDocument(url, pendingUi, {
      page,
    })
    const findElements = () =>
      ['header', 'footer'].map((name) => container.querySelector(name))
    const elements = findElements()
    const views = recordViews(container)
    expect(views).toEqual([`English${shell}Footer`])

    render()

    await vi.waitFor(() => expect(views.at(-1)).toBe(`${content}Footer`))
    // Pending UI stays until there is something else to show.
    expect(views.slice(1)).not.toContain('EnglishFooter')
    expect(onError).not.toHaveBeenCalled()
    expect(findElements()).toEqual(elements)
  })
})

test.each([
  ['/', 'EnglishHomeFooter'],
  ['/?lang=de', 'DeutschHomeFooter'],
])(
  'a shell hydrates when the page of %s is there at once',
  async (url, content) => {
    // React hydrates the content of the root after the first load.
    const { container, onError, render } = await openDocument(
      url,
      () => ({ root }),
      { homeLoader: null },
    )
    const views = recordViews(container)

    render()

    await vi.waitFor(() => expect(views.at(-1)).toBe(content))
    expect(onError).not.toHaveBeenCalled()
  },
)

test('the pending UI of a page shows at once when the mount changes its URL', async () => {
  const { container, onError, render } = await openDocument('/search', () => ({
    // It reads a match that is gone when React hydrates it.
    home: Greeting,
  }))
  const views = recordViews(container)

  render()

  await vi.waitFor(() => expect(views.at(-1)).toBe('EnglishResultsFooter'))
  expect(views).toContain('EnglishSearchingFooter')
  expect(onError).not.toHaveBeenCalled()
})

test('a split not-found view replaces nothing before its code is there', async () => {
  const { container, onError, render } = await openDocument('/unknown', () => ({
    root,
    home,
    missing: split(missing),
  }))
  const views = recordViews(container)

  render()

  await vi.waitFor(() => expect(views.at(-1)).toBe('EnglishNothing hereFooter'))
  expect([...new Set(views)]).toEqual([
    'EnglishLoading homeFooter',
    'EnglishNothing hereFooter',
  ])
  expect(onError).not.toHaveBeenCalled()
})

test('`useMatch` shows the progress of the first load', async () => {
  const data = createControlledPromise<void>()
  const { container, onError, render } = await openDocument(
    '/',
    () => ({ header: Progress, home }),
    { homeLoader: () => data },
  )
  const views = recordViews(container)

  render()

  await vi.waitFor(() => expect(views.at(-1)).toBe('loaderLoading homeFooter'))
  data.resolve()
  await vi.waitFor(() => expect(views.at(-1)).toBe('idleHomeFooter'))
  expect(onError).not.toHaveBeenCalled()
})

test.each([
  { name: 'a shell', isShell: true },
  { name: 'a prerendered page', isShell: false },
])(
  '$name hydrates after the first load when a view beside the outlet is late',
  async ({ isShell }) => {
    const onHydrated = vi.fn()
    const LateLanguage = () => {
      React.useEffect(onHydrated, [])
      return <Language />
    }
    const { container, onError, render } = await openDocument(
      '/',
      (isServer) => ({
        header: isServer ? Language : split(LateLanguage, 50),
        home,
      }),
      { isShell },
    )
    const views = recordViews(container)
    expect(views).toEqual([
      isShell ? 'EnglishLoading homeFooter' : 'EnglishHomeFooter',
    ])

    render()

    await vi.waitFor(() => {
      expect(onHydrated).toHaveBeenCalled()
      expect(views.at(-1)).toBe('EnglishHomeFooter')
    })
    expect(onError).not.toHaveBeenCalled()
  },
)
