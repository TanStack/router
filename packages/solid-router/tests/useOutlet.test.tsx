import * as Solid from 'solid-js'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import {
  Link,
  Outlet,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useElementScrollRestoration,
  useLocation,
  useMatchRoute,
  useMatches,
  useOutlet,
  useParams,
  useRouter,
  useRouterState,
  useSearch,
} from '../src'
import type { OutletPage, RouterHistory } from '../src'

afterEach(cleanup)

/** Every visited page stays in the document. */
function KeepPages() {
  const outlet = useOutlet()
  const pages = Solid.createMemo<Array<OutletPage>>((last) => {
    const page = outlet()
    return !page || last.some(({ key }) => key === page.key)
      ? last
      : [...last, page]
  }, [])
  return (
    <Solid.For each={pages()}>
      {({ key, Page }) => (
        <div hidden={key !== outlet()?.key}>
          <Page />
        </div>
      )}
    </Solid.For>
  )
}

/** Only the present page is mounted. */
function PresentPage() {
  const outlet = useOutlet()
  return (
    <Solid.Show when={outlet()} keyed>
      {({ Page }) => <Page />}
    </Solid.Show>
  )
}

test('a page that stays mounted keeps its state and its own values', async () => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Link to="/items/$id" params={{ id: '1' }} search={{ tab: 'a' }}>
          first
        </Link>
        <Link to="/items/$id" params={{ id: '1' }} search={{ tab: 'c' }}>
          first, other tab
        </Link>
        <Link to="/items/$id" params={{ id: '2' }} search={{ tab: 'b' }}>
          second
        </Link>
        <Link to={'/nowhere' as string}>nowhere</Link>
        <KeepPages />
      </>
    ),
    notFoundComponent: () => <p>Not here</p>,
  })
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$id',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: String(search.tab),
    }),
    loaderDeps: ({ search }) => search,
    loader: ({ params, deps }) => `data of ${params.id}${deps.tab}`,
    component: function Item() {
      const params = itemRoute.useParams()
      const search = itemRoute.useSearch()
      const data = itemRoute.useLoaderData()
      const href = useLocation({ select: (location) => location.href })
      const [count, setCount] = Solid.createSignal(0)
      return (
        <section data-testid={params().id}>
          <p>{`${params().id} ${search().tab} ${data()} ${href()}`}</p>
          <button onClick={() => setCount((value) => value + 1)}>
            {`${params().id} was clicked ${count()} times`}
          </button>
          <Link to="." search={{ tab: 'x' }}>
            {`x of ${params().id}`}
          </Link>
        </section>
      )
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/1?tab=a'] }),
  })
  render(() => <RouterProvider router={router} />)
  const click = (text: string) => fireEvent.click(screen.getByText(text))
  const isHidden = (id: string) => screen.getByTestId(id).parentElement!.hidden

  await screen.findByText('1 a data of 1a /items/1?tab=a')
  click('1 was clicked 0 times')
  // Another search shows the same page.
  click('first, other tab')
  await screen.findByText('1 c data of 1c /items/1?tab=c')
  screen.getByText('1 was clicked 1 times')

  click('second')
  await screen.findByText('2 b data of 2b /items/2?tab=b')
  expect(isHidden('1')).toBe(true)
  screen.getByText('1 c data of 1c /items/1?tab=c')
  screen.getByText('1 was clicked 1 times')
  expect(screen.getByText('x of 1')).toHaveAttribute('href', '/items/1?tab=x')
  expect(screen.getByText('x of 2')).toHaveAttribute('href', '/items/2?tab=x')

  // It follows the router again.
  click('first')
  await screen.findByText('1 a data of 1a /items/1?tab=a')
  screen.getByText('1 was clicked 1 times')
  expect(isHidden('1')).toBe(false)
  expect(isHidden('2')).toBe(true)
  screen.getByText('2 b data of 2b /items/2?tab=b')

  click('nowhere')
  await screen.findByText('Not here')
  expect(isHidden('1')).toBe(true)
  expect(isHidden('2')).toBe(true)

  click('second')
  await vi.waitFor(() => expect(isHidden('2')).toBe(false))
  expect(screen.getByText('Not here').parentElement!.hidden).toBe(true)
})

/** Routes `/`, `/a/$id` below the layout `/a`, and `/b`. */
function openPages({
  Pages = KeepPages,
  Page = () => null,
  Pending,
  NotFound = () => <p>{`below: ${String(useOutlet()())}`}</p>,
  loader,
  gcTime,
  initialEntry = '/a/1',
  history = createMemoryHistory({ initialEntries: [initialEntry] }),
}: {
  Pages?: Solid.Component
  Page?: Solid.Component<{ name: string }>
  Pending?: Solid.Component
  NotFound?: Solid.Component
  loader?: () => unknown
  gcTime?: number
  initialEntry?: string
  history?: RouterHistory
} = {}) {
  const rootRoute = createRootRoute({
    component: Pages,
    notFoundComponent: NotFound,
  })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a',
    component: () => (
      <main>
        <Pages />
      </main>
    ),
  })
  const routeTree = rootRoute.addChildren([
    layoutRoute.addChildren([
      createRoute({
        getParentRoute: () => layoutRoute,
        path: '$id',
        component: function A() {
          const params = useParams({ strict: false })
          return (
            <section data-testid={`a${params().id}`}>
              <Page name={`a${params().id}`} />
            </section>
          )
        },
      }),
    ]),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/b',
      loader,
      gcTime,
      pendingComponent: Pending,
      component: () => (
        <section data-testid="b">
          <Page name="b" />
        </section>
      ),
    }),
  ])
  const router = createRouter({
    routeTree,
    history,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(() => <RouterProvider router={router} />)
  return router
}

test('there is nothing without a child route', async () => {
  const router = openPages({
    Pages: () => {
      const outlet = useOutlet()
      return (
        <Solid.Show when={outlet()} fallback={<p>Nothing here</p>} keyed>
          {({ Page }) => <Page />}
        </Solid.Show>
      )
    },
    initialEntry: '/a',
  })
  await screen.findByText('Nothing here')
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await screen.findByTestId('a1')
  expect(screen.queryByText('Nothing here')).toBeNull()
})

test('another search does not create the page again', async () => {
  let created = 0
  const router = openPages({
    Pages: PresentPage,
    Page: () => {
      created++
      const location = useLocation()
      return <p>{location().href}</p>
    },
  })
  await screen.findByText('/a/1')
  await router.navigate({
    to: '/a/$id',
    params: { id: '1' },
    search: { tab: 'x' },
  })
  await screen.findByText('/a/1?tab=x')
  expect(created).toBe(1)
})

test('a not-found view has no page below it', async () => {
  openPages({ initialEntry: '/nowhere' })
  await screen.findByText('below: undefined')
})

test('a hidden layout keeps the page below it', async () => {
  const router = openPages()
  const first = await screen.findByTestId('a1')
  const isShown = (id: string) => !screen.getByTestId(id).closest('[hidden]')

  await router.navigate({ to: '/b' })
  await screen.findByTestId('b')
  expect(isShown('a1')).toBe(false)
  expect(isShown('b')).toBe(true)

  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await screen.findByTestId('a2')
  expect(isShown('a2')).toBe(true)
  expect(isShown('b')).toBe(false)

  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await vi.waitFor(() => expect(isShown('a1')).toBe(true))
  expect(screen.getByTestId('a1')).toBe(first)
  expect(isShown('a2')).toBe(false)
})

test('the links of a page that is shown again lead to its present place', async () => {
  const router = openPages({
    Pages: () => (
      <>
        <Link to="." search={{ tab: 'x' }}>
          here
        </Link>
        <KeepPages />
      </>
    ),
  })
  await screen.findByTestId('a1')
  const link = document.querySelector('main a')
  expect(link).toHaveAttribute('href', '/a/1?tab=x')

  await router.navigate({ to: '/b' })
  await screen.findByTestId('b')
  expect(link).toHaveAttribute('href', '/a/1?tab=x')

  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await screen.findByTestId('a2')
  expect(link).toHaveAttribute('href', '/a/2?tab=x')
})

test('the links of a page stay as they are while the next page loads', async () => {
  let finishLoading!: () => void
  const router = openPages({
    Page: () => (
      <Link to="." search={{ tab: 'x' }}>
        here
      </Link>
    ),
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
  })
  const link = await screen.findByText('here')
  const navigation = router.navigate({ to: '/b' })
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/b'))
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
  finishLoading()
  await navigation
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
})

test('the pages of two pathless layouts are two pages', async () => {
  const rootRoute = createRootRoute({ component: KeepPages })
  const router = createRouter({
    routeTree: rootRoute.addChildren(
      ['x', 'y'].map((name) => {
        const layoutRoute = createRoute({
          getParentRoute: () => rootRoute,
          id: name,
          component: () => <p>{`layout ${name}`}</p>,
        })
        return layoutRoute.addChildren([
          createRoute({ getParentRoute: () => layoutRoute, path: name }),
        ])
      }),
    ),
    history: createMemoryHistory({ initialEntries: ['/x'] }),
  })
  render(() => <RouterProvider router={router} />)
  const x = await screen.findByText('layout x')
  await router.navigate({ to: '/y' as string })
  expect(await screen.findByText('layout y')).toBeVisible()
  expect(screen.getByText('layout x')).toBe(x)
  expect(x).not.toBeVisible()
})

test.each([
  ['an outlet', () => <Outlet />],
  ['`useOutlet`', PresentPage],
])('a page below %s hears once of a change', async (_name, Pages) => {
  const heard: Array<string> = []
  const router = openPages({
    Pages,
    Page: function Page() {
      useLocation({ select: ({ href }) => heard.push(href) })
      useSearch({
        strict: false,
        select: ({ tab }: { tab?: string }) => heard.push(`tab ${tab}`),
      })
      return null
    },
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  heard.length = 0
  await router.navigate({ to: '/b', search: { tab: 'x' } })
  await vi.waitFor(() => expect(heard).toContain('tab x'))
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  expect(heard).toEqual(['/b?tab=x', 'tab x'])
})

test('a page that the router has left does no work', async () => {
  const heard: Array<string> = []
  const router = openPages({
    Page: function Page({ name }) {
      const hear = () => heard.push(name)
      useLocation({ select: hear })
      useRouterState({ select: hear })
      useMatches({ select: hear })
      useParams({ strict: false, select: hear })
      return null
    },
    initialEntry: '/b',
  })
  const open = async (id: string) => {
    await router.navigate({ to: '/a/$id', params: { id } })
    await screen.findByTestId(`a${id}`)
  }
  await screen.findByTestId('b')
  await open('1')
  await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  heard.length = 0
  await open('2')
  await open('1')
  expect(heard).toContain('a2')
  expect(heard).not.toContain('b')
})

test('a page blocks no navigation after the router has left it', async () => {
  let isDirty = false
  const shouldBlockFn = vi.fn(() => isDirty)
  const router = openPages({
    Page: function Page({ name }) {
      useBlocker({ shouldBlockFn, disabled: name === 'a2' })
      return null
    },
    initialEntry: '/b',
  })
  const isShown = (id: string) => !screen.getByTestId(id).closest('[hidden]')
  await screen.findByTestId('b')
  isDirty = true
  void router.navigate({ to: '/a/$id', params: { id: '1' } })
  await vi.waitFor(() => expect(shouldBlockFn).toHaveBeenCalledOnce())
  expect(screen.queryByTestId('a1')).toBeNull()

  // First the page itself is left, then the layout around it.
  isDirty = false
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await screen.findByTestId('a1')
  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await screen.findByTestId('a2')
  isDirty = true
  shouldBlockFn.mockClear()
  await router.navigate({ to: '/b' })
  await vi.waitFor(() => expect(isShown('b')).toBe(true))
  expect(shouldBlockFn).not.toHaveBeenCalled()

  // Only the page on screen is asked.
  isDirty = false
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await router.navigate({ to: '/b' })
  await vi.waitFor(() => expect(isShown('b')).toBe(true))
  shouldBlockFn.mockClear()
  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await vi.waitFor(() => expect(isShown('a2')).toBe(true))
  expect(shouldBlockFn).toHaveBeenCalledOnce()
})

test('the browser asks because of a hidden page, too', async () => {
  window.history.replaceState(null, '', '/b')
  const history = createBrowserHistory()
  onTestFinished(() => {
    history.destroy()
    window.history.replaceState(null, '', '/')
  })
  const asksBeforeUnload = () =>
    !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  let isDirty = false
  const router = openPages({
    Page: function Page({ name }) {
      useBlocker({
        shouldBlockFn: () => isDirty,
        enableBeforeUnload: () => isDirty,
        disabled: name !== 'b',
      })
      return null
    },
    history,
  })
  await screen.findByTestId('b')
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await screen.findByTestId('a1')
  expect(asksBeforeUnload()).toBe(false)
  isDirty = true
  expect(asksBeforeUnload()).toBe(true)
})

test('a page that sets up scroll restoration does not get the position of the next page', async () => {
  const router = openPages({
    Page: function Page(props) {
      useElementScrollRestoration({ id: props.name })
      return null
    },
  })
  await screen.findByTestId('a1')
  await router.navigate({ to: '/b' })
  await screen.findByTestId('b')
  fireEvent.scroll(document)

  // The positions are stored when the browser leaves the document.
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  onTestFinished(() => setItem.mockRestore())
  dispatchEvent(new PageTransitionEvent('pagehide'))
  const positions = JSON.parse(setItem.mock.lastCall![1])
  expect(positions[router.state.location.state.__TSR_key!]).toEqual({
    window: { scrollX: 0, scrollY: 0 },
  })
})

test('a page keeps its own location and matches', async () => {
  let finishLoading!: () => void
  const rendered: Array<string> = []
  const router = openPages({
    Page: function Page(props) {
      const matchRoute = useMatchRoute()
      const a1 = { to: '/a/$id', params: { id: '1' } } as const
      const isA1 = matchRoute(a1)
      const isResolvedA1 = matchRoute({ ...a1, pending: false })
      const isPendingA1 = matchRoute({ ...a1, pending: true })
      const isPendingB = matchRoute({ to: '/b', pending: true })
      const state = useRouterState()
      const location = useLocation()
      const matches = useMatches()
      const pageRouter = useRouter()
      const [clicks, setClicks] = Solid.createSignal(0)
      const text = Solid.createMemo(() => {
        rendered.push(props.name)
        return JSON.stringify({
          location: location().pathname,
          state: state().location.pathname,
          matches: matches().at(-1)!.routeId,
          isLoading: state().isLoading,
          isA1: !!isA1(),
          isResolvedA1: !!isResolvedA1(),
          isPendingA1: !!isPendingA1(),
          isPendingB: !!isPendingB(),
          router: pageRouter.state.location.pathname,
          clicks: clicks(),
        })
      })
      return (
        <button onClick={() => setClicks((value) => value + 1)}>
          {text()}
        </button>
      )
    },
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
  })
  const read = (id: string) => JSON.parse(screen.getByTestId(id).textContent)
  const a1 = {
    location: '/a/1',
    state: '/a/1',
    matches: '/a/$id',
    isLoading: false,
    isA1: true,
    isResolvedA1: true,
    isPendingA1: false,
    isPendingB: false,
    router: '/a/1',
    clicks: 0,
  }
  const a2 = {
    ...a1,
    location: '/a/2',
    state: '/a/2',
    isA1: false,
    isResolvedA1: false,
    router: '/a/2',
  }
  await vi.waitFor(() => expect(read('a1')).toEqual(a1))
  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await vi.waitFor(() => expect(read('a2')).toEqual(a2))
  expect(read('a1')).toEqual(a1)

  rendered.length = 0
  const navigation = router.navigate({ to: '/b' })
  await vi.waitFor(() =>
    expect(read('a2')).toMatchObject({
      location: '/b',
      isLoading: true,
      isPendingB: true,
    }),
  )
  expect(rendered).not.toContain('a1')
  fireEvent.click(screen.getByTestId('a1').firstElementChild!)
  expect(read('a1')).toEqual({ ...a1, clicks: 1 })

  finishLoading()
  await navigation
  await vi.waitFor(() =>
    expect(read('b')).toMatchObject({ location: '/b', matches: '/b' }),
  )
  expect(read('a2')).toEqual(a2)
  expect(read('a1')).toEqual({ ...a1, clicks: 1 })
  expect(rendered.filter((name) => name === 'a1')).toHaveLength(1)
})

test('a not-found view keeps its own values', async () => {
  const router = openPages({
    NotFound: () => {
      const search = useSearch({ strict: false })
      return (
        <Link to="." search>
          {JSON.stringify(search())}
        </Link>
      )
    },
    initialEntry: '/nowhere?tab=x',
  })
  const link = await screen.findByText('{"tab":"x"}')
  expect(link).toHaveAttribute('href', '/?tab=x')
  await router.navigate({ to: '/b' })
  await screen.findByTestId('b')
  expect(screen.getByText('{"tab":"x"}')).toBe(link)
  expect(link).toHaveAttribute('href', '/?tab=x')
})

test('a page that is left while it loads again keeps its pending UI', async () => {
  let finishLoading!: () => void
  const created: Array<string> = []
  const router = openPages({
    Page: ({ name }) => {
      created.push(name)
      return null
    },
    Pending: () => <p>Loading</p>,
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
    gcTime: 0,
    initialEntry: '/b',
  })
  await screen.findByText('Loading')
  finishLoading()
  await screen.findByTestId('b')
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  void router.navigate({ to: '/b' })
  await screen.findByText('Loading')
  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await screen.findByTestId('a2')
  screen.getByText('Loading')
  expect(created).toEqual(['b', 'a1', 'a2'])
})

test('a page can be left while its pending UI is on screen', async () => {
  const router = openPages({
    Pending: () => <Link to=".">Loading</Link>,
    loader: () => new Promise(() => {}),
    initialEntry: '/b',
  })
  await screen.findByText('Loading')
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await screen.findByTestId('a1')
  expect(screen.getByText('Loading')).toHaveAttribute('href', '/b')
})
