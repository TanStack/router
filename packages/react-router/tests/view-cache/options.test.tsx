import * as React from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryHistory } from '@tanstack/history'
import {
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
  retainByCount,
} from '../../src'
import {
  ViewCacheOutlet,
  createViewCacheOutlet,
  viewCachePrerender,
} from '../../src/viewCache'
import { count, searchOnly, setup } from './fixture'
import type { CacheEvictFn } from '@tanstack/router-core'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('revisit', () => {
  test("'reuse' reveals cached UI for pushes and traversals", async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText('user#1 id=1 data=1 count=1')).toBeVisible()
  })

  test("'fresh' mounts a new view on push and back/forward reveal each entry's own", async () => {
    const app = setup({ initial: '/users/1', cache: { revisit: 'fresh' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1')
    fireEvent.click(screen.getByRole('button', { name: 'inc-1' }))
    fireEvent.click(screen.getByRole('button', { name: 'inc-1' }))
    expect(screen.getByText(/id=1 data=1 count=2/)).toBeVisible()
    expect(count(/^user#/)).toBe(2)
    await act(() => app.router.history.back())
    expect(await screen.findByText('xyz')).toBeVisible()
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
    await act(() => app.router.history.go(2))
    expect(await screen.findByText(/id=1 data=1 count=2/)).toBeVisible()
    expect(count(/^user#/)).toBe(2)
  })

  test('back/forward jumps reveal a view at any entry it was shown at', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { revisit: 'fresh' },
      configure: searchOnly,
    })
    fireEvent.click(await screen.findByText('inc-1'))
    // The same view covers both entries.
    await app.go('/users/1', { q: 'x' })
    await app.go('/xyz')
    await app.go('/users/1')
    await app.go('/xyz')
    await act(() => app.router.history.go(-4))
    expect(await screen.findByText(/id=1 data=\d+ count=1/)).toBeVisible()
    await act(() => app.router.history.go(3))
    expect(await screen.findByText(/id=1 data=\d+ count=0/)).toBeVisible()
    await act(() => app.router.history.go(-2))
    expect(await screen.findByText(/id=1 data=\d+ count=1/)).toBeVisible()
    expect(count(/^user#/)).toBe(2)
  })

  test('replaced history entries are forgotten', async () => {
    const app = setup({ initial: '/users/1', configure: searchOnly })
    await screen.findByText('inc-1')
    for (let i = 0; i < 5; i++) {
      await app.go('/users/1', { q: String(i) }, { replace: true })
    }
    expect((app.router as any)._a.A.h.size).toBe(1)
  })

  test('back reveals the view of a masked entry', async () => {
    const app = setup({ initial: '/xyz', cache: { revisit: 'fresh' } })
    await screen.findByText('xyz')
    await app.go('/users/1', undefined, {
      mask: { to: '/xyz', search: { m: 1 } },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/foo/bar', undefined, {
      mask: { to: '/xyz', search: { m: 2 } },
    })
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=\d+ count=1/)).toBeVisible()
  })

  test.each([
    ['', undefined],
    [
      ' with a mounted <ViewCacheOutlet>',
      (routes: Record<string, any>) =>
        routes.xyzRoute.update({
          component: () => (
            <div>
              xyz
              <ViewCacheOutlet />
            </div>
          ),
        }),
    ],
  ])(
    'back/forward across several entries reveal the views of a nested layout tied to each%s',
    async (_, configure) => {
      const app = setup({
        initial: '/foo/bar',
        cache: { revisit: 'fresh' },
        configure,
      })
      fireEvent.click(await screen.findByText('foo-inc'))
      await app.go('/foo/asdf')
      await app.go('/xyz')
      await act(() => app.router.history.go(-2))
      expect(await screen.findByText('bar#2')).toBeVisible()
      expect(screen.getByText(/foo#1 count=1/)).toBeVisible()
      await act(() => app.router.history.go(1))
      expect(await screen.findByText('asdf#3')).toBeVisible()
      expect(screen.getByText(/foo#1 count=1/)).toBeVisible()
      expect(count(/^foo#/)).toBe(1)
      expect(count(/^bar#/)).toBe(1)
      expect(count(/^asdf#/)).toBe(1)
    },
  )

  test("a revalidation while a blocker waits keeps the navigation's 'fresh'", async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    // Resolving `false` lets the navigation through.
    let proceed!: (block: boolean) => void
    const unblock = app.router.history.block({
      blockerFn: () => new Promise<boolean>((resolve) => (proceed = resolve)),
      enableBeforeUnload: false,
    })
    let navigation!: Promise<void>
    act(() => {
      navigation = app.router.navigate({
        to: '/users/$id',
        params: { id: '1' },
        viewCache: 'fresh',
      } as any)
    })
    // Revalidates the current entry without dropping the hidden user view.
    await act(() =>
      app.router.invalidate({ filter: (match) => match.routeId === '/xyz' }),
    )
    unblock()
    await act(async () => {
      proceed(false)
      await navigation
    })
    expect(await screen.findByText(/id=1 data=\d+ count=0/)).toBeVisible()
    expect(count(/^user#/)).toBe(2)
  })

  test("a 'fresh' navigation keeps the older view, which 'reuse' reveals most recent first", async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1', undefined, { viewCache: 'fresh' })
    fireEvent.click(screen.getByRole('button', { name: 'inc-1' }))
    fireEvent.click(screen.getByRole('button', { name: 'inc-1' }))
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=2/)).toBeVisible()
    for (let i = 0; i < 4; i++) {
      await act(() => app.router.history.back())
    }
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
  })

  test("a 'reuse' navigation reveals the hidden view under a 'fresh' outlet", async () => {
    const app = setup({ initial: '/users/1', cache: { revisit: 'fresh' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1', undefined, { viewCache: 'reuse' })
    expect(screen.getByText(/id=1 data=1 count=1/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
  })

  test('a route revisit overrides the outlet revisit', async () => {
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.usersRoute.update({ viewCache: { revisit: 'fresh' } })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/foo/bar')
    fireEvent.click(screen.getByText('foo-inc'))
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
    await app.go('/foo/bar')
    expect(screen.getByText(/^foo#\d+ count=1/)).toBeVisible()
    await app.go('/users/1', undefined, { viewCache: 'reuse' })
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
  })

  test('a function can pick revisit per match', async () => {
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.usersRoute.update({
          viewCache: (match: any) => ({
            revisit: match.params.id === '1' ? 'fresh' : 'reuse',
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
    const app = setup({ initial: '/users/1', cache: { revisit: 'fresh' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
  })

  test("a superseded navigation's viewCache does not apply to the next one", async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await act(async () => {
      app.router.navigate({ to: '/users/2', viewCache: 'fresh' } as any)
      await app.router.navigate({ to: '/users/1' } as any)
    })
    expect(screen.getByText(/id=1 data=1 count=1/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
  })

  test.each([
    [
      '<Link>',
      {
        component: () => (
          <Link to="/users/$id" params={{ id: '1' }} viewCache="fresh">
            go
          </Link>
        ),
      },
    ],
    [
      '<Navigate>',
      {
        component: () => (
          <Navigate to="/users/$id" params={{ id: '1' }} viewCache="fresh" />
        ),
      },
    ],
    [
      'redirect()',
      {
        beforeLoad: () => {
          throw redirect({
            to: '/users/$id',
            params: { id: '1' },
            viewCache: 'fresh',
          })
        },
      },
    ],
  ])('%s carries viewCache', async (_, options) => {
    const error = vi.spyOn(console, 'error')
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.asdfRoute.update(options)
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/foo/asdf')
    const link = screen.queryByText('go')
    if (link) {
      fireEvent.click(link)
    }
    expect(await screen.findByText(/id=1 data=1 count=0/)).toBeVisible()
    expect(count(/id=1 data=1 count=1/)).toBe(1)
    expect(error).not.toHaveBeenCalled()
  })

  test("a redirect's own viewCache decides", async () => {
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.asdfRoute.update({
          beforeLoad: () => {
            throw redirect({ to: '/users/$id', params: { id: '1' } })
          },
        })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/foo/asdf', undefined, { viewCache: 'fresh' })
    expect(screen.getByText(/id=1 data=1 count=1/)).toBeVisible()
  })
})

describe('opting out', () => {
  test('route viewCache false, a predicate and defaultViewCache false', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { defaultViewCache: false },
      configure: (routes) => {
        routes.usersRoute.update({
          viewCache: (match: any) => match.params.id === '1',
        })
        routes.fooRoute.update({ viewCache: true })
      },
    })
    await screen.findByText(/^user#1/)
    await app.go('/users/2')
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(count(/id=1 data=1/)).toBe(1)
    expect(count(/id=2 data=2/)).toBe(0)
    expect(count(/^foo#/)).toBe(1)
    // /foo/bar inherits defaultViewCache: false
    expect(count(/^bar#/)).toBe(0)
  })

  test('the object form caches under defaultViewCache false', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { defaultViewCache: false },
      configure: (routes) => {
        routes.usersRoute.update({
          viewCache: (match: any) =>
            match.params.id === '1' && { revisit: 'fresh' },
        })
        routes.fooRoute.update({ viewCache: { prerender: false } })
      },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/users/2')
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(count(/id=1 data=1 count=1/)).toBe(1)
    expect(count(/id=2 data=2/)).toBe(0)
    expect(count(/^foo#/)).toBe(1)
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

  test('each hidden view of a match counts toward maxVisited', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { evict: retainByCount({ maxVisited: 3, maxPreloaded: 0 }) },
      configure: (routes) => {
        routes.usersRoute.update({ viewCache: { revisit: 'fresh' } })
      },
    })
    await screen.findByText(/^user#/)
    for (let i = 0; i < 3; i++) {
      await app.go('/xyz')
      await app.go('/users/1')
    }
    // The visible view and the two newest hidden ones, plus one hidden /xyz.
    expect(count(/^user#/)).toBe(3)
    expect(count(/^xyz$/)).toBe(1)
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
        routes.fooRoute.update({ viewCache: false })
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
        routes.fooRoute.update({ viewCache: false })
      },
    })
    await screen.findByText(/^user#1/)
    await app.go('/foo/bar')
    await app.go('/xyz')
    expect(screen.getByText(/^user#1/)).not.toBeVisible()
  })
})

describe('<ViewCacheOutlet />', () => {
  test('caches only the outlet it renders, with its own evict', async () => {
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const tabsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/tabs',
      component: () => (
        <ViewCacheOutlet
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
          <ViewCacheOutlet />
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
      routeTree: counterTree(() => <ViewCacheOutlet />),
      outlet: createViewCacheOutlet({ defaultViewCache: false }),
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
    ['the router-wide prerender', <ViewCacheOutlet />, true],
    [
      'its own prerender',
      <ViewCacheOutlet prerender={viewCachePrerender()} />,
      false,
    ],
  ] as const)('prerenders with %s', async (_, outlet, routerWide) => {
    const router = layoutApp(
      outlet,
      routerWide
        ? createViewCacheOutlet({ prerender: viewCachePrerender() })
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

  test('revisit and defaultViewCache override the router-wide outlet', async () => {
    let router = layoutApp(
      <ViewCacheOutlet revisit="fresh" />,
      createViewCacheOutlet(),
    )
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.history.back())
    expect(await screen.findByText('a=1')).toBeVisible()
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.navigate({ to: '/a' }))
    expect(screen.getByRole('button', { name: 'a=0' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'a=0' }))
    fireEvent.click(screen.getByRole('button', { name: 'a=1' }))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.navigate({ to: '/a', viewCache: 'reuse' }))
    expect(screen.getByRole('button', { name: 'a=2' })).toBeVisible()
    cleanup()

    router = layoutApp(
      <ViewCacheOutlet defaultViewCache={false} />,
      createViewCacheOutlet(),
    )
    fireEvent.click(await screen.findByText('a=0'))
    await act(() => router.navigate({ to: '/b' }))
    await act(() => router.history.back())
    expect(await screen.findByText('a=0')).toBeVisible()
  })

  test('prerender false turns the router-wide prerender off', async () => {
    const router = layoutApp(
      <ViewCacheOutlet prerender={false} />,
      createViewCacheOutlet({ prerender: viewCachePrerender() }),
    )
    await screen.findByText('a=0')
    await act(() => router.preloadRoute({ to: '/b' } as any))
    expect(screen.queryByText('b=0')).toBeNull()
  })

  test('scoped defaultViewCache only applies to the outlet level during prerender', async () => {
    const buildApp = (
      routerDefault: boolean,
      scopedDefault: boolean,
      aViewCache?: boolean,
    ) => {
      const rootRoute = createRootRoute({ component: () => <Outlet /> })
      const sec = createRoute({
        getParentRoute: () => rootRoute,
        path: '/sec',
        component: () => <ViewCacheOutlet defaultViewCache={scopedDefault} />,
      })
      const x = createRoute({
        getParentRoute: () => sec,
        path: 'x',
        component: () => <div>x</div>,
      })
      const a = createRoute({
        getParentRoute: () => sec,
        path: 'a',
        viewCache: aViewCache,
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
        outlet: createViewCacheOutlet({
          defaultViewCache: routerDefault,
          prerender: viewCachePrerender(),
        }),
        history: createMemoryHistory({ initialEntries: ['/sec/x'] }),
      })
      render(<RouterProvider router={router} />)
      return router
    }

    // Router-wide defaultViewCache is true; scoped defaultViewCache={false} on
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

    // Reverse: router-wide defaultViewCache is false; scoped defaultViewCache={true}
    // on /sec must not opt /sec/a/b into prerendering under the router-wide outlet.
    router = buildApp(false, true)
    await screen.findByText('x')
    await act(() => router.preloadRoute({ to: '/sec/a/b' } as any))
    expect(screen.queryByText('b-leaf')).toBeNull()
  })
})

describe('nested <ViewCacheOutlet />', () => {
  // `/sec` renders a `<ViewCacheOutlet />` around stateful children, under
  // either the router-wide outlet or a root `<ViewCacheOutlet />`. Both
  // prerender.
  const nestedApp = (
    routerWide: boolean,
    initial: string,
    gate?: Promise<void>,
    renders: Array<string> = [],
  ) => {
    const prerender = viewCachePrerender()
    const rootRoute = createRootRoute({
      component: () =>
        routerWide ? <Outlet /> : <ViewCacheOutlet prerender={prerender} />,
    })
    const section = createRoute({
      getParentRoute: () => rootRoute,
      path: '/sec',
      component: function Section() {
        if (gate) {
          React.use(gate)
        }
        return <ViewCacheOutlet prerender={prerender} />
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
      outlet: routerWide ? createViewCacheOutlet({ prerender }) : undefined,
      history: createMemoryHistory({ initialEntries: [initial] }),
    })
    render(<RouterProvider router={router} />)
    return router
  }

  test.each([
    ['the router-wide outlet', true],
    ['a root <ViewCacheOutlet />', false],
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
    ['a root <ViewCacheOutlet />', false],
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
    ['a root <ViewCacheOutlet />', false],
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
    outlet: createViewCacheOutlet(),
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
    outlet: createViewCacheOutlet(),
    history: createMemoryHistory({ initialEntries: ['/embed'] }),
  })
  render(<RouterProvider router={outer} />)
  expect(await screen.findByText('inner-index')).toBeVisible()
})
