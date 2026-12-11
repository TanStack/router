import * as React from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryHistory } from '@tanstack/history'
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  retainByCount,
} from '../../src'
import {
  ActivityOutlet,
  activityPrerender,
  createActivityOutlet,
} from '../../src/activity'
import { count, setup } from './fixture'
import type { CacheEvictFn } from '@tanstack/router-core'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('restore', () => {
  test("'always' reveals cached UI for pushes and traversals", async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText('user#1 id=1 data=1 count=1')).toBeVisible()
  })

  test("'history' mounts fresh on push and reveals on back/forward", async () => {
    const app = setup({ initial: '/users/1', cache: { restore: 'history' } })
    await screen.findByText(/^user#1/)
    await app.go('/xyz')
    await app.go('/users/1')
    fireEvent.click(screen.getByText('inc-1'))
    expect(screen.getByText(/id=1 data=1 count=1/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
    await act(() => app.router.history.back())
    expect(await screen.findByText('xyz')).toBeVisible()
    await act(() => app.router.history.forward())
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
  })

  test("'history' never restores a view another history entry left behind", async () => {
    const app = setup({ initial: '/users/1', cache: { restore: 'history' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1')
    fireEvent.click(screen.getByText('inc-1'))
    fireEvent.click(screen.getByText('inc-1'))
    expect(screen.getByText(/id=1 data=1 count=2/)).toBeVisible()
    await act(() => app.router.history.back())
    expect(await screen.findByText('xyz')).toBeVisible()
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=1 count=0/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
  })

  test('a route restore overrides the outlet restore', async () => {
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.usersRoute.update({ activity: { restore: 'history' } })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/foo/bar')
    fireEvent.click(screen.getByText('foo-inc'))
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
    await app.go('/foo/bar')
    expect(screen.getByText(/^foo#\d+ count=1/)).toBeVisible()
  })

  test('a function can pick restore per match', async () => {
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.usersRoute.update({
          activity: (match: any) => ({
            restore: match.params.id === '1' ? 'history' : 'always',
          }),
        })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/users/2')
    fireEvent.click(screen.getByText('inc-2'))
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
    await app.go('/users/2')
    expect(screen.getByText(/id=2 data=2 count=1/)).toBeVisible()
  })

  test('a consumed traversal does not leak into the next push', async () => {
    const app = setup({ initial: '/users/1', cache: { restore: 'history' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
  })
})

describe('opting out', () => {
  test('route activity false, a predicate and defaultActivity false', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { defaultActivity: false },
      configure: (routes) => {
        routes.usersRoute.update({
          activity: (match: any) => match.params.id === '1',
        })
        routes.fooRoute.update({ activity: true })
      },
    })
    await screen.findByText(/^user#1/)
    await app.go('/users/2')
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(count(/id=1 data=1/)).toBe(1)
    expect(count(/id=2 data=2/)).toBe(0)
    expect(count(/^foo#/)).toBe(1)
    // /foo/bar inherits defaultActivity: false
    expect(count(/^bar#/)).toBe(0)
  })

  test('the object form uses defaultActivity unless enabled decides', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { defaultActivity: false },
      configure: (routes) => {
        routes.usersRoute.update({
          activity: (match: any) => ({
            enabled: match.params.id === '1',
            restore: 'history',
          }),
        })
        routes.fooRoute.update({ activity: { prerender: false } })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/users/2')
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(count(/id=1 data=1 count=1/)).toBe(1)
    expect(count(/id=2 data=2/)).toBe(0)
    expect(count(/^foo#/)).toBe(0)
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
  })
})

describe('evict', () => {
  test('maxVisited bounds hidden trees, newest first', async () => {
    const app = setup({
      initial: '/users/1',
      cache: {
        evict: retainByCount({ maxVisited: 2, maxPreloaded: Infinity }),
      },
    })
    await screen.findByText(/^user#1/)
    for (const to of ['/users/2', '/users/3', '/users/4', '/xyz']) {
      await app.go(to)
    }
    expect(count(/^user#/)).toBe(2)
    expect(screen.getByText(/id=4/)).not.toBeVisible()
    expect(screen.getByText(/id=3/)).not.toBeVisible()
  })

  test('a custom evict callback receives MRU-first top-level matches', async () => {
    const seen: Array<Array<string>> = []
    const evict: CacheEvictFn = (matches) => {
      seen.push(matches.map((m) => m.pathname))
      return matches.filter((m) => m.routeId === '/users/$id')
    }
    const app = setup({ initial: '/foo/bar', cache: { evict } })
    await screen.findByText(/^bar#/)
    await app.go('/users/1')
    await app.go('/xyz')
    expect(seen.at(-1)).toEqual(['/users/1', '/foo'])
    expect(count(/^user#/)).toBe(0)
    expect(count(/^bar#/)).toBe(1)
  })

  test('warns when evict returns a match it was not given', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const app = setup({
      initial: '/xyz',
      cache: { evict: (matches) => [{ ...matches[0]!, id: 'nope' }] },
    })
    await screen.findByText('xyz')
    await app.go('/users/1')
    expect(warn).toHaveBeenCalledWith(
      'evict returned "nope", a match it was not given.',
    )
    expect(count(/^xyz$/)).toBe(1)
  })

  // An uncacheable parent takes its children with it: none may stay pinned.
  test('a removed parent leaves no hidden children behind', async () => {
    const seen: Array<Array<string>> = []
    const evict: CacheEvictFn = (matches) => {
      seen.push(matches.map((m) => m.pathname))
      return []
    }
    const app = setup({
      initial: '/foo/bar',
      cache: { evict },
      configure: (routes) => {
        routes.fooRoute.update({ activity: false })
      },
    })
    await screen.findByText(/^bar#/)
    for (let i = 0; i < 3; i++) {
      await app.go('/xyz')
      await app.go('/foo/bar')
    }
    await app.go('/xyz')
    await act(() => app.router.clearCache())
    await app.go('/users/1')
    expect(seen.at(-1)).toEqual(['/xyz'])
  })

  test('a removed parent spends no evict budget', async () => {
    const app = setup({
      initial: '/users/1',
      cache: {
        evict: retainByCount({ maxVisited: 1, maxPreloaded: Infinity }),
      },
      configure: (routes) => {
        routes.fooRoute.update({ activity: false })
      },
    })
    await screen.findByText(/^user#1/)
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(screen.getByText(/^user#1/)).not.toBeVisible()
  })
})

describe('<ActivityOutlet />', () => {
  test('caches only the outlet it renders, with its own evict', async () => {
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const tabsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/tabs',
      component: () => (
        <ActivityOutlet
          evict={retainByCount({ maxVisited: 1, maxPreloaded: Infinity })}
        />
      ),
    })
    const tab = (name: string) =>
      createRoute({
        getParentRoute: () => tabsRoute,
        path: name,
        component: function Tab() {
          const [n, setN] = React.useState(0)
          return <button onClick={() => setN(n + 1)}>{`${name}=${n}`}</button>
        },
      })
    const other = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>other</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        tabsRoute.addChildren([tab('a'), tab('b'), tab('c')]),
        other,
      ]),
      history: createMemoryHistory({ initialEntries: ['/tabs/a'] }),
    })
    render(<RouterProvider router={router} />)
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/tabs/b' }))
    fireEvent.click(screen.getByText('b=0'))
    await act(() => router.navigate({ to: '/tabs/a' }))
    expect(screen.getByText('a=1')).toBeVisible()
    expect(screen.getByText('b=1')).not.toBeVisible()
    await act(() => router.navigate({ to: '/tabs/c' }))
    // maxVisited: 1 keeps only the newest hidden tab
    expect(screen.queryByText('b=1')).toBeNull()
    expect(screen.getByText('a=1')).not.toBeVisible()
    // the root outlet stays a plain outlet
    await act(() => router.navigate({ to: '/other' }))
    expect(screen.queryByText('a=1')).toBeNull()
  })

  const counterTree = (
    root: () => React.ReactNode,
    layoutComponent = () => <Outlet />,
  ) => {
    const rootRoute = createRootRoute({ component: root })
    const layout = createRoute({
      getParentRoute: () => rootRoute,
      id: 'layout',
      component: layoutComponent,
    })
    const page = (path: string) =>
      createRoute({
        getParentRoute: () => layout,
        path,
        component: function Page() {
          const [n, setN] = React.useState(0)
          return <button onClick={() => setN(n + 1)}>{`${path}=${n}`}</button>
        },
      })
    return rootRoute.addChildren([layout.addChildren([page('a'), page('b')])])
  }

  test('composes inside a custom router outlet', async () => {
    const router = createRouter({
      routeTree: counterTree(() => <Outlet />),
      outlet: () => (
        <section>
          <ActivityOutlet />
        </section>
      ),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    render(<RouterProvider router={router} />)
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.navigate({ to: '/a' }))
    expect(screen.getByText('a=1')).toBeVisible()
  })

  test('the router-wide outlet options apply even when it renders later', async () => {
    const router = createRouter({
      routeTree: counterTree(() => <ActivityOutlet />),
      outlet: createActivityOutlet({ defaultActivity: false }),
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    render(<RouterProvider router={router} />)
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.navigate({ to: '/a' }))
    expect(screen.getByText('a=0')).toBeVisible()
  })
  const layoutApp = (
    outlet: React.ReactElement,
    routerOutlet?: React.ComponentType,
  ) => {
    const router = createRouter({
      routeTree: counterTree(
        () => <Outlet />,
        () => outlet,
      ),
      outlet: routerOutlet,
      history: createMemoryHistory({ initialEntries: ['/a'] }),
    })
    render(<RouterProvider router={router} />)
    return router
  }

  test.each([
    ['the router-wide prerender', <ActivityOutlet />, true],
    [
      'its own prerender',
      <ActivityOutlet prerender={activityPrerender()} />,
      false,
    ],
  ] as const)('prerenders with %s', async (_, outlet, routerWide) => {
    const router = layoutApp(
      outlet,
      routerWide
        ? createActivityOutlet({ prerender: activityPrerender() })
        : undefined,
    )
    await screen.findByText('a=0')
    await act(() => router.preloadRoute({ to: '/b' } as any))
    const node = screen.getByText('b=0')
    expect(node).not.toBeVisible()
    await act(() => router.navigate({ to: '/b' } as any))
    expect(screen.getByText('b=0')).toBe(node)
    expect(node).toBeVisible()
  })

  test('restore and defaultActivity override the router-wide outlet', async () => {
    let router = layoutApp(
      <ActivityOutlet restore="history" />,
      createActivityOutlet(),
    )
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.history.back())
    expect(await screen.findByText('a=1')).toBeVisible()
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.navigate({ to: '/a' }))
    expect(screen.getByText('a=0')).toBeVisible()
    cleanup()

    router = layoutApp(
      <ActivityOutlet defaultActivity={false} />,
      createActivityOutlet(),
    )
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.history.back())
    expect(await screen.findByText('a=0')).toBeVisible()
  })

  test('prerender false turns the router-wide prerender off', async () => {
    const router = layoutApp(
      <ActivityOutlet prerender={false} />,
      createActivityOutlet({ prerender: activityPrerender() }),
    )
    await screen.findByText('a=0')
    await act(() => router.preloadRoute({ to: '/b' } as any))
    expect(screen.queryByText('b=0')).toBeNull()
  })

  test('scoped defaultActivity only applies to the outlet level during prerender', async () => {
    const buildApp = (
      routerDefault: boolean,
      scopedDefault: boolean,
      aActivity?: boolean,
    ) => {
      const rootRoute = createRootRoute({ component: () => <Outlet /> })
      const sec = createRoute({
        getParentRoute: () => rootRoute,
        path: '/sec',
        component: () => <ActivityOutlet defaultActivity={scopedDefault} />,
      })
      const x = createRoute({
        getParentRoute: () => sec,
        path: 'x',
        component: () => <div>x</div>,
      })
      const a = createRoute({
        getParentRoute: () => sec,
        path: 'a',
        activity: aActivity,
        component: () => <Outlet />,
      })
      const b = createRoute({
        getParentRoute: () => a,
        path: 'b',
        component: () => <div>b-leaf</div>,
      })
      const router = createRouter({
        routeTree: rootRoute.addChildren([
          sec.addChildren([x, a.addChildren([b])]),
        ]),
        outlet: createActivityOutlet({
          defaultActivity: routerDefault,
          prerender: activityPrerender(),
        }),
        history: createMemoryHistory({ initialEntries: ['/sec/x'] }),
      })
      render(<RouterProvider router={router} />)
      return router
    }

    // Router-wide defaultActivity is true; scoped defaultActivity={false} on
    // /sec must not veto /sec/a/b rendered by the router-wide outlet.
    let router = buildApp(true, false, true)
    await screen.findByText('x')
    await act(() => router.preloadRoute({ to: '/sec/a/b' } as any))
    const node = screen.getByText('b-leaf')
    expect(node).not.toBeVisible()
    await act(() => router.navigate({ to: '/sec/a/b' } as any))
    expect(screen.getByText('b-leaf')).toBe(node)
    expect(node).toBeVisible()
    cleanup()

    // Reverse: router-wide defaultActivity is false; scoped defaultActivity={true}
    // on /sec must not opt /sec/a/b into prerendering under the router-wide outlet.
    router = buildApp(false, true)
    await screen.findByText('x')
    await act(() => router.preloadRoute({ to: '/sec/a/b' } as any))
    expect(screen.queryByText('b-leaf')).toBeNull()
  })
})

describe('nested <ActivityOutlet />', () => {
  // `/sec` renders an `<ActivityOutlet />` around stateful children, under
  // either the router-wide outlet or a root `<ActivityOutlet />`. Both
  // prerender.
  const nestedApp = (
    routerWide: boolean,
    initial: string,
    gate?: Promise<void>,
    renders: Array<string> = [],
  ) => {
    const prerender = activityPrerender()
    const rootRoute = createRootRoute({
      component: () =>
        routerWide ? <Outlet /> : <ActivityOutlet prerender={prerender} />,
    })
    const section = createRoute({
      getParentRoute: () => rootRoute,
      path: '/sec',
      component: function Section() {
        if (gate) {
          React.use(gate)
        }
        return <ActivityOutlet prerender={prerender} />
      },
    })
    const page = (path: string) =>
      createRoute({
        getParentRoute: () => section,
        path,
        component: function Page() {
          const [n, setN] = React.useState(0)
          renders.push(path)
          return <button onClick={() => setN(n + 1)}>{`${path}=${n}`}</button>
        },
      })
    const other = createRoute({
      getParentRoute: () => rootRoute,
      path: '/other',
      component: () => <div>other</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        section.addChildren([page('a'), page('b')]),
        other,
      ]),
      outlet: routerWide ? createActivityOutlet({ prerender }) : undefined,
      history: createMemoryHistory({ initialEntries: [initial] }),
    })
    render(<RouterProvider router={router} />)
    return router
  }

  test.each([
    ['the router-wide outlet', true],
    ['a root <ActivityOutlet />', false],
  ])(
    'keeps the inner child mounted while hidden under %s',
    async (_, routerWide) => {
      const router = nestedApp(routerWide, '/sec/a')
      fireEvent.click(await screen.findByText('a=0'))
      const node = screen.getByText('a=1')
      await act(() => router.navigate({ to: '/other' } as any))
      expect(screen.getByText('other')).toBeVisible()
      expect(screen.getByText('a=1')).toBe(node)
      expect(node).not.toBeVisible()
      await act(() => router.navigate({ to: '/sec/a' } as any))
      expect(screen.getByText('a=1')).toBe(node)
      expect(node).toBeVisible()
    },
  )

  test.each([
    ['the router-wide outlet', true],
    ['a root <ActivityOutlet />', false],
  ])('prerenders the inner child under %s', async (_, routerWide) => {
    const router = nestedApp(routerWide, '/other')
    await screen.findByText('other')
    await act(() => router.preloadRoute({ to: '/sec/a' } as any))
    const node = screen.getByText('a=0')
    expect(node).not.toBeVisible()
    await act(() => router.navigate({ to: '/sec/a' } as any))
    expect(screen.getByText('a=0')).toBe(node)
    expect(node).toBeVisible()
  })

  test.each([
    ['the router-wide outlet', true],
    ['a root <ActivityOutlet />', false],
  ])(
    'prerenders a sibling into a prerendered section under %s',
    async (_, routerWide) => {
      const router = nestedApp(routerWide, '/other')
      await screen.findByText('other')
      await act(() => router.preloadRoute({ to: '/sec/a' } as any))
      await act(() => router.preloadRoute({ to: '/sec/b' } as any))
      const node = screen.getByText('b=0')
      expect(node).not.toBeVisible()
      await act(() => router.navigate({ to: '/sec/b' } as any))
      expect(screen.getByText('b=0')).toBe(node)
      expect(node).toBeVisible()
    },
  )

  // React bug react/react#37965: a slot removed before its first commit keeps
  // rendering until it commits, including the inner outlet's first child.
  test.each([
    ['visited', false],
    ['revealed prerender', true],
  ])(
    'renders and removes a %s section that suspended before it committed',
    async (_, prerendered) => {
      const error = vi.spyOn(console, 'error')
      let resolve!: () => void
      const gate = new Promise<void>((r) => (resolve = r))
      const renders: Array<string> = []
      const router = nestedApp(false, '/other', gate, renders)
      await screen.findByText('other')
      if (prerendered) {
        await act(() => router.preloadRoute({ to: '/sec/a' } as any))
      }
      await act(() => router.navigate({ to: '/sec/a' } as any))
      await act(() => router.navigate({ to: '/other' } as any))
      expect(renders).toEqual([])
      await act(async () => {
        resolve()
        await gate
      })
      await act(() => new Promise((r) => setTimeout(r, 0)))
      expect(renders).toContain('a')
      expect(screen.queryByText('a=0')).toBeNull()
      expect(screen.getByText('other')).toBeVisible()
      expect(error).not.toHaveBeenCalled()
    },
  )
})

test('a RouterProvider nested in a slot uses its own router', async () => {
  const innerRoot = createRootRoute({ component: () => <Outlet /> })
  const inner = createRouter({
    routeTree: innerRoot.addChildren([
      createRoute({
        getParentRoute: () => innerRoot,
        path: '/',
        component: () => <div>inner-index</div>,
      }),
    ]),
    outlet: createActivityOutlet(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const outerRoot = createRootRoute({ component: () => <Outlet /> })
  const outer = createRouter({
    routeTree: outerRoot.addChildren([
      createRoute({
        getParentRoute: () => outerRoot,
        path: '/embed',
        component: () => <RouterProvider router={inner} />,
      }),
    ]),
    outlet: createActivityOutlet(),
    history: createMemoryHistory({ initialEntries: ['/embed'] }),
  })
  render(<RouterProvider router={outer} />)
  expect(await screen.findByText('inner-index')).toBeVisible()
})
