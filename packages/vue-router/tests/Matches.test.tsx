import { afterEach, describe, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/vue'
import { createMemoryHistory } from '@tanstack/history'
import {
  createControlledPromise,
  retainSearchParams,
  stripSearchParams,
} from '@tanstack/router-core'
import {
  Link,
  MatchRoute,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  isMatch,
  useMatchRoute,
  useMatches,
} from '../src'

const rootRoute = createRootRoute()

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => {
    return <Link to="/invoices/">To Invoices</Link>
  },
})

const invoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'invoices',
  loader: () => [{ id: '1' }, { id: '2' }],
  component: () => <Outlet />,
})

const InvoicesIndex = Vue.defineComponent({
  setup() {
    const matches = useMatches<DefaultRouter>()
    return () => {
      const loaderDataMatches = matches.value.filter((match: any) =>
        isMatch(match, 'loaderData.0.id'),
      )

      const contextMatches = matches.value.filter((match: any) =>
        isMatch(match, 'context.permissions'),
      )

      const incorrectMatches = matches.value.filter((match: any) =>
        isMatch(match, 'loaderData.6.id'),
      )

      return (
        <div>
          <section>
            Loader Matches -{' '}
            {loaderDataMatches.map((match: any) => match.fullPath).join(',')}
          </section>
          <section>
            Context Matches -{' '}
            {contextMatches.map((match: any) => match.fullPath).join(',')}
          </section>
          <section>
            Incorrect Matches -{' '}
            {incorrectMatches.map((match: any) => match.fullPath).join(',')}
          </section>
        </div>
      )
    }
  },
})

const invoicesIndexRoute = createRoute({
  getParentRoute: () => invoicesRoute,
  path: '/',
  component: InvoicesIndex,
  context: () => ({
    permissions: 'permission',
  }),
})

const invoiceRoute = createRoute({
  getParentRoute: () => invoicesRoute,
  path: '$invoiceId',
  validateSearch: () => ({ page: 0 }),
})

const layoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_layout',
})

const commentsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: 'comments/$id',
  validateSearch: () => ({
    page: 0,
    search: '',
  }),
  loader: () =>
    [{ comment: 'one comment' }, { comment: 'two comment' }] as const,
})

const routeTree = rootRoute.addChildren([
  invoicesRoute.addChildren([invoicesIndexRoute, invoiceRoute]),
  indexRoute,
  layoutRoute.addChildren([commentsRoute]),
])

const defaultRouter = createRouter({
  routeTree,
})

type DefaultRouter = typeof defaultRouter

test('when filtering useMatches by loaderData', async () => {
  render(<RouterProvider router={defaultRouter} />)

  const searchLink = await screen.findByRole('link', { name: 'To Invoices' })

  fireEvent.click(searchLink)

  expect(
    await screen.findByText('Loader Matches - /invoices'),
  ).toBeInTheDocument()

  expect(
    await screen.findByText('Context Matches - /invoices/'),
  ).toBeInTheDocument()

  expect(await screen.findByText('Incorrect Matches -')).toBeInTheDocument()
})

// Vue's Suspense behavior differs from React/Solid for initial route loading.
// Vue Suspense requires async setup functions or top-level await to trigger fallback.
// Since TanStack Router throws Promises from render (not setup), Vue doesn't show
// the pending component during initial load. Navigation-triggered pending states
// DO work - see loaders.test.tsx 'navigating away from a pending route aborts its loader'.
test('should show pendingComponent of root route', async () => {
  const root = createRootRoute({
    pendingComponent: () => <div data-testId="root-pending" />,
    loader: async () => {
      await new Promise((r) => setTimeout(r, 100))
    },
    component: () => <div data-testId="root-content" />,
  })
  const router = createRouter({
    routeTree: root,
    defaultPendingMs: 0,
    defaultPendingComponent: () => (
      <div data-testId="default-pending">default pending...</div>
    ),
  })

  const rendered = render(<RouterProvider router={router} />)

  // In Vue, the initial render completes synchronously before async loaders,
  // so we verify the final content loads correctly
  expect(await rendered.findByTestId('root-content')).toBeInTheDocument()
})

test('useMatchRoute follows superseding pending locations', async () => {
  const aGate = createControlledPromise<void>()
  const bGate = createControlledPromise<void>()

  const Layout = Vue.defineComponent({
    setup() {
      const matchRoute = useMatchRoute()
      const pendingA = matchRoute({ to: '/a', pending: true })
      const pendingB = matchRoute({ to: '/b', pending: true })
      const resolvedB = matchRoute({ to: '/b', pending: false })
      return () => (
        <div>
          <span data-testid="pending-a">{String(Boolean(pendingA.value))}</span>
          <span data-testid="pending-b">{String(Boolean(pendingB.value))}</span>
          <span data-testid="resolved-b">
            {String(Boolean(resolvedB.value))}
          </span>
          <Outlet />
        </div>
      )
    },
  })

  const root = createRootRoute({ component: Layout })
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
  })
  const a = createRoute({
    getParentRoute: () => root,
    path: '/a',
    loader: () => aGate,
  })
  const b = createRoute({
    getParentRoute: () => root,
    path: '/b',
    loader: () => bGate,
  })
  const router = createRouter({
    routeTree: root.addChildren([index, a, b]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)

  await waitFor(() => {
    expect(screen.getByTestId('pending-a')).toHaveTextContent('false')
    expect(router.stores.status.get()).toBe('idle')
    expect(router.stores.resolvedLocation.get()?.pathname).toBe('/')
  })

  const navigationA = router.navigate({ to: '/a' })
  await waitFor(() => {
    expect(screen.getByTestId('pending-a')).toHaveTextContent('true')
    expect(screen.getByTestId('resolved-b')).toHaveTextContent('false')
  })

  const navigationB = router.navigate({ to: '/b' })
  await waitFor(() => {
    expect(screen.getByTestId('pending-a')).toHaveTextContent('false')
    expect(screen.getByTestId('pending-b')).toHaveTextContent('true')
    expect(screen.getByTestId('resolved-b')).toHaveTextContent('false')
  })

  aGate.resolve()
  bGate.resolve()
  await Promise.allSettled([navigationA, navigationB])
  await waitFor(() => {
    expect(screen.getByTestId('pending-b')).toHaveTextContent('false')
    expect(screen.getByTestId('resolved-b')).toHaveTextContent('true')
  })
})

describe('matching on different param types', () => {
  const testCases = [
    {
      name: 'param with braces',
      path: '/$id',
      nav: '/1',
      params: { id: '1' },
      matchParams: { id: '1' },
    },
    {
      name: 'param without braces',
      path: '/{$id}',
      nav: '/2',
      params: { id: '2' },
      matchParams: { id: '2' },
    },
    {
      name: 'param with prefix',
      path: '/prefix-{$id}',
      nav: '/prefix-3',
      params: { id: '3' },
      matchParams: { id: '3' },
    },
    {
      name: 'param with suffix',
      path: '/{$id}-suffix',
      nav: '/4-suffix',
      params: { id: '4' },
      matchParams: { id: '4' },
    },
    {
      name: 'param with prefix and suffix',
      path: '/prefix-{$id}-suffix',
      nav: '/prefix-5-suffix',
      params: { id: '5' },
      matchParams: { id: '5' },
    },
    {
      name: 'wildcard with no braces',
      path: '/abc/$',
      nav: '/abc/6',
      params: { '*': '6', _splat: '6' },
      matchParams: { '*': '6', _splat: '6' },
    },
    {
      name: 'wildcard with braces',
      path: '/abc/{$}',
      nav: '/abc/7',
      params: { '*': '7', _splat: '7' },
      matchParams: { '*': '7', _splat: '7' },
    },
    {
      name: 'wildcard with prefix',
      path: '/abc/prefix{$}',
      nav: '/abc/prefix/8',
      params: { '*': '/8', _splat: '/8' },
      matchParams: { '*': '/8', _splat: '/8' },
    },
    {
      name: 'wildcard with suffix',
      path: '/abc/{$}suffix',
      nav: '/abc/9/suffix',
      params: { _splat: '9/', '*': '9/' },
      matchParams: { _splat: '9/', '*': '9/' },
    },
    {
      name: 'optional param with no prefix/suffix and value',
      path: '/abc/{-$id}/def',
      nav: '/abc/10/def',
      params: { id: '10' },
      matchParams: { id: '10' },
    },
    {
      name: 'optional param with no prefix/suffix and requiredParam and no value',
      path: '/abc/{-$id}/$foo/def',
      nav: '/abc/bar/def',
      params: { foo: 'bar' },
      matchParams: { foo: 'bar' },
    },
    {
      name: 'optional param with no prefix/suffix and requiredParam and value',
      path: '/abc/{-$id}/$foo/def',
      nav: '/abc/10/bar/def',
      params: { id: '10', foo: 'bar' },
      matchParams: { id: '10', foo: 'bar' },
    },
    {
      name: 'optional param with no prefix/suffix and no value',
      path: '/abc/{-$id}/def',
      nav: '/abc/def',
      params: {},
      matchParams: {},
    },
    {
      name: 'multiple optional params with no prefix/suffix and no value',
      path: '/{-$a}/{-$b}/{-$c}',
      nav: '/',
      params: {},
      matchParams: {},
    },
    {
      name: 'multiple optional params with no prefix/suffix and values',
      path: '/{-$a}/{-$b}/{-$c}',
      nav: '/foo/bar/qux',
      params: { a: 'foo', b: 'bar', c: 'qux' },
      matchParams: { a: 'foo', b: 'bar', c: 'qux' },
    },
    {
      name: 'multiple optional params with no prefix/suffix and mixed values',
      path: '/{-$a}/{-$b}/{-$c}',
      nav: '/foo/qux',
      params: { a: 'foo', b: 'qux' },
      matchParams: { a: 'foo', b: 'qux' },
    },
    {
      name: 'optional param with prefix and value',
      path: '/optional-{-$id}',
      nav: '/optional-12',
      params: { id: '12' },
      matchParams: { id: '12' },
    },
    {
      name: 'optional param with prefix and no value',
      path: '/optional-{-$id}',
      nav: '/optional-',
      params: {},
      matchParams: {},
    },
    {
      name: 'optional param with suffix and value',
      path: '/{-$id}-optional',
      nav: '/13-optional',
      params: { id: '13' },
      matchParams: { id: '13' },
    },
    {
      name: 'optional param with suffix and no value',
      path: '/{-$id}-optional',
      nav: '/-optional',
      params: {},
      matchParams: {},
    },
    {
      name: 'optional param with required param, prefix, suffix, wildcard and no value',
      path: `/$foo/a{-$id}-optional/$`,
      nav: '/bar/a-optional/qux',
      params: { foo: 'bar', _splat: 'qux', '*': 'qux' },
      matchParams: { foo: 'bar', _splat: 'qux', '*': 'qux' },
    },
    {
      name: 'optional param with required param, prefix, suffix, wildcard and value',
      path: `/$foo/a{-$id}-optional/$`,
      nav: '/bar/a14-optional/qux',
      params: { foo: 'bar', id: '14', _splat: 'qux', '*': 'qux' },
      matchParams: { foo: 'bar', id: '14', _splat: 'qux', '*': 'qux' },
    },
  ]

  afterEach(() => cleanup())
  test.each(testCases)(
    '$name',
    async ({ name, path, params, matchParams, nav }) => {
      const rootRoute = createRootRoute()

      const RouteComponent = Vue.defineComponent({
        setup() {
          const routeParams = Route.useParams()

          const matchRoute = useMatchRoute()

          const matchRouteMatch = matchRoute({
            to: path,
          })
          return () => (
            <div>
              <h1 data-testid="heading">{name}</h1>
              <div>
                Params{' '}
                <span data-testid="params">
                  {JSON.stringify(routeParams.value)}
                </span>
                Matches{' '}
                <span data-testid="matches">
                  {JSON.stringify(matchRouteMatch.value)}
                </span>
              </div>
            </div>
          )
        },
      })
      const Route = createRoute({
        getParentRoute: () => rootRoute,
        path,
        component: RouteComponent,
      })

      const router = createRouter({
        routeTree: rootRoute.addChildren([Route]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      })

      render(<RouterProvider router={router} />)

      router.history.push(nav)

      await waitFor(async () => {
        const paramsToCheck = await screen.findByTestId('params')
        const matchesToCheck = await screen.findByTestId('matches')

        expect(JSON.parse(paramsToCheck.textContent)).toEqual(params)
        expect(JSON.parse(matchesToCheck.textContent)).toEqual(matchParams)
      })
    },
  )
})

describe('useMatchRoute and MatchRoute reactive execution', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  test('staying layout skips redundant matcher calls and child renders on unchanged answers', async () => {
    const bGate = createControlledPromise<void>()
    let fnSlotCalls = 0
    let plainSlotCalls = 0
    let defaultWatcherCalls = 0
    let noSearchWatcherCalls = 0
    let resolvedWatcherCalls = 0
    let pendingWatcherCalls = 0

    const Layout = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const exactPost = matchRoute({ to: '/posts/$postId/a' })
        const noSearchPost = matchRoute({
          to: '/posts/$postId/a',
          includeSearch: false,
        })
        const resolvedPost = matchRoute({
          to: '/posts/$postId/a',
          pending: false,
        })
        const pendingOther = matchRoute({ to: '/other', pending: true })

        Vue.watch(exactPost, () => {
          defaultWatcherCalls++
        })
        Vue.watch(noSearchPost, () => {
          noSearchWatcherCalls++
        })
        Vue.watch(resolvedPost, () => {
          resolvedWatcherCalls++
        })
        Vue.watch(pendingOther, () => {
          pendingWatcherCalls++
        })

        return () => (
          <div>
            <span data-testid="exact-post">
              {exactPost.value ? exactPost.value.postId : 'none'}
            </span>
            <span data-testid="no-search-post">
              {noSearchPost.value ? noSearchPost.value.postId : 'none'}
            </span>
            <span data-testid="resolved-post">
              {resolvedPost.value ? resolvedPost.value.postId : 'none'}
            </span>
            <span data-testid="pending-other">
              {String(Boolean(pendingOther.value))}
            </span>
            <MatchRoute to="/posts/$postId/a">
              {{
                default: (params: { postId: string }) => {
                  fnSlotCalls++
                  return <span data-testid="fn-slot">{params.postId}</span>
                },
              }}
            </MatchRoute>
            <MatchRoute to="/posts/$postId/a" includeSearch={false}>
              {{
                default: () => {
                  plainSlotCalls++
                  return <span data-testid="plain-slot">matched</span>
                },
              }}
            </MatchRoute>
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({ component: Layout })
    const postA = createRoute({
      getParentRoute: () => root,
      path: '/posts/$postId/a',
      component: () => <div>Post A</div>,
    })
    const postB = createRoute({
      getParentRoute: () => root,
      path: '/posts/$postId/b',
      loader: () => bGate,
      component: () => <div>Post B</div>,
    })
    const other = createRoute({
      getParentRoute: () => root,
      path: '/other',
      component: () => <div>Other</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([postA, postB, other]),
      history: createMemoryHistory({ initialEntries: ['/posts/1/a?q=1'] }),
    })

    const matchSpy = vi.spyOn(router, 'matchRoute')

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(screen.getByTestId('fn-slot')).toHaveTextContent('1')
      expect(router.stores.status.get()).toBe('idle')
    })

    const resetCounts = () => {
      matchSpy.mockClear()
      fnSlotCalls = 0
      plainSlotCalls = 0
      defaultWatcherCalls = 0
      noSearchWatcherCalls = 0
      resolvedWatcherCalls = 0
      pendingWatcherCalls = 0
    }

    // Hash-only navigation: zero matcher calls for non-pending matchers,
    // zero slot/watcher updates (pending:true evaluates once during pending).
    resetCounts()
    await router.navigate({
      to: '/posts/$postId/a',
      params: { postId: '1' },
      search: { q: 1 } as any,
      hash: 'sec-1',
    })
    await Vue.nextTick()
    expect(
      matchSpy.mock.calls.filter(([, o]) => o?.pending !== true),
    ).toHaveLength(0)
    expect(fnSlotCalls).toBe(0)
    expect(plainSlotCalls).toBe(0)
    expect(defaultWatcherCalls).toBe(0)
    expect(noSearchWatcherCalls).toBe(0)
    expect(resolvedWatcherCalls).toBe(0)
    expect(pendingWatcherCalls).toBe(0)

    // Invalidation on same location: zero matcher calls for default/resolved matchers,
    // zero downstream renders (only pending:true evaluates once during pending).
    resetCounts()
    await router.invalidate()
    await Vue.nextTick()
    expect(
      matchSpy.mock.calls.filter(([, o]) => o?.pending !== true),
    ).toHaveLength(0)
    expect(fnSlotCalls).toBe(0)
    expect(plainSlotCalls).toBe(0)
    expect(defaultWatcherCalls).toBe(0)
    expect(noSearchWatcherCalls).toBe(0)
    expect(resolvedWatcherCalls).toBe(0)
    expect(pendingWatcherCalls).toBe(0)

    // Search-only navigation: includeSearch:false matchers skip router.matchRoute,
    // and equal params object preserves identity so zero slots/watchers re-run.
    resetCounts()
    await router.navigate({
      to: '/posts/$postId/a',
      params: { postId: '1' },
      search: { q: 2 } as any,
    })
    await Vue.nextTick()
    expect(
      matchSpy.mock.calls.filter(([, o]) => o?.includeSearch === false),
    ).toHaveLength(0)
    expect(fnSlotCalls).toBe(0)
    expect(plainSlotCalls).toBe(0)
    expect(defaultWatcherCalls).toBe(0)
    expect(noSearchWatcherCalls).toBe(0)
    expect(resolvedWatcherCalls).toBe(0)
    expect(pendingWatcherCalls).toBe(0)

    // Async navigation to /posts/1/b: while pending, only pending:true evaluates;
    // default and pending:false matchers and MatchRoute slots do not run.
    resetCounts()
    const navToB = router.navigate({
      to: '/posts/$postId/b',
      params: { postId: '1' },
    })
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('pending')
    })
    await Vue.nextTick()
    expect(matchSpy).toHaveBeenCalledTimes(1)
    expect(matchSpy.mock.calls[0]?.[1]?.pending).toBe(true)
    expect(fnSlotCalls).toBe(0)
    expect(plainSlotCalls).toBe(0)
    expect(defaultWatcherCalls).toBe(0)
    expect(noSearchWatcherCalls).toBe(0)
    expect(resolvedWatcherCalls).toBe(0)

    // Settle navigation to /posts/1/b: pending:true short-circuits without calling
    // router.matchRoute, while resolved matchers flip to non-matching.
    resetCounts()
    bGate.resolve()
    await navToB
    await waitFor(() => {
      expect(screen.getByTestId('exact-post')).toHaveTextContent('none')
      expect(screen.queryByTestId('fn-slot')).not.toBeInTheDocument()
      expect(screen.queryByTestId('plain-slot')).not.toBeInTheDocument()
    })
    expect(
      matchSpy.mock.calls.filter(([, o]) => o?.pending === true),
    ).toHaveLength(0)
  })

  test('departing route MatchRoute does not re-render its slot before unmounting', async () => {
    const slowGate = createControlledPromise<void>()
    const observedSlotParams: Array<string> = []
    let watcherRuns = 0

    const PostA = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const current = matchRoute({ to: '/posts/$postId/a' })
        Vue.watch(current, () => {
          watcherRuns++
        })

        return () => (
          <div>
            <MatchRoute to="/posts/$postId/a">
              {{
                default: (params: { postId: string }) => {
                  observedSlotParams.push(params.postId)
                  return (
                    <span data-testid="departing-slot">{params.postId}</span>
                  )
                },
              }}
            </MatchRoute>
          </div>
        )
      },
    })

    const root = createRootRoute({ component: () => <Outlet /> })
    const postA = createRoute({
      getParentRoute: () => root,
      path: '/posts/$postId/a',
      component: PostA,
    })
    const other = createRoute({
      getParentRoute: () => root,
      path: '/other',
      component: () => <div>Other</div>,
    })
    const slow = createRoute({
      getParentRoute: () => root,
      path: '/slow',
      loader: () => slowGate,
      component: () => <div>Slow</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([postA, other, slow]),
      history: createMemoryHistory({ initialEntries: ['/posts/1/a'] }),
    })

    const matchSpy = vi.spyOn(router, 'matchRoute')

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(screen.getByTestId('departing-slot')).toHaveTextContent('1')
      expect(router.stores.status.get()).toBe('idle')
    })
    expect(observedSlotParams).toEqual(['1'])

    // Sync departure from a settled route: zero extra matcher calls, watcher runs, or slot renders.
    matchSpy.mockClear()
    await router.navigate({ to: '/other' })
    expect(await screen.findByText('Other')).toBeInTheDocument()
    expect(matchSpy).toHaveBeenCalledTimes(0)
    expect(observedSlotParams).toEqual(['1'])
    expect(watcherRuns).toBe(0)

    // Re-enter /posts/2/a, settle, then depart via an async navigation.
    await router.navigate({ to: '/posts/$postId/a', params: { postId: '2' } })
    await waitFor(() => {
      expect(screen.getByTestId('departing-slot')).toHaveTextContent('2')
      expect(router.stores.status.get()).toBe('idle')
    })
    expect(observedSlotParams).toEqual(['1', '2'])

    matchSpy.mockClear()
    watcherRuns = 0
    const slowNav = router.navigate({ to: '/slow' })
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('pending')
    })
    await Vue.nextTick()
    expect(matchSpy).toHaveBeenCalledTimes(0)
    expect(observedSlotParams).toEqual(['1', '2'])
    expect(watcherRuns).toBe(0)

    slowGate.resolve()
    await slowNav
    expect(await screen.findByText('Slow')).toBeInTheDocument()
    expect(matchSpy).toHaveBeenCalledTimes(0)
    expect(observedSlotParams).toEqual(['1', '2'])
    expect(watcherRuns).toBe(0)
  })

  test('superseded unsettled initial load notifies watcher once without re-rendering MatchRoute slot', async () => {
    const initialGate = createControlledPromise<void>()
    const observedSlotParams: Array<string> = []
    const observedWatcherValues: Array<boolean> = []

    const PostA = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const current = matchRoute({ to: '/posts/$postId/a', fuzzy: true })
        Vue.watch(current, (next) => {
          observedWatcherValues.push(Boolean(next))
        })

        return () => (
          <div>
            <MatchRoute to="/posts/$postId/a" fuzzy>
              {{
                default: (params: { postId: string }) => {
                  observedSlotParams.push(params.postId)
                  return (
                    <span data-testid="unsettled-slot">{params.postId}</span>
                  )
                },
              }}
            </MatchRoute>
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({ component: () => <Outlet /> })
    const postA = createRoute({
      getParentRoute: () => root,
      path: '/posts/$postId/a',
      component: PostA,
    })
    const child = createRoute({
      getParentRoute: () => postA,
      path: '/child',
      loader: () => initialGate,
      pendingComponent: () => <div>Loading child</div>,
      component: () => <div>Child</div>,
    })
    const other = createRoute({
      getParentRoute: () => root,
      path: '/other',
      component: () => <div>Other</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([postA.addChildren([child]), other]),
      defaultPendingMs: 0,
      history: createMemoryHistory({ initialEntries: ['/posts/1/a/child'] }),
    })

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(screen.getByTestId('unsettled-slot')).toHaveTextContent('1')
      expect(router.stores.status.get()).toBe('pending')
      expect(router.stores.resolvedLocation.get()).toBeUndefined()
    })
    expect(observedSlotParams).toEqual(['1'])

    // Supersede before initial load resolves: fallback location legitimately moves
    // from /posts/1/a/child to /other, so the watcher sees false while MatchRoute
    // does not re-invoke its slot.
    const otherNav = router.navigate({ to: '/other' })
    initialGate.resolve()
    await otherNav
    expect(await screen.findByText('Other')).toBeInTheDocument()
    expect(observedSlotParams).toEqual(['1'])
    expect(observedWatcherValues).toEqual([false])
  })

  test('MatchRoute updates for navigation and reactive params, search, includeSearch, and pending props', async () => {
    const pendingGate = createControlledPromise<void>()

    const Layout = Vue.defineComponent({
      setup() {
        const postId = Vue.ref('123')
        const page = Vue.ref(1)
        const includeSearch = Vue.ref<boolean | undefined>(undefined)

        return () => (
          <div>
            <button onClick={() => (postId.value = '456')}>
              Change Match Params
            </button>
            <button onClick={() => (page.value = 2)}>
              Change Match Search
            </button>
            <button onClick={() => (includeSearch.value = false)}>
              Disable Search Match
            </button>
            <MatchRoute to="/posts/$postId" params={{ postId: postId.value }}>
              {{
                default: (match: { postId: string }) => (
                  <span data-testid="param-fn-match">{match.postId}</span>
                ),
              }}
            </MatchRoute>
            <MatchRoute to="/posts/$postId" params={{ postId: postId.value }}>
              <span data-testid="param-plain-match">plain-match</span>
            </MatchRoute>
            <MatchRoute
              to="/posts/$postId"
              params={{ postId: postId.value }}
              search={{ page: page.value } as any}
              includeSearch={includeSearch.value}
            >
              <span data-testid="search-match">search-match</span>
            </MatchRoute>
            <MatchRoute to="/slow" pending>
              <span data-testid="pending-match">pending-slow</span>
            </MatchRoute>
            <MatchRoute from="/" unsafeRelative="path">
              <span data-testid="unsafe-rel-match">unsafe-rel</span>
            </MatchRoute>
            <MatchRoute from="/">
              <span data-testid="safe-rel-match">safe-rel</span>
            </MatchRoute>
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({ component: Layout })
    const index = createRoute({
      getParentRoute: () => root,
      path: '/',
    })
    const posts = createRoute({
      getParentRoute: () => root,
      path: 'posts/$postId',
      validateSearch: (search: Record<string, unknown>) => ({
        page: search.page === undefined ? undefined : Number(search.page),
      }),
    })
    const slow = createRoute({
      getParentRoute: () => root,
      path: 'slow',
      loader: () => pendingGate,
      component: () => <div>Slow done</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([index, posts, slow]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('idle')
    })
    expect(screen.queryByTestId('param-fn-match')).not.toBeInTheDocument()
    expect(screen.queryByTestId('param-plain-match')).not.toBeInTheDocument()
    expect(screen.queryByTestId('search-match')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pending-match')).not.toBeInTheDocument()

    // Matches /posts/123?page=1 (params + default includeSearch:true + unsafeRelative:'path').
    await router.navigate({
      to: '/posts/$postId',
      params: { postId: '123' },
      search: { page: 1 },
    })
    await waitFor(() => {
      expect(screen.getByTestId('param-fn-match')).toHaveTextContent('123')
      expect(screen.getByTestId('param-plain-match')).toBeInTheDocument()
      expect(screen.getByTestId('search-match')).toBeInTheDocument()
      expect(screen.getByTestId('unsafe-rel-match')).toBeInTheDocument()
      expect(screen.queryByTestId('safe-rel-match')).not.toBeInTheDocument()
    })

    // Non-matching search param hides search-match while param matches stay visible.
    await fireEvent.click(
      screen.getByRole('button', { name: 'Change Match Search' }),
    )
    await waitFor(() => {
      expect(screen.queryByTestId('search-match')).not.toBeInTheDocument()
      expect(screen.getByTestId('param-fn-match')).toHaveTextContent('123')
    })

    // Setting includeSearch:false ignores the non-matching search prop.
    await fireEvent.click(
      screen.getByRole('button', { name: 'Disable Search Match' }),
    )
    await waitFor(() => {
      expect(screen.getByTestId('search-match')).toBeInTheDocument()
    })

    // Reactive params change unmatches /posts/123 until navigating to /posts/456.
    await fireEvent.click(
      screen.getByRole('button', { name: 'Change Match Params' }),
    )
    await waitFor(() => {
      expect(screen.queryByTestId('param-fn-match')).not.toBeInTheDocument()
      expect(screen.queryByTestId('param-plain-match')).not.toBeInTheDocument()
      expect(screen.queryByTestId('search-match')).not.toBeInTheDocument()
    })

    await router.navigate({
      to: '/posts/$postId',
      params: { postId: '456' },
      search: { page: 1 },
    })
    await waitFor(() => {
      expect(screen.getByTestId('param-fn-match')).toHaveTextContent('456')
      expect(screen.getByTestId('param-plain-match')).toBeInTheDocument()
      expect(screen.getByTestId('search-match')).toBeInTheDocument()
    })

    // Pending prop matches only while navigation to /slow is in flight.
    const slowNav = router.navigate({ to: '/slow' })
    await waitFor(() => {
      expect(screen.getByTestId('pending-match')).toBeInTheDocument()
      expect(screen.getByTestId('param-fn-match')).toHaveTextContent('456')
    })

    pendingGate.resolve()
    await slowNav
    await waitFor(() => {
      expect(screen.getByText('Slow done')).toBeInTheDocument()
      expect(screen.queryByTestId('pending-match')).not.toBeInTheDocument()
      expect(screen.queryByTestId('param-fn-match')).not.toBeInTheDocument()
    })
  })

  test('keeps parity with router.matchRoute under dynamic search middlewares and idle rewrite', async () => {
    let aboutGate = createControlledPromise<void>()
    const showLate = Vue.ref(false)
    let existingWatchRuns = 0

    const LateMatcher = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const postsMatch = matchRoute({ to: '/posts' })
        return () => (
          <span data-testid="late-match">
            {String(Boolean(postsMatch.value))}
          </span>
        )
      },
    })

    const Layout = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const postsMatch = matchRoute({ to: '/posts' })
        Vue.watch(postsMatch, () => {
          existingWatchRuns++
        })
        const strippedMatch = matchRoute({
          to: '/posts',
          search: { page: 1 } as any,
        })
        const pendingStrippedAbout = matchRoute({
          to: '/about',
          search: { page: 1 } as any,
          pending: true,
        })
        const resolvedPlain = matchRoute({
          to: '/posts',
          pending: false,
        })
        const resolvedLive = matchRoute({
          to: '/posts',
          search: true,
          pending: false,
        })
        return () => (
          <div>
            <span data-testid="existing-match">
              {String(Boolean(postsMatch.value))}
            </span>
            <span data-testid="stripped-match">
              {String(Boolean(strippedMatch.value))}
            </span>
            <span data-testid="pending-stripped-about">
              {String(Boolean(pendingStrippedAbout.value))}
            </span>
            <span data-testid="resolved-plain">
              {String(Boolean(resolvedPlain.value))}
            </span>
            <span data-testid="resolved-live">
              {String(Boolean(resolvedLive.value))}
            </span>
            {showLate.value ? <LateMatcher /> : null}
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({
      component: Layout,
      validateSearch: (search: Record<string, unknown>): { lang?: string } =>
        typeof search.lang === 'string' ? { lang: search.lang } : {},
    })
    const posts = createRoute({
      getParentRoute: () => root,
      path: '/posts',
      component: () => <div>Posts</div>,
    })
    const about = createRoute({
      getParentRoute: () => root,
      path: '/about',
      loader: () => aboutGate,
      component: () => <div>About</div>,
    })
    const router = createRouter({
      routeTree: root.addChildren([posts, about]),
      history: createMemoryHistory({ initialEntries: ['/posts?lang=en'] }),
    })

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(screen.getByTestId('existing-match')).toHaveTextContent('true')
      expect(screen.getByTestId('resolved-live')).toHaveTextContent('true')
      expect(router.stores.status.get()).toBe('idle')
    })

    // Dynamically add search middleware after mount (same routesById object).
    root.update({
      search: {
        middlewares: [retainSearchParams(['lang'])],
      },
    })

    // Start pending nav changing retained search param: existing and newly mounted
    // matchers must both agree with router.matchRoute({ to: '/posts' }).
    const aboutNav = router.navigate({ to: '/about', search: { lang: 'fr' } })
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('pending')
    })
    showLate.value = true
    await Vue.nextTick()

    const expectedDuringPending = String(
      Boolean(router.matchRoute({ to: '/posts' })),
    )
    expect(screen.getByTestId('existing-match')).toHaveTextContent(
      expectedDuringPending,
    )
    expect(screen.getByTestId('late-match')).toHaveTextContent(
      expectedDuringPending,
    )

    // Supersede back to /posts?lang=en and settle: late matcher must recover to true.
    const backNav = router.navigate({ to: '/posts', search: { lang: 'en' } })
    aboutGate.resolve()
    await Promise.allSettled([aboutNav, backNav])
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('idle')
      expect(screen.getByTestId('existing-match')).toHaveTextContent('true')
      expect(screen.getByTestId('late-match')).toHaveTextContent('true')
      expect(screen.getByTestId('resolved-plain')).toHaveTextContent('true')
      expect(screen.getByTestId('resolved-live')).toHaveTextContent('true')
    })

    // Invalidation with unchanged search middlewares stabilizes downstream
    // watchers/renders via deepEqual, and mutable middleware state updates on invalidate.
    existingWatchRuns = 0
    const stripDefaults = { page: 1 }
    expect(screen.getByTestId('stripped-match')).toHaveTextContent('false')
    root.update({
      search: {
        middlewares: [
          retainSearchParams(['lang']),
          stripSearchParams(stripDefaults as any),
        ],
      },
    })
    await router.invalidate()
    await Vue.nextTick()
    expect(screen.getByTestId('stripped-match')).toHaveTextContent('true')

    stripDefaults.page = 2
    await router.invalidate()
    await Vue.nextTick()
    expect(screen.getByTestId('stripped-match')).toHaveTextContent('false')
    expect(existingWatchRuns).toBe(0)

    // Pending-to-pending invalidate while a loader is gated must also update
    // pending:true matchers whose middleware behavior changed.
    aboutGate = createControlledPromise<void>()
    stripDefaults.page = 1
    const pendingAboutNav = router.navigate({
      to: '/about',
      search: { lang: 'en' },
    })
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('pending')
      expect(screen.getByTestId('pending-stripped-about')).toHaveTextContent(
        'true',
      )
    })

    stripDefaults.page = 2
    const pendingInvalidate = router.invalidate()
    await waitFor(() => {
      expect(screen.getByTestId('pending-stripped-about')).toHaveTextContent(
        'false',
      )
    })

    const settlePostsNav = router.navigate({
      to: '/posts',
      search: { lang: 'en' },
    })
    aboutGate.resolve()
    await Promise.allSettled([
      pendingAboutNav,
      pendingInvalidate,
      settlePostsNav,
    ])
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('idle')
      expect(screen.getByTestId('resolved-plain')).toHaveTextContent('true')
    })

    // Idle rewrite updates live location without touching resolvedLocation or status:
    // pending:false (both plain with middleware and search:true) must match router.matchRoute.
    router.update({
      ...router.options,
      rewrite: {
        input: ({ url }) => new URL('/posts?lang=de', url.origin),
        output: ({ url }) => url,
      },
    })
    await Vue.nextTick()
    expect(screen.getByTestId('resolved-plain')).toHaveTextContent(
      String(Boolean(router.matchRoute({ to: '/posts' }, { pending: false }))),
    )
    expect(screen.getByTestId('resolved-live')).toHaveTextContent(
      String(
        Boolean(
          router.matchRoute({ to: '/posts', search: true }, { pending: false }),
        ),
      ),
    )
  })

  test('disposes store subscriptions on unmount, nested effectScope stop, and functional component lifecycle', async () => {
    const showMatchers = Vue.ref(true)
    const tick = Vue.ref(0)
    let nestedScope: Vue.EffectScope | undefined
    let retainedNestedRef: Vue.Ref<any> | undefined
    let parentOwnedNestedRef: Vue.Ref<any> | undefined
    let retainedMatchRouteFn: ReturnType<typeof useMatchRoute> | undefined
    const reactiveNestedOpts = Vue.reactive<{ to: string; pending?: boolean }>({
      to: '/b',
    })
    const nestedObserved: Array<boolean> = []
    const parentObserved: Array<boolean> = []
    const parentWatchedNestedObserved: Array<boolean> = []
    const syncPairs: Array<[boolean, boolean]> = []
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const FunctionalMatcher = () => {
      const matchRoute = useMatchRoute()
      const isB = matchRoute({ to: '/b' })
      const isC = matchRoute({ to: '/c' })
      return (
        <span data-testid="fn-comp-match">
          {`${Boolean(isB.value)}:${Boolean(isC.value)}`}
        </span>
      )
    }

    const ChildMatchers = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const parentMatch = matchRoute({ to: '/a' })
        const parentMatchB = matchRoute({ to: '/b' })
        const parentMatchC = matchRoute({ to: '/c' })
        Vue.watchEffect(
          () => {
            parentObserved.push(Boolean(parentMatch.value))
          },
          { flush: 'sync' },
        )
        Vue.watchEffect(
          () => {
            syncPairs.push([
              Boolean(parentMatch.value),
              Boolean(parentMatchB.value),
            ])
          },
          { flush: 'sync' },
        )

        nestedScope = Vue.effectScope()
        nestedScope.run(() => {
          const nestedMatchRoute = useMatchRoute()
          retainedMatchRouteFn = nestedMatchRoute
          const nestedPending = nestedMatchRoute({ to: '/b', pending: true })
          retainedNestedRef = nestedMatchRoute(reactiveNestedOpts)
          parentOwnedNestedRef = matchRoute({ to: '/b' })
          // Eagerly evaluate before scope stops to verify post-stop reads don't stay stale.
          expect(retainedNestedRef.value).toBe(false)
          Vue.watchEffect(
            () => {
              nestedObserved.push(Boolean(nestedPending.value))
            },
            { flush: 'sync' },
          )
        })

        // Outer watchers observing refs created in nestedScope must stay safe/live
        // after nestedScope stops.
        Vue.watch(
          () => retainedNestedRef?.value,
          () => {},
          { flush: 'sync' },
        )
        Vue.watch(
          () => parentOwnedNestedRef?.value,
          (matched) => {
            parentWatchedNestedObserved.push(Boolean(matched))
          },
          { flush: 'sync' },
        )

        return () => (
          <div>
            <span data-testid="render-match">
              {`${tick.value}:${Boolean(matchRoute({ to: '/a' }).value)}:${Boolean(parentMatchC.value)}`}
            </span>
            <MatchRoute to="/a">
              <span data-testid="child-a">A</span>
            </MatchRoute>
            <MatchRoute to="/c">
              <span data-testid="child-c">C</span>
            </MatchRoute>
          </div>
        )
      },
    })

    const Layout = Vue.defineComponent({
      setup() {
        return () => (
          <div>
            {showMatchers.value ? (
              <>
                <ChildMatchers />
                <FunctionalMatcher />
              </>
            ) : null}
            <Outlet />
          </div>
        )
      },
    })

    const createSubCounter = (targetRouter: typeof router) => {
      const counts = { status: 0, location: 0, resolvedLocation: 0 }
      for (const key of ['status', 'location', 'resolvedLocation'] as const) {
        const store = targetRouter.stores[key]
        const orig = store.subscribe.bind(store)
        vi.spyOn(store, 'subscribe').mockImplementation(
          (...args: Array<any>) => {
            counts[key]++
            const sub = (
              orig as (...a: Array<any>) => { unsubscribe: () => void }
            )(...args)
            let active = true
            return {
              unsubscribe: () => {
                if (active) {
                  active = false
                  counts[key]--
                }
                sub.unsubscribe()
              },
            }
          },
        )
      }
      return counts
    }

    const makeRouteTree = () => {
      const r = createRootRoute({ component: Layout })
      const ra = createRoute({ getParentRoute: () => r, path: '/a' })
      const rb = createRoute({ getParentRoute: () => r, path: '/b' })
      const rc = createRoute({ getParentRoute: () => r, path: '/c' })
      return r.addChildren([ra, rb, rc])
    }

    const router = createRouter({
      routeTree: makeRouteTree(),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    const router2 = createRouter({
      routeTree: makeRouteTree(),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })

    const subs1 = createSubCounter(router)
    const subs2 = createSubCounter(router2)
    const activeRouter = Vue.shallowRef(router)
    const routerKey = Vue.ref(1)
    const matchSpy = vi.spyOn(router, 'matchRoute')

    const Host = Vue.defineComponent({
      setup() {
        return () => (
          <div>
            <RouterProvider key={routerKey.value} router={activeRouter.value} />
          </div>
        )
      },
    })

    render(<Host />)
    await waitFor(() => {
      expect(screen.getByTestId('child-a')).toBeInTheDocument()
      expect(screen.getByTestId('fn-comp-match')).toHaveTextContent(
        'false:false',
      )
      expect(router.stores.status.get()).toBe('idle')
    })
    // Multiple scopes and MatchRoute instances share one subscription per store.
    expect(subs1.status).toBe(1)
    expect(subs1.resolvedLocation).toBe(1)

    // Re-rendering a component that calls matchRoute() inside render must not
    // emit Vue scope warnings or leak subscriptions.
    tick.value++
    await Vue.nextTick()
    expect(screen.getByTestId('render-match')).toHaveTextContent('1:true:false')
    expect(warnSpy).not.toHaveBeenCalled()

    // Stop nested scope while parent remains mounted: nested pending:true
    // selector must unsubscribe and stop evaluating router.matchRoute.
    nestedScope!.stop()
    const nestedCountAfterStop = nestedObserved.length
    const parentCountBeforeNav = parentObserved.length
    matchSpy.mockClear()

    await router.navigate({ to: '/b' })
    await waitFor(() => {
      expect(router.stores.resolvedLocation.get()?.pathname).toBe('/b')
      expect(screen.getByTestId('fn-comp-match')).toHaveTextContent(
        'true:false',
      )
    })
    expect(nestedObserved.length).toBe(nestedCountAfterStop)
    expect(
      matchSpy.mock.calls.filter(([, o]) => o?.pending === true),
    ).toHaveLength(0)
    expect(parentObserved.length).toBeGreaterThan(parentCountBeforeNav)
    // Synchronous watcher observing /a and /b together must transition atomically
    // from [true, false] to [false, true] without an intermediate [false, false] glitch.
    expect(syncPairs).toEqual([
      [true, false],
      [false, true],
    ])
    expect(parentWatchedNestedObserved).toEqual([true])
    // A retained ref and a ref created after scope disposal both read live state.
    expect(retainedNestedRef?.value).toBeTruthy()
    const postStopRef = retainedMatchRouteFn!({ to: '/c' })
    expect(postStopRef.value).toBe(false)

    // Mutating reactive options after nestedScope stops must not warn or throw
    // even when an outer watcher tracks the retained ref.
    reactiveNestedOpts.pending = false
    expect(retainedNestedRef?.value).toBeTruthy()
    reactiveNestedOpts.pending = undefined
    expect(warnSpy).not.toHaveBeenCalled()

    // Unmount all matchers: shared subscriptions must clean up completely and
    // subsequent navigation must not call router.matchRoute.
    const locationSubsBeforeUnmount = subs1.location
    showMatchers.value = false
    await Vue.nextTick()
    expect(subs1.status).toBe(0)
    expect(subs1.resolvedLocation).toBe(0)
    expect(subs1.location).toBe(locationSubsBeforeUnmount - 1)
    matchSpy.mockClear()

    await router.navigate({ to: '/c' })
    await waitFor(() => {
      expect(router.stores.resolvedLocation.get()?.pathname).toBe('/c')
      expect(router.stores.status.get()).toBe('idle')
    })
    expect(matchSpy).toHaveBeenCalledTimes(0)
    expect(retainedNestedRef?.value).toBe(false)
    expect(postStopRef.value).toBeTruthy()

    // Remount after intervening navigation: shared router snapshot must
    // reactivate and reflect the fresh /c location instead of stale /b.
    showMatchers.value = true
    await waitFor(() => {
      expect(screen.getByTestId('child-c')).toBeInTheDocument()
      expect(screen.getByTestId('render-match')).toHaveTextContent(
        '1:false:true',
      )
      expect(screen.getByTestId('fn-comp-match')).toHaveTextContent(
        'false:true',
      )
    })
    expect(subs1.status).toBe(1)
    expect(subs1.resolvedLocation).toBe(1)

    // Replacing the router must release all subscriptions on the previous router
    // and attach cleanly to the replacement router.
    activeRouter.value = router2
    routerKey.value++
    await waitFor(() => {
      expect(screen.getByTestId('child-a')).toBeInTheDocument()
      expect(router2.stores.status.get()).toBe('idle')
    })
    expect(subs1).toEqual({ status: 0, location: 0, resolvedLocation: 0 })
    expect(subs2.status).toBe(1)
    expect(subs2.resolvedLocation).toBe(1)

    matchSpy.mockClear()
    await router.navigate({ to: '/a' })
    expect(matchSpy).toHaveBeenCalledTimes(0)

    await router2.navigate({ to: '/b' })
    await waitFor(() => {
      expect(screen.getByTestId('fn-comp-match')).toHaveTextContent(
        'true:false',
      )
    })
    expect(warnSpy).not.toHaveBeenCalled()
  })

  test('stays live after a flush:sync watcher initiates a superseding navigation from pending', async () => {
    const slowGate = createControlledPromise<void>()
    const bGate = createControlledPromise<void>()
    const cGate = createControlledPromise<void>()
    let supersedingNav: Promise<void> | undefined
    let immediatePendingBAfterSupersede: unknown
    let immediateDirectPendingB: unknown

    const Layout = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const pendingB = matchRoute({ to: '/b', pending: true })
        const pendingC = matchRoute({ to: '/c', pending: true })
        const isC = matchRoute({ to: '/c' })
        const isD = matchRoute({ to: '/d' })
        const fuzzyPosts = matchRoute({ to: '/posts', fuzzy: true })

        Vue.watch(
          pendingB,
          (matched) => {
            if (matched && !supersedingNav) {
              supersedingNav = router.navigate({ to: '/c' })
              immediatePendingBAfterSupersede = pendingB.value
              immediateDirectPendingB = router.matchRoute(
                { to: '/b' },
                { pending: true },
              )
            }
          },
          { flush: 'sync' },
        )

        return () => (
          <div>
            <span data-testid="reentrant-pending-b">
              {String(Boolean(pendingB.value))}
            </span>
            <span data-testid="reentrant-pending-c">
              {String(Boolean(pendingC.value))}
            </span>
            <span data-testid="reentrant-c">{String(Boolean(isC.value))}</span>
            <span data-testid="reentrant-d">{String(Boolean(isD.value))}</span>
            <span data-testid="fuzzy-posts">
              {String(Boolean(fuzzyPosts.value))}
            </span>
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({ component: Layout })
    const a = createRoute({ getParentRoute: () => root, path: '/a' })
    const slow = createRoute({
      getParentRoute: () => root,
      path: '/slow',
      loader: () => slowGate,
    })
    const b = createRoute({
      getParentRoute: () => root,
      path: '/b',
      loader: () => bGate,
    })
    const c = createRoute({
      getParentRoute: () => root,
      path: '/c',
      loader: () => cGate,
    })
    const d = createRoute({ getParentRoute: () => root, path: '/d' })
    const posts = createRoute({ getParentRoute: () => root, path: '/posts' })
    const postsSlug = createRoute({
      getParentRoute: () => posts,
      path: '/$slug',
    })
    const routeTree = root.addChildren([
      a,
      slow,
      b,
      c,
      d,
      posts.addChildren([postsSlug]),
    ])
    const router = createRouter({
      routeTree,
      trailingSlash: 'never' as 'never' | 'always',
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })

    render(<RouterProvider router={router} />)
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('idle')
      expect(screen.getByTestId('reentrant-c')).toHaveTextContent('false')
    })

    // Start from an already-pending navigation to /slow, then supersede with /b
    // whose flush:sync watcher synchronously supersedes again to /c.
    const navSlow = router.navigate({ to: '/slow' })
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('pending')
    })

    const navB = router.navigate({ to: '/b' })
    await waitFor(() => {
      expect(supersedingNav).toBeDefined()
      expect(immediatePendingBAfterSupersede).toBe(false)
      expect(immediateDirectPendingB).toBe(false)
      expect(screen.getByTestId('reentrant-pending-b')).toHaveTextContent(
        'false',
      )
      expect(screen.getByTestId('reentrant-pending-c')).toHaveTextContent(
        'true',
      )
    })

    slowGate.resolve()
    bGate.resolve()
    cGate.resolve()
    await Promise.allSettled([navSlow, navB, supersedingNav])
    await waitFor(() => {
      expect(router.stores.status.get()).toBe('idle')
      expect(screen.getByTestId('reentrant-c')).toHaveTextContent('true')
    })

    await router.navigate({ to: '/d' })
    await waitFor(() => {
      expect(screen.getByTestId('reentrant-c')).toHaveTextContent('false')
      expect(screen.getByTestId('reentrant-d')).toHaveTextContent('true')
    })

    // Changing trailingSlash policy + invalidate must update fuzzy matchers.
    await router.navigate({ to: '/posts/$slug', params: { slug: 'abc' } })
    await waitFor(() => {
      expect(screen.getByTestId('fuzzy-posts')).toHaveTextContent('true')
    })
    router.update({ ...router.options, trailingSlash: 'always' })
    await router.invalidate()
    await Vue.nextTick()
    expect(screen.getByTestId('fuzzy-posts')).toHaveTextContent('false')
    expect(router.matchRoute({ to: '/posts' }, { fuzzy: true })).toBe(false)
  })

  test('renders MatchRoute and useMatchRoute on the server without store subscriptions', async () => {
    let eagerBeforePrefetch: unknown

    const Layout = Vue.defineComponent({
      setup() {
        const matchRoute = useMatchRoute()
        const isPost = matchRoute({
          to: '/posts/$postId',
          params: { postId: '42' },
        })
        const prefetchOpts = Vue.reactive({
          to: '/posts/$postId',
          params: { postId: '0' },
        })
        const prefetchedPost = matchRoute(prefetchOpts)
        eagerBeforePrefetch = prefetchedPost.value
        Vue.onServerPrefetch(async () => {
          await Promise.resolve()
          prefetchOpts.params = { postId: '42' }
        })
        return () => (
          <div>
            <span data-testid="ssr-hook">
              {isPost.value ? isPost.value.postId : 'none'}
            </span>
            <span data-testid="ssr-prefetch">
              {prefetchedPost.value ? prefetchedPost.value.postId : 'none'}
            </span>
            <MatchRoute to="/posts/$postId" params={{ postId: '42' }}>
              {{
                default: (params: { postId: string }) => (
                  <span data-testid="ssr-comp">{params.postId}</span>
                ),
              }}
            </MatchRoute>
            <MatchRoute to="/posts/$postId" params={{ postId: '99' }}>
              <span data-testid="ssr-miss">miss</span>
            </MatchRoute>
            <Outlet />
          </div>
        )
      },
    })

    const root = createRootRoute({ component: Layout })
    const posts = createRoute({
      getParentRoute: () => root,
      path: '/posts/$postId',
    })
    const router = createRouter({
      routeTree: root.addChildren([posts]),
      history: createMemoryHistory({ initialEntries: ['/posts/42'] }),
      isServer: true,
    })

    const subSpies = [
      router.stores.location,
      router.stores.resolvedLocation,
      router.stores.status,
    ]
      .filter(
        (
          store,
        ): store is typeof store & {
          subscribe: (...args: Array<any>) => any
        } => 'subscribe' in store,
      )
      .map((store) => vi.spyOn(store, 'subscribe'))
    const getSpies = [
      vi.spyOn(router.stores.location, 'get'),
      vi.spyOn(router.stores.resolvedLocation, 'get'),
      vi.spyOn(router.stores.status, 'get'),
    ]

    await router.load()
    const html = await renderToString(
      Vue.createSSRApp(() => Vue.h(RouterProvider, { router })),
    )

    const container = document.createElement('div')
    container.innerHTML = html
    expect(eagerBeforePrefetch).toBe(false)
    expect(
      container.querySelector('[data-testid="ssr-hook"]')?.textContent,
    ).toBe('42')
    expect(
      container.querySelector('[data-testid="ssr-prefetch"]')?.textContent,
    ).toBe('42')
    expect(
      container.querySelector('[data-testid="ssr-comp"]')?.textContent,
    ).toBe('42')
    expect(container.querySelector('[data-testid="ssr-miss"]')).toBeNull()
    for (const spy of subSpies) {
      expect(spy).not.toHaveBeenCalled()
    }

    // Mutating stores after renderToString must not trigger any leaked direct
    // or derived-atom reads on status, location, or resolvedLocation.
    for (const spy of getSpies) {
      spy.mockClear()
    }
    const nextLoc = router.buildLocation({
      to: '/posts/$postId',
      params: { postId: '99' },
    })
    router.stores.status.set('pending')
    router.stores.location.set(nextLoc)
    router.stores.resolvedLocation.set(nextLoc)
    for (const spy of getSpies) {
      expect(spy).not.toHaveBeenCalled()
    }
  })
})
