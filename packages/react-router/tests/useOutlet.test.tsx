import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as React from 'react'
import { renderToString } from 'react-dom/server'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import {
  Link,
  Outlet,
  RouterProvider,
  Scripts,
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
import { hydrate } from '../src/ssr/client'
import { attachRouterServerSsrUtils } from '../src/ssr/server'
import { readServerDocument } from './utils'
import type { NavigateOptions, RouteComponent, RouterHistory } from '../src'

afterEach(cleanup)

setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc') as () => void

/** The last pages stay mounted. */
function KeepPages({ limit = Infinity }: { limit?: number }) {
  const outlet = useOutlet()
  const [pages, setPages] = React.useState<Array<React.ReactElement>>([])
  if (outlet && !pages.some((page) => page.key === outlet.key)) {
    setPages([...pages, outlet].slice(-limit))
  }
  return pages.map((page) => (
    <React.Activity
      key={page.key}
      mode={page.key === outlet?.key ? 'visible' : 'hidden'}
    >
      {page}
    </React.Activity>
  ))
}

/** Like `KeepPages`, but the effects of the hidden pages go on. */
function StackPages() {
  const outlet = useOutlet()
  const [pages, setPages] = React.useState<Array<React.ReactElement>>([])
  if (outlet && !pages.some((page) => page.key === outlet.key)) {
    setPages([...pages, outlet])
  }
  return pages.map((page) => (
    <div key={page.key} hidden={page.key !== outlet?.key}>
      {page}
    </div>
  ))
}

const modes = [
  ['<Activity>', KeepPages],
  ['hidden', StackPages],
] as const

function openItems(Pages: React.ComponentType) {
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
        <Pages />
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
      const { id } = itemRoute.useParams()
      const { tab } = itemRoute.useSearch()
      const data = itemRoute.useLoaderData()
      const href = useLocation({ select: (location) => location.href })
      const [count, setCount] = React.useState(0)
      return (
        <section data-testid={id}>
          <p>{`${id} ${tab} ${data} ${href}`}</p>
          <button onClick={() => setCount((value) => value + 1)}>
            {`${id} was clicked ${count} times`}
          </button>
          <Link to="." search={{ tab: 'x' }}>
            {`x of ${id}`}
          </Link>
        </section>
      )
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute]),
    history: createMemoryHistory({ initialEntries: ['/items/1?tab=a'] }),
  })
  render(<RouterProvider router={router} />)
}

const click = (text: string) =>
  act(() => Promise.resolve(fireEvent.click(screen.getByText(text))))

const isHidden = (id: string) => screen.getByTestId(id).style.display === 'none'

function Clicks({ name }: { name: string }) {
  const [clicks, setClicks] = React.useState(0)
  return (
    <button onClick={() => setClicks(clicks + 1)}>
      {`${name} was clicked ${clicks} times`}
    </button>
  )
}

test('a page that stays mounted keeps its state and its own values', async () => {
  openItems(KeepPages)
  await screen.findByText('1 a data of 1a /items/1?tab=a')
  await click('1 was clicked 0 times')
  // Another search shows the same page.
  await click('first, other tab')
  await screen.findByText('1 c data of 1c /items/1?tab=c')
  screen.getByText('1 was clicked 1 times')

  await click('second')
  await screen.findByText('2 b data of 2b /items/2?tab=b')
  expect(isHidden('1')).toBe(true)
  screen.getByText('1 c data of 1c /items/1?tab=c')
  screen.getByText('1 was clicked 1 times')
  expect(screen.getByText('x of 1')).toHaveAttribute('href', '/items/1?tab=x')
  expect(screen.getByText('x of 2')).toHaveAttribute('href', '/items/2?tab=x')

  // It follows the router again.
  await click('first')
  await screen.findByText('1 a data of 1a /items/1?tab=a')
  screen.getByText('1 was clicked 1 times')
  expect(isHidden('1')).toBe(false)
  expect(isHidden('2')).toBe(true)
  screen.getByText('2 b data of 2b /items/2?tab=b')

  await click('nowhere')
  await screen.findByText('Not here')
  expect(isHidden('1')).toBe(true)
  expect(isHidden('2')).toBe(true)

  await click('second')
  await vi.waitFor(() => expect(isHidden('2')).toBe(false))
  expect(screen.getByText('Not here').style.display).toBe('none')
})

test('a page can stay on screen until its exit animation ends', async () => {
  let endAnimation!: () => void
  openItems(function Animated() {
    const outlet = useOutlet()
    const [shown, setShown] = React.useState(outlet)
    endAnimation = () => setShown(outlet)
    const isLeaving = shown?.key !== outlet?.key
    return (
      <>
        {isLeaving && shown}
        {outlet}
      </>
    )
  })
  await screen.findByText('1 a data of 1a /items/1?tab=a')
  await click('1 was clicked 0 times')
  await click('second')
  await screen.findByText('2 b data of 2b /items/2?tab=b')
  // It shows what it had, without its place in the navigation.
  screen.getByText('1 a data of 1a /items/1?tab=a')
  screen.getByText('1 was clicked 1 times')
  act(() => endAnimation())
  expect(screen.queryByTestId('1')).toBeNull()
})

/** Routes `/`, `/a/$id` below the layout `/a`, and `/b`. */
function openPages({
  Pages = KeepPages,
  Page = () => null,
  Pending,
  NotFound = () => <p>{`below: ${String(useOutlet())}`}</p>,
  beforeLoad,
  loader,
  gcTime,
  initialEntry = '/a/1',
  history = createMemoryHistory({ initialEntries: [initialEntry] }),
}: {
  Pages?: RouteComponent
  Page?: (props: { name: string }) => React.ReactNode
  Pending?: () => React.ReactNode
  NotFound?: () => React.ReactNode
  beforeLoad?: () => Promise<void> | undefined
  loader?: () => unknown
  gcTime?: number
  initialEntry?: string
  history?: RouterHistory
} = {}) {
  const rootRoute = createRootRoute({
    beforeLoad,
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
          const { id } = useParams({ strict: false })
          return (
            <section data-testid={`a${id}`}>
              <Page name={`a${id}`} />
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
  render(<RouterProvider router={router} />)
  return router
}

test('there is nothing without a child route', async () => {
  const router = openPages({
    Pages: () => useOutlet() ?? <p>Nothing here</p>,
    initialEntry: '/a',
  })
  await screen.findByText('Nothing here')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  expect(screen.queryByText('Nothing here')).toBeNull()
})

test('a route that failed has no page below it', async () => {
  const rootRoute = createRootRoute()
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a',
    beforeLoad: () => {
      throw new Error('closed')
    },
    errorComponent: function Failure() {
      return <p>{`below: ${String(useOutlet())}`}</p>
    },
  })
  const pageRoute = createRoute({
    getParentRoute: () => layoutRoute,
    path: '1',
    loader: () => 'data',
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([layoutRoute.addChildren([pageRoute])]),
    history: createMemoryHistory({ initialEntries: ['/a/1'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('below: null')
})

test('a not-found view has no page below it', async () => {
  openPages({ initialEntry: '/nowhere' })
  await screen.findByText('below: null')
})

test('a hidden layout keeps the page below it', async () => {
  const router = openPages()
  await screen.findByTestId('a1')
  const isShown = (id: string) => {
    let element: HTMLElement | null = screen.getByTestId(id)
    while (element && element.style.display !== 'none') {
      element = element.parentElement
    }
    return !element
  }
  const first = screen.getByTestId('a1')

  await act(() => router.navigate({ to: '/b' }))
  await screen.findByTestId('b')
  expect(isShown('a1')).toBe(false)
  expect(isShown('b')).toBe(true)

  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  await screen.findByTestId('a2')
  expect(isShown('a2')).toBe(true)
  expect(isShown('b')).toBe(false)

  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  expect(screen.getByTestId('a1')).toBe(first)
  expect(isShown('a1')).toBe(true)
  expect(isShown('a2')).toBe(false)
})

test('a page that is shown again starts with its present values', async () => {
  const effects: Array<string> = []
  const router = openPages({
    Page: function Page({ name }) {
      const { href } = useLocation()
      React.useLayoutEffect(() => {
        effects.push(`${name}: ${href}`)
      })
      return null
    },
  })
  await screen.findByTestId('a1')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  await screen.findByTestId('a2')
  await act(() => router.navigate({ to: '/b' }))
  await screen.findByTestId('b')
  effects.length = 0

  // The layout had another page when the router left it.
  await act(() =>
    router.navigate({
      to: '/a/$id',
      params: { id: '1' },
      search: { tab: 'x' },
    }),
  )
  await vi.waitFor(() => expect(isHidden('a1')).toBe(false))
  expect(effects.filter((effect) => effect.startsWith('a'))).toEqual([
    'a1: /a/1?tab=x',
  ])
})

test('a page that loads before it is shown again starts with its present values', async () => {
  const effects: Array<string> = []
  let finishLoading!: () => void
  const router = openPages({
    Page: function Page({ name }) {
      const { href } = useLocation()
      const link = React.useRef<HTMLAnchorElement>(null)
      React.useLayoutEffect(() => {
        effects.push(`${name}: ${href} ${link.current!.getAttribute('href')}`)
      })
      return <Link to="." search hash="end" ref={link} />
    },
    Pending: () => <p>Loading</p>,
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
    gcTime: 0,
    initialEntry: '/b?v=old',
  })
  await screen.findByText('Loading')
  await act(() => Promise.resolve(finishLoading()))
  await screen.findByTestId('b')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  effects.length = 0

  const navigation = router.navigate({ to: '/b', search: { v: 'new' } })
  await screen.findByText('Loading')
  await act(() => {
    finishLoading()
    return navigation
  })
  await vi.waitFor(() => expect(isHidden('b')).toBe(false))
  expect(new Set(effects.filter((effect) => effect.startsWith('b')))).toEqual(
    new Set(['b: /b?v=new /b?v=new#end']),
  )
})

test.each(modes)(
  'the links of a page that is shown again lead to its present place, with %s',
  async (_mode, Keep) => {
    const router = openPages({
      Pages: () => (
        <>
          <Link to="." search={{ tab: 'x' }}>
            here
          </Link>
          <Keep />
        </>
      ),
    })
    await screen.findByTestId('a1')
    const link = document.querySelector('main a')
    expect(link).toHaveAttribute('href', '/a/1?tab=x')

    await act(() => router.navigate({ to: '/b' }))
    await screen.findByTestId('b')
    expect(link).toHaveAttribute('href', '/a/1?tab=x')

    await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
    await screen.findByTestId('a2')
    expect(link).toHaveAttribute('href', '/a/2?tab=x')
  },
)

test('the links of a page stay as they are while the next page loads', async () => {
  let finishLoading!: () => void
  const router = openPages({
    Pages: StackPages,
    Page: () => <Link to="." search={{ tab: 'x' }} children="here" />,
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
  })
  const link = await screen.findByText('here')
  const navigation = router.navigate({ to: '/b' })
  await vi.waitFor(() => expect(router.state.location.pathname).toBe('/b'))
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
  await act(() => {
    finishLoading()
    return navigation
  })
  expect(link).toHaveAttribute('href', '/a/1?tab=x')
})

test.each(modes)(
  'a page that is left while it loads again keeps its state, with %s',
  async (_mode, Keep) => {
    let finishLoading!: () => void
    const loader = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishLoading = resolve
        }),
    )
    const router = openPages({
      Pages: Keep,
      Page: Clicks,
      Pending: () => <p>Loading</p>,
      loader,
      gcTime: 0,
      initialEntry: '/b',
    })
    await screen.findByText('Loading')
    await act(() => Promise.resolve(finishLoading()))
    await click('b was clicked 0 times')
    const leave = () =>
      act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))

    await leave()
    void router.navigate({ to: '/b' })
    await screen.findByText('Loading')
    await leave()
    const navigation = router.navigate({ to: '/b' })
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(3))
    await act(() => {
      finishLoading()
      return navigation
    })
    await vi.waitFor(() => expect(isHidden('b')).toBe(false))
    screen.getByText('b was clicked 1 times')
  },
)

test('a page that suspends its layout frees it when the router leaves it', async () => {
  let finishLoading!: () => void
  const rootRoute = createRootRoute()
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: 'tabs',
    component: () => (
      <main>
        <StackPages />
      </main>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([
        createRoute({ getParentRoute: () => layoutRoute, path: '/' }),
        createRoute({
          getParentRoute: () => layoutRoute,
          path: '/reports',
          loader: () =>
            new Promise<void>((resolve) => {
              finishLoading = resolve
            }),
          gcTime: 0,
          wrapInSuspense: false,
          pendingComponent: () => <p>Loading</p>,
          component: () => <Clicks name="reports" />,
        }),
      ]),
    ]),
    history: createMemoryHistory(),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(<RouterProvider router={router} />)
  const layout = await screen.findByRole('main')
  const visit = router.navigate({ to: '/reports' })
  await vi.waitFor(() => expect(layout).not.toBeVisible())
  await act(() => {
    finishLoading()
    return visit
  })
  await click('reports was clicked 0 times')
  await act(() => router.navigate({ to: '/' }))

  void router.navigate({ to: '/reports' })
  await vi.waitFor(() => expect(layout).not.toBeVisible())
  await act(() => router.navigate({ to: '/' }))
  await vi.waitFor(() => expect(layout).toBeVisible())
  expect(screen.getByText('reports was clicked 1 times')).not.toBeVisible()
})

/** The app hides and shows the first page, wherever the router is. */
function ToggleFirstPage() {
  const [page] = React.useState(useOutlet())
  const [isShown, toggle] = React.useReducer((shown: boolean) => !shown, true)
  return (
    <>
      <button onClick={toggle}>toggle</button>
      <React.Activity mode={isShown ? 'visible' : 'hidden'}>
        {page}
      </React.Activity>
    </>
  )
}

test('a page that an app hides and shows again starts with its present values', async () => {
  const effects: Array<string> = []
  const router = openPages({
    Pages: ToggleFirstPage,
    Page: function Page({ name }) {
      const { href } = useLocation()
      React.useLayoutEffect(() => {
        effects.push(`${name}: ${href}`)
      })
      return null
    },
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  await click('toggle')
  for (const tab of ['x', 'y']) {
    await act(() => router.navigate({ to: '/b', search: { tab } }))
  }
  effects.length = 0
  await click('toggle')
  expect(new Set(effects)).toEqual(new Set(['b: /b?tab=y']))

  // Nothing has changed the next time.
  await click('toggle')
  effects.length = 0
  await click('toggle')
  expect(effects).toEqual(['b: /b?tab=y'])
})

test('a page that an app hides during a load starts with its present values', async () => {
  const effects: Array<string> = []
  let guard: Promise<void> | undefined
  let finishLoading!: () => void
  const router = openPages({
    Pages: ToggleFirstPage,
    Page: function Page() {
      const state = useRouterState({
        select: ({ location, status }) => `${location.href} ${status}`,
      })
      React.useLayoutEffect(() => {
        effects.push(state)
      })
      return null
    },
    beforeLoad: () => guard,
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  const until = (status: string) =>
    vi.waitFor(() => expect(router.state.status).toBe(status))
  const load = (options: NavigateOptions) =>
    act(() => {
      guard = new Promise((resolve) => {
        finishLoading = resolve
      })
      void router.navigate(options)
      return until('pending')
    })
  const finish = () =>
    act(() => {
      finishLoading()
      return until('idle')
    })
  const show = async () => {
    effects.length = 0
    await click('toggle')
    return new Set(effects)
  }

  await click('toggle')
  await load({ to: '/b', search: { tab: 'x' } })
  expect(await show()).toEqual(new Set(['/b?tab=x pending']))

  await click('toggle')
  await finish()
  expect(await show()).toEqual(new Set(['/b?tab=x idle']))

  // This load leaves the page.
  await load({ to: '/a/$id', params: { id: '1' } })
  await click('toggle')
  await finish()
  expect(await show()).toEqual(new Set(['/b?tab=x idle']))
})

test('two layouts can share the component that keeps their pages', async () => {
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren(
      ['x', 'y'].map((name) => {
        const layoutRoute = createRoute({
          getParentRoute: () => rootRoute,
          path: name,
          component: StackPages,
          notFoundComponent: () => <p>{`Nothing in ${name}`}</p>,
        })
        return layoutRoute.addChildren([
          createRoute({
            getParentRoute: () => layoutRoute,
            path: 'list',
            component: () => <Clicks name={name} />,
          }),
        ])
      }),
    ),
    history: createMemoryHistory({ initialEntries: ['/x/list'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('x was clicked 0 times')
  await click('x was clicked 0 times')

  await act(() => router.navigate({ to: '/y/list' as string }))
  await screen.findByText('y was clicked 0 times')
  expect(screen.getByText('x was clicked 1 times')).not.toBeVisible()
  await act(() => router.navigate({ to: '/x/list' as string }))
  expect(screen.getByText('x was clicked 1 times')).toBeVisible()
  expect(screen.getByText('y was clicked 0 times')).not.toBeVisible()

  await act(() => router.navigate({ to: '/x/nowhere' as string }))
  expect(await screen.findByText('Nothing in x')).toBeVisible()
  await act(() => router.navigate({ to: '/y/nowhere' as string }))
  expect(await screen.findByText('Nothing in y')).toBeVisible()
  expect(screen.getByText('Nothing in x')).not.toBeVisible()
})

test('the pages of two pathless layouts are two pages', async () => {
  const rootRoute = createRootRoute({ component: StackPages })
  const router = createRouter({
    routeTree: rootRoute.addChildren(
      ['x', 'y'].map((name) => {
        const layoutRoute = createRoute({
          getParentRoute: () => rootRoute,
          id: name,
          component: () => <Clicks name={name} />,
        })
        return layoutRoute.addChildren([
          createRoute({ getParentRoute: () => layoutRoute, path: name }),
        ])
      }),
    ),
    history: createMemoryHistory({ initialEntries: ['/x'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('x was clicked 0 times')
  await click('x was clicked 0 times')
  await act(() => router.navigate({ to: '/y' as string }))
  expect(await screen.findByText('y was clicked 0 times')).toBeVisible()
  expect(screen.getByText('x was clicked 1 times')).not.toBeVisible()
})

test.each([
  ['an outlet', () => <Outlet />],
  ['`useOutlet`', () => useOutlet()],
])('a page below %s renders once per change', async (_name, Pages) => {
  const rendered: Array<string> = []
  const router = openPages({
    Pages,
    Page: function Page() {
      const location = useLocation({ select: ({ href }) => ({ href }) })
      const { tab } = useSearch({
        strict: false,
        select: (search: { tab?: string }) => ({ tab: search.tab }),
      })
      rendered.push(`${location.href} ${tab}`)
      return null
    },
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  rendered.length = 0
  await act(async () => {
    await router.navigate({ to: '/b', search: { tab: 'x' } })
  })
  expect(rendered).toEqual(['/b?tab=x undefined', '/b?tab=x x'])
})

test('a page that the router has left does not render', async () => {
  const rendered: Array<string> = []
  const router = openPages({
    Pages: StackPages,
    Page: function Page({ name }) {
      useLocation({ select: ({ href }) => ({ href }) })
      useRouterState({ select: ({ status }) => ({ status }) })
      useMatches({ select: (matches) => [...matches] })
      rendered.push(name)
      return null
    },
    initialEntry: '/b',
  })
  const open = async (id: string) => {
    await act(() => router.navigate({ to: '/a/$id', params: { id } }))
    await screen.findByTestId(`a${id}`)
  }
  await screen.findByTestId('b')
  await open('1')
  rendered.length = 0
  await open('2')
  await open('1')
  expect(rendered).toContain('a2')
  expect(rendered).not.toContain('b')
})

test.each([
  ['hidden', StackPages, ['a1', 'b', 'a2']],
  // React ends the effects of a hidden page and starts them again.
  ['<Activity>', KeepPages, ['a1', 'b', 'a1', 'a2', 'a1']],
])(
  'effects that depend on the router do not run again for a kept page, with %s',
  async (_mode, Pages, expected) => {
    const effects: Array<string> = []
    const router = openPages({
      Pages,
      Page: function Page({ name }) {
        const pageRouter = useRouter()
        React.useEffect(() => {
          effects.push(name)
        }, [pageRouter, name])
        return null
      },
    })
    await screen.findByTestId('a1')
    await act(() => router.navigate({ to: '/b' }))
    await screen.findByTestId('b')
    // Back at the page around the item, then at the item itself.
    const open = (id: string, tab?: string) =>
      act(() =>
        router.navigate({ to: '/a/$id', params: { id }, search: { tab } }),
      )
    await open('1')
    await open('2')
    await screen.findByTestId('a2')
    await open('1')
    await open('1', 'x')
    expect(await screen.findByTestId('a1')).toBeVisible()
    expect(effects).toEqual(expected)
  },
)

test.each([
  ['at once', () => useOutlet()],
  ['after `<Activity>` has hidden it', () => <KeepPages limit={2} />],
])('the router lets go of a page that is removed %s', async (_when, Pages) => {
  const pages: Array<WeakRef<object>> = []
  const router = openPages({
    Pages,
    Page: function Page() {
      const pageRouter = useRouter()
      React.useState(() => pages.push(new WeakRef(pageRouter.stores)))
      return <p>{pageRouter.state.location.href}</p>
    },
  })
  for (const id of ['1', '2', '3', '4', '5']) {
    await act(() => router.navigate({ to: '/a/$id', params: { id } }))
    await screen.findByTestId(`a${id}`)
  }
  await vi.waitFor(() => {
    collectGarbage()
    // The error of a failed check must not hold the page.
    expect(pages[0]!.deref() === undefined).toBe(true)
  })
})

test('a page blocks no navigation after the router has left it', async () => {
  let isDirty = false
  const shouldBlockFn = vi.fn(() => isDirty)
  const router = openPages({
    Pages: StackPages,
    Page: function Page({ name }) {
      useBlocker({ shouldBlockFn, disabled: name === 'a2' })
      return null
    },
    initialEntry: '/b',
  })
  await screen.findByTestId('b')
  isDirty = true
  void router.navigate({ to: '/a/$id', params: { id: '1' } })
  await vi.waitFor(() => expect(shouldBlockFn).toHaveBeenCalledOnce())
  expect(screen.queryByTestId('a1')).toBeNull()

  // First the page itself is left, then the layout around it.
  isDirty = false
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  await screen.findByTestId('a2')
  isDirty = true
  shouldBlockFn.mockClear()
  await act(() => router.navigate({ to: '/b' }))
  await vi.waitFor(() => expect(screen.getByTestId('b')).toBeVisible())
  expect(shouldBlockFn).not.toHaveBeenCalled()

  // Only the page on screen is asked.
  isDirty = false
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await act(() => router.navigate({ to: '/b' }))
  await vi.waitFor(() => expect(screen.getByTestId('b')).toBeVisible())
  shouldBlockFn.mockClear()
  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  await vi.waitFor(() => expect(screen.getByTestId('a2')).toBeVisible())
  expect(shouldBlockFn).toHaveBeenCalledOnce()
})

test.each([
  ['the browser asks because of a page that is hidden, too', StackPages, true],
  ['`<Activity>` ends that with the other effects of a page', KeepPages, false],
])('%s', async (_title, Pages, asks) => {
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
    Pages,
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
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  expect(asksBeforeUnload()).toBe(false)
  isDirty = true
  expect(asksBeforeUnload()).toBe(asks)
})

test('a page that sets up scroll restoration does not get the position of the next page', async () => {
  const router = openPages({
    Page: function Page({ name }) {
      useElementScrollRestoration({ id: name })
      return null
    },
  })
  await screen.findByTestId('a1')
  await act(() => router.navigate({ to: '/b' }))
  await screen.findByTestId('b')
  fireEvent.scroll(document)

  // The positions are stored when the browser leaves the document.
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  onTestFinished(() => setItem.mockRestore())
  fireEvent(window, new PageTransitionEvent('pagehide'))
  const positions = JSON.parse(setItem.mock.lastCall![1])
  expect(positions[router.state.location.state.__TSR_key!]).toEqual({
    window: { scrollX: 0, scrollY: 0 },
  })
})

test('a page keeps its own location and matches', async () => {
  let finishLoading!: () => void
  const matches = (to: string, pending?: boolean) =>
    function Part() {
      return String(!!useMatchRoute()({ to, pending }))
    }
  // Components of their own, so that none of them renders because of another.
  const parts: Record<string, () => string> = {
    location: function Part() {
      return useLocation().pathname
    },
    state: function Part() {
      return useRouterState().location.pathname
    },
    isLoading: function Part() {
      return String(useRouterState({ select: (state) => state.isLoading }))
    },
    lastMatch: function Part() {
      return useMatches().at(-1)!.routeId
    },
    isA1: matches('/a/1'),
    isResolvedA1: matches('/a/1', false),
    isPendingA1: matches('/a/1', true),
    isPendingB: matches('/b', true),
  }
  const router = openPages({
    Pages: StackPages,
    Page: function Page() {
      const [clicks, setClicks] = React.useState(0)
      const { state } = useRouter()
      return (
        <>
          <button onClick={() => setClicks(clicks + 1)}>render again</button>
          <p title="router">{`${state.location.pathname} ${clicks}`}</p>
          {Object.entries(parts).map(([name, Part]) => (
            <p key={name} title={name}>
              <Part />
            </p>
          ))}
        </>
      )
    },
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading = resolve
      }),
  })
  const read = (id: string) =>
    Object.fromEntries(
      Array.from(screen.getByTestId(id).querySelectorAll('p'), (part) => [
        part.title,
        part.textContent,
      ]),
    )
  const a1 = {
    location: '/a/1',
    state: '/a/1',
    isLoading: 'false',
    lastMatch: '/a/$id',
    isA1: 'true',
    isResolvedA1: 'true',
    isPendingA1: 'false',
    isPendingB: 'false',
    router: '/a/1 0',
  }
  const a2 = {
    ...a1,
    location: '/a/2',
    state: '/a/2',
    isA1: 'false',
    isResolvedA1: 'false',
    router: '/a/2 0',
  }
  const renderAgain = (id: string) =>
    fireEvent.click(within(screen.getByTestId(id)).getByText('render again'))
  await vi.waitFor(() => expect(read('a1')).toEqual(a1))
  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  expect(read('a2')).toEqual(a2)
  expect(read('a1')).toEqual(a1)

  const navigation = router.navigate({ to: '/b' })
  await vi.waitFor(() =>
    expect(read('a2')).toEqual({
      ...a2,
      location: '/b',
      state: '/b',
      isLoading: 'true',
      isPendingB: 'true',
    }),
  )
  expect(read('a1')).toEqual(a1)
  renderAgain('a1')
  expect(read('a1')).toEqual({ ...a1, router: '/a/1 1' })

  await act(() => {
    finishLoading()
    return navigation
  })
  expect(read('b')).toMatchObject({ location: '/b', lastMatch: '/b' })
  expect(read('a2')).toEqual(a2)
  renderAgain('a2')
  expect(read('a2')).toEqual({ ...a2, router: '/a/2 1' })
  expect(read('a1')).toEqual({ ...a1, router: '/a/1 1' })
})

test('a page that is left while its loader runs again does not load', async () => {
  const finishLoading: Array<() => void> = []
  const router = openPages({
    Pages: StackPages,
    Page: function Page() {
      const isFetching = useMatches({
        select: (matches) => matches.map((match) => match.isFetching),
      })
      return JSON.stringify(isFetching)
    },
    loader: () =>
      new Promise<void>((resolve) => {
        finishLoading.push(resolve)
      }),
    initialEntry: '/b',
  })
  await vi.waitFor(() => expect(finishLoading).toHaveLength(1))
  await act(() => Promise.resolve(finishLoading[0]!()))
  await vi.waitFor(() =>
    expect(screen.getByTestId('b')).toHaveTextContent('[false,false]'),
  )
  await act(() => router.invalidate())
  expect(screen.getByTestId('b')).toHaveTextContent('[false,"loader"]')

  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  expect(screen.getByTestId('b')).toHaveTextContent('[false,false]')
})

test('a page that the router has left can change the matches it gets', async () => {
  const router = openPages({
    Pages: () => {
      const [, update] = React.useReducer((updates: number) => updates + 1, 0)
      return (
        <>
          <button onClick={update}>update</button>
          <StackPages />
        </>
      )
    },
    Page: () => useMatches({ select: (matches) => matches.reverse().length }),
  })
  await screen.findByTestId('a1')
  await act(() => router.navigate({ to: '/b' }))
  await screen.findByTestId('b')

  const layout = within(screen.getByRole('main', { hidden: true }))
  fireEvent.click(layout.getByText('update'))
  expect(layout.getByTestId('a1').parentElement!.hidden).toBe(false)
})

test('a not-found view keeps its own values', async () => {
  const router = openPages({
    Pages: StackPages,
    NotFound: () => (
      <Link to="." search>
        {JSON.stringify(useSearch({ strict: false }))}
      </Link>
    ),
    initialEntry: '/nowhere?tab=x',
  })
  const link = await screen.findByText('{"tab":"x"}')
  expect(link).toHaveAttribute('href', '/?tab=x')
  await act(() => router.navigate({ to: '/b' }))
  await screen.findByTestId('b')
  expect(screen.getByText('{"tab":"x"}')).toBe(link)
  expect(link).toHaveAttribute('href', '/?tab=x')
})

test('the not-found view and the error view of a layout are two pages', async () => {
  const rootRoute = createRootRoute({
    component: StackPages,
    notFoundComponent: () => <p>Not here</p>,
    errorComponent: () => <p>Not working</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/broken',
        loader: () => Promise.reject(new Error('broken')),
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/nowhere'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('Not here')
  await act(() => router.navigate({ to: '/broken' as string }))
  expect(await screen.findByText('Not working')).toBeVisible()
  expect(screen.getByText('Not here')).not.toBeVisible()
})

test('a page that an app renders after the router has left it is empty', async () => {
  const router = openPages({
    Pages: () => {
      const outlet = useOutlet()
      const [first] = React.useState(outlet)
      const [isOpen, open] = React.useReducer(() => true, false)
      return (
        <>
          <button onClick={open}>open</button>
          <aside>{isOpen && first}</aside>
        </>
      )
    },
    initialEntry: '/b',
  })
  await screen.findByText('open')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await click('open')
  expect(screen.getByRole('complementary')).toBeEmptyDOMElement()
})

test('a page can be left while its pending UI is on screen', async () => {
  const router = openPages({
    Pages: StackPages,
    Pending: () => <Link to=".">Loading</Link>,
    loader: () => new Promise(() => {}),
    initialEntry: '/b',
  })
  await screen.findByText('Loading')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '1' } }))
  await screen.findByTestId('a1')
  expect(screen.getByText('Loading')).toHaveAttribute('href', '/b')
})

test('a page shows itself when an app gives all pages one key', async () => {
  const router = openPages({
    Pages: () => {
      const outlet = useOutlet()
      return outlet && React.cloneElement(outlet, { key: 'page' })
    },
    Page: ({ name }) => <p>{`${name} at ${useLocation().pathname}`}</p>,
  })
  await screen.findByText('a1 at /a/1')
  await act(() => router.navigate({ to: '/a/$id', params: { id: '2' } }))
  await screen.findByText('a2 at /a/2')
  await act(() => router.navigate({ to: '/b' }))
  await screen.findByText('b at /b')
})

test('a page changes its router when the app does', async () => {
  const create = (name: string) => {
    const rootRoute = createRootRoute({ component: StackPages })
    return createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/',
          validateSearch: () => ({ name }),
          component: function Name() {
            return useSearch({ strict: false }).name
          },
        }),
      ]),
      history: createMemoryHistory(),
    })
  }
  const { rerender } = render(<RouterProvider router={create('first')} />)
  await screen.findByText('first')
  const second = create('second')
  await second.load()
  rerender(<RouterProvider router={second} />)
  await screen.findByText('second')
  expect(screen.queryByText('first')).toBeNull()
})

test('the client takes over the page that the server has rendered', async () => {
  const create = (isServer: boolean) => {
    const rootRoute = createRootRoute({
      component: () => (
        <main>
          <KeepPages />
          <Scripts />
        </main>
      ),
    })
    return createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/items/$id',
          component: function Item() {
            const { id } = useParams({ strict: false })
            return <input id={React.useId()} data-testid={id} />
          },
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/items/1'] }),
      isServer,
    })
  }
  const server = create(true)
  attachRouterServerSsrUtils({ router: server, manifest: undefined })
  await server.load()
  await server.serverSsr!.dehydrate()
  const html = renderToString(<RouterProvider router={server} />)
  server.serverSsr!.cleanup()
  const container = document.createElement('div')
  document.body.append(container)
  onTestFinished(() => {
    container.remove()
    delete window.$_TSR
  })
  container.innerHTML = readServerDocument(html).body.innerHTML
  const input = screen.getByTestId<HTMLInputElement>('1')
  input.value = 'typed before the hydration'

  const router = create(false)
  await hydrate(router)
  const onRecoverableError = vi.fn()
  await act(() =>
    render(<RouterProvider router={router} />, {
      container,
      hydrate: true,
      onRecoverableError,
    }),
  )
  expect(onRecoverableError).not.toHaveBeenCalled()
  expect(screen.getByTestId('1')).toBe(input)

  await act(() => router.navigate({ to: '/items/$id', params: { id: '2' } }))
  expect(isHidden('1')).toBe(true)
  expect(isHidden('2')).toBe(false)
  expect(screen.getByTestId('1')).toBe(input)
  expect(input).toHaveValue('typed before the hydration')
})
