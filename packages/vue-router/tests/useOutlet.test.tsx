import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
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
import type { RouterHistory } from '../src'

afterEach(cleanup)

setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc') as () => void

/** Every visited page stays alive, but only the present one in the document. */
const KeepPages = Vue.defineComponent({
  setup() {
    const outlet = useOutlet()
    return () => (
      <Vue.KeepAlive>{outlet.value && Vue.h(outlet.value)}</Vue.KeepAlive>
    )
  },
})

/** Every visited page stays in the document. */
const StackPages = Vue.defineComponent({
  setup() {
    const outlet = useOutlet()
    const pages = Vue.shallowRef<Array<Vue.VNode>>([])
    Vue.watchEffect(() => {
      const page = outlet.value
      if (page && !pages.value.some(({ key }) => key === page.key)) {
        pages.value = [...pages.value, page]
      }
    })
    return () =>
      pages.value.map((page) => (
        <div key={page.key!} hidden={page.key !== outlet.value?.key}>
          {Vue.h(page)}
        </div>
      ))
  },
})

/** Only the present page is mounted. */
const PresentPage = Vue.defineComponent({
  setup() {
    const outlet = useOutlet()
    return () => outlet.value && Vue.h(outlet.value)
  },
})

test('a page that stays alive keeps its state and its own values', async () => {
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
  const events: Array<string> = []
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$id',
    validateSearch: (search: Record<string, unknown>) => ({
      tab: String(search.tab),
    }),
    loaderDeps: ({ search }) => search,
    loader: ({ params, deps }) => `data of ${params.id}${deps.tab}`,
    component: Vue.defineComponent({
      setup() {
        const params = itemRoute.useParams()
        const search = itemRoute.useSearch()
        const data = itemRoute.useLoaderData()
        const href = useLocation({ select: (location) => location.href })
        const count = Vue.ref(0)
        const { id } = params.value
        Vue.onActivated(() => events.push(`${id} ${search.value.tab} shown`))
        Vue.onDeactivated(() => events.push(`${id} hidden`))
        return () => (
          <section data-testid={params.value.id}>
            <p>{`${params.value.id} ${search.value.tab} ${data.value} ${href.value}`}</p>
            <button onClick={() => count.value++}>
              {`${params.value.id} was clicked ${count.value} times`}
            </button>
            <Link to="." search={{ tab: 'x' }}>
              {`x of ${params.value.id}`}
            </Link>
          </section>
        )
      },
    }),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/1?tab=a'] }),
  })
  render(<RouterProvider router={router} />)
  const click = (text: string) => fireEvent.click(screen.getByText(text))

  await screen.findByText('1 a data of 1a /items/1?tab=a')
  await click('1 was clicked 0 times')
  // Another search shows the same page.
  await click('first, other tab')
  await screen.findByText('1 c data of 1c /items/1?tab=c')
  screen.getByText('1 was clicked 1 times')
  const first = screen.getByTestId('1')

  await click('second')
  await screen.findByText('2 b data of 2b /items/2?tab=b')
  expect(first).not.toBeInTheDocument()
  expect(first).toHaveTextContent(
    '1 c data of 1c /items/1?tab=c1 was clicked 1 times',
  )
  expect(first.querySelector('a')).toHaveAttribute('href', '/items/1?tab=x')
  const second = screen.getByTestId('2')
  expect(second.querySelector('a')).toHaveAttribute('href', '/items/2?tab=x')

  // It follows the router again.
  await click('first')
  await screen.findByText('1 a data of 1a /items/1?tab=a')
  expect(screen.getByTestId('1')).toBe(first)
  screen.getByText('1 was clicked 1 times')
  expect(second).not.toBeInTheDocument()

  await click('nowhere')
  await screen.findByText('Not here')
  expect(first).not.toBeInTheDocument()

  await click('second')
  await vi.waitFor(() => expect(screen.getByTestId('2')).toBe(second))
  expect(screen.queryByText('Not here')).toBeNull()
  expect(events).toEqual([
    '1 a shown',
    '1 hidden',
    '2 b shown',
    '2 hidden',
    '1 a shown',
    '1 hidden',
    '2 b shown',
  ])
})

/** Routes `/`, `/a/$id` below the layout `/a`, and `/b`. */
function openPages({
  Pages = StackPages,
  Page = () => null,
  Pending,
  NotFound = Vue.defineComponent({
    setup() {
      const outlet = useOutlet()
      return () => <p>{`below: ${String(outlet.value)}`}</p>
    },
  }),
  loader,
  gcTime,
  initialEntry = '/a/1',
  history = createMemoryHistory({ initialEntries: [initialEntry] }),
}: {
  Pages?: any
  Page?: any
  Pending?: any
  NotFound?: any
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
        component: Vue.defineComponent({
          setup() {
            const params = useParams({ strict: false })
            return () => (
              <section data-testid={`a${params.value.id}`}>
                <Page name={`a${params.value.id}`} />
              </section>
            )
          },
        }),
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
  render(<RouterProvider router={router} />)
  return router
}

test('there is nothing without a child route', async () => {
  const router = openPages({
    Pages: Vue.defineComponent({
      setup() {
        const outlet = useOutlet()
        return () => (outlet.value ? Vue.h(outlet.value) : <p>Nothing here</p>)
      },
    }),
    initialEntry: '/a',
  })
  await screen.findByText('Nothing here')
  await router.navigate({ to: '/a/$id', params: { id: '1' } })
  await screen.findByTestId('a1')
  expect(screen.queryByText('Nothing here')).toBeNull()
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
        <StackPages />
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

test('the router lets go of a page that is removed', async () => {
  const pages: Array<WeakRef<object>> = []
  const router = openPages({
    Pages: PresentPage,
    Page: Vue.defineComponent({
      setup() {
        const pageRouter = useRouter()
        pages.push(new WeakRef(pageRouter.stores))
        const { href } = pageRouter.state.location
        return () => <p>{href}</p>
      },
    }),
  })
  for (const id of ['1', '2', '3', '4', '5']) {
    await router.navigate({ to: '/a/$id', params: { id } })
    await screen.findByTestId(`a${id}`)
  }
  await vi.waitFor(() => {
    collectGarbage()
    // The error of a failed check must not hold the page.
    expect(pages[0]!.deref() === undefined).toBe(true)
  })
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
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
  finishLoading()
  await navigation
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
})

test('the pages of two pathless layouts are two pages', async () => {
  const rootRoute = createRootRoute({ component: StackPages })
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
  render(<RouterProvider router={router} />)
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
    Page: Vue.defineComponent({
      setup() {
        const location = useLocation({ select: ({ href }) => ({ href }) })
        const search = useSearch({
          strict: false,
          select: ({ tab }: { tab?: string }) => ({ tab }),
        })
        const options = { flush: 'sync' } as const
        Vue.watch(location, ({ href }) => heard.push(href), options)
        Vue.watch(search, ({ tab }) => heard.push(`tab ${tab}`), options)
        return () => null
      },
    }),
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  await router.navigate({ to: '/b', search: { tab: 'x' } })
  await vi.waitFor(() => expect(heard).toContain('tab x'))
  expect(heard).toEqual(['/b?tab=x', 'tab x'])
})

test('a page that the router has left does no work', async () => {
  const heard: Array<string> = []
  const router = openPages({
    Page: Vue.defineComponent({
      props: { name: { type: String, required: true } },
      setup({ name }) {
        const parts = [
          useLocation({ select: ({ href }) => ({ href }) }),
          useRouterState({ select: ({ status }) => ({ status }) }),
          useMatches({ select: (matches) => [...matches] }),
        ]
        Vue.watch(parts, () => heard.push(name), { flush: 'sync' })
        return () => null
      },
    }),
    initialEntry: '/b',
  })
  const open = async (id: string) => {
    await router.navigate({ to: '/a/$id', params: { id } })
    await screen.findByTestId(`a${id}`)
  }
  await screen.findByTestId('b')
  await open('1')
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
    Page: Vue.defineComponent({
      props: { name: String },
      setup(props) {
        useBlocker({ shouldBlockFn, disabled: props.name === 'a2' })
        return () => null
      },
    }),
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
    Page: Vue.defineComponent({
      props: { name: String },
      setup(props) {
        useBlocker({
          shouldBlockFn: () => isDirty,
          enableBeforeUnload: () => isDirty,
          disabled: props.name !== 'b',
        })
        return () => null
      },
    }),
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
    Page: Vue.defineComponent({
      props: { name: { type: String, required: true } },
      setup(props) {
        useElementScrollRestoration({ id: props.name })
        return () => null
      },
    }),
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
    Page: Vue.defineComponent({
      props: { name: { type: String, required: true } },
      setup(props) {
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
        const clicks = Vue.ref(0)
        return () => {
          rendered.push(props.name)
          return (
            <button onClick={() => clicks.value++}>
              {JSON.stringify({
                location: location.value.pathname,
                state: state.value.location.pathname,
                matches: matches.value.at(-1)!.routeId,
                isLoading: state.value.isLoading,
                isA1: !!isA1.value,
                isResolvedA1: !!isResolvedA1.value,
                isPendingA1: !!isPendingA1.value,
                isPendingB: !!isPendingB.value,
                router: pageRouter.state.location.pathname,
                isRouterAtA1: !!pageRouter.matchRoute(a1),
                clicks: clicks.value,
              })}
            </button>
          )
        }
      },
    }),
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
    isRouterAtA1: true,
    clicks: 0,
  }
  const a2 = {
    ...a1,
    location: '/a/2',
    state: '/a/2',
    isA1: false,
    isResolvedA1: false,
    router: '/a/2',
    isRouterAtA1: false,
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
  await fireEvent.click(screen.getByTestId('a1').firstElementChild!)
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
    NotFound: Vue.defineComponent({
      setup() {
        const search = useSearch({ strict: false })
        return () => (
          <Link to="." search>
            {JSON.stringify(search.value)}
          </Link>
        )
      },
    }),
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
    Page: Vue.defineComponent({
      props: { name: String },
      setup({ name }) {
        created.push(name!)
        return () => null
      },
    }),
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

test('a page can stay on screen until its exit animation ends', async () => {
  const rootRoute = createRootRoute({
    component: Vue.defineComponent({
      setup: () => ({ outlet: useOutlet() }),
      template: `
        <Transition mode="out-in">
          <div :key="outlet?.key"><component :is="outlet" /></div>
        </Transition>
      `,
    }),
    notFoundComponent: () => <p>Not here</p>,
  })
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/items/$id',
    component: Vue.defineComponent({
      setup() {
        const params = itemRoute.useParams()
        return () => <p>{`Item ${params.value.id}`}</p>
      },
    }),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/1'] }),
  })
  render(<RouterProvider router={router} />, {
    global: { stubs: { transition: false } },
  })
  await screen.findByText('Item 1')

  await router.navigate({ to: '/items/$id', params: { id: '2' } })
  screen.getByText('Item 1')
  expect(screen.queryByText('Item 2')).toBeNull()
  await screen.findByText('Item 2')
  expect(screen.queryByText('Item 1')).toBeNull()

  await router.navigate({ to: '/nowhere' as string })
  await screen.findByText('Not here')
  await router.navigate({ to: '/items/$id', params: { id: '1' } })
  await screen.findByText('Item 1')
})

test('a page shows itself when an app gives all pages one key', async () => {
  const router = openPages({
    Pages: Vue.defineComponent({
      setup() {
        const outlet = useOutlet()
        // What a `v-if` on `<component :is="outlet">` compiles to.
        return () => outlet.value && Vue.h(outlet.value, { key: 0 })
      },
    }),
    Page: Vue.defineComponent({
      props: { name: String },
      setup(props) {
        const location = useLocation()
        return () => <p>{`${props.name} at ${location.value.pathname}`}</p>
      },
    }),
  })
  await screen.findByText('a1 at /a/1')
  await router.navigate({ to: '/a/$id', params: { id: '2' } })
  await screen.findByText('a2 at /a/2')
  await router.navigate({ to: '/b' })
  await screen.findByText('b at /b')
})

test('the client takes over the page that the server has rendered', async () => {
  const create = async (isServer: boolean) => {
    const rootRoute = createRootRoute({ component: KeepPages })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/items/$id',
          component: Vue.defineComponent({
            setup() {
              const { id } = useParams({ strict: false }).value
              return () => <input data-testid={id} />
            },
          }),
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/items/1'] }),
      isServer,
    })
    await router.load()
    return router
  }
  const createApp = (router: Awaited<ReturnType<typeof create>>) =>
    Vue.createSSRApp(() => <RouterProvider router={router} />)
  const container = document.createElement('div')
  document.body.append(container)
  container.innerHTML = await renderToString(createApp(await create(true)))
  const input = screen.getByTestId<HTMLInputElement>('1')
  input.value = 'typed before the hydration'
  const router = await create(false)
  const app = createApp(router)
  const messages = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')]
  app.mount(container)
  await Vue.nextTick()
  onTestFinished(() => {
    app.unmount()
    container.remove()
    vi.restoreAllMocks()
  })

  expect(messages.flatMap(({ mock }) => mock.calls)).toEqual([])
  expect(screen.getByTestId('1')).toBe(input)

  await router.navigate({ to: '/items/$id', params: { id: '2' } })
  await screen.findByTestId('2')
  expect(input).not.toBeInTheDocument()

  await router.navigate({ to: '/items/$id', params: { id: '1' } })
  await vi.waitFor(() => expect(screen.getByTestId('1')).toBe(input))
  expect(input).toHaveValue('typed before the hydration')
})
