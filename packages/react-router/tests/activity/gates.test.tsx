import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  Navigate,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  notFound,
  redirect,
} from '../../src'
import { createActivityOutlet } from '../../src/activity'
import { count, perParam, pick, setup } from './fixture'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('gate 1: nested layout reuse', () => {
  test('/foo/bar -> /xyz -> /foo/asdf keeps /foo, keeps /bar hidden and mounts /asdf', async () => {
    const app = setup({ initial: '/foo/bar' })
    expect(await screen.findByText('bar#2')).toBeVisible()
    fireEvent.click(screen.getByText('foo-inc'))
    const fooNode = screen.getByText(/^foo#1 count=1/)

    await app.go('/xyz')
    expect(screen.getByText('xyz')).toBeVisible()
    expect(screen.getByText('bar#2')).not.toBeVisible()
    expect(fooNode).not.toBeVisible()

    const events = app.mark()
    await app.go('/foo/asdf')
    const ev = events()
    expect(screen.getByText('foo#1 count=1 at=/foo/asdf')).toBe(fooNode)
    expect(fooNode).toBeVisible()
    expect(screen.getByText('asdf#4')).toBeVisible()
    expect(screen.getByText('bar#2')).not.toBeVisible()
    expect(screen.getByText('xyz')).not.toBeVisible()
    expect(pick(ev, 'render', 'bar')).toEqual([])
    expect(pick(ev, 'layout', 'bar')).toEqual([])
    expect(pick(ev, 'effect', 'bar')).toEqual([])
    expect(pick(ev, 'layout', 'foo')).toEqual(['/foo/asdf'])
    expect(pick(ev, 'effect', 'foo')).toEqual(['/foo/asdf'])
  })
})

describe('gate 2: per-param isolation and search stability', () => {
  test('a param change updates the route view in place by default', async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/users/2')
    expect(screen.getByText(/id=2 data=2 count=1/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
  })

  test('a hidden view revealed for another param runs no stale effects', async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    const events = app.mark()
    await app.go('/users/2')
    expect(screen.getByText(/id=2 data=2 count=1/)).toBeVisible()
    expect(pick(events(), 'layout', 'user')).toEqual(['2'])
    expect(pick(events(), 'effect', 'user')).toEqual(['2'])
    expect(count(/^user#/)).toBe(1)
  })

  test('/users/1 -> /users/2 -> /users/1 keeps separate state with remountDeps', async () => {
    const app = setup({ initial: '/users/1', configure: perParam })
    expect(await screen.findByText(/^user#1 id=1/)).toBeVisible()
    fireEvent.click(screen.getByText('inc-1'))
    await app.go('/users/2')
    expect(screen.getByText(/id=2 data=2 count=0/)).toBeVisible()
    expect(screen.getByText('user#1 id=1 data=1 count=1')).not.toBeVisible()
    await app.go('/users/1')
    expect(screen.getByText('user#1 id=1 data=1 count=1')).toBeVisible()
    expect(screen.getByText(/id=2 data=2 count=0/)).not.toBeVisible()
  })

  test('a search change keeps the slot and the focused input', async () => {
    const app = setup({ initial: '/users/1?q=a' })
    const input = await screen.findByLabelText('input-1')
    input.focus()
    await app.go('/users/1', { q: 'ab' })
    expect(screen.getByText('memo q=ab data=ab')).toBeVisible()
    expect(document.activeElement).toBe(input)
    expect(count(/^user#/)).toBe(1)
  })
})

describe('gate 3: recursive nested pinning', () => {
  test('a hidden layout keeps its hidden child consistent while the router moves on', async () => {
    const error = vi.spyOn(console, 'error')
    const app = setup({ initial: '/users/1/posts' })
    fireEvent.click(await screen.findByText('posts-inc-1'))
    await app.go('/xyz')
    const events = app.mark()
    await act(() =>
      app.router.invalidate({ filter: (m) => m.routeId === '/xyz' }),
    )
    await app.go('/foo/bar')
    await app.go('/')
    expect(pick(events(), 'render', 'user')).toEqual([])
    expect(pick(events(), 'render', 'posts')).toEqual([])
    await app.go('/users/1/posts')
    expect(screen.getByText('posts#3 id=1 count=1')).toBeVisible()
    expect(screen.getByText(/^user#1 id=1/)).toBeVisible()
    expect(error).not.toHaveBeenCalled()
  })
})

describe('gate 4: presented lane pinning', () => {
  test('a hidden subtree reads its settled lane and idle status', async () => {
    let release!: () => void
    const app = setup({
      initial: '/foo/bar',
      configure: (routes) => {
        routes.xyzRoute.update({
          loader: () => new Promise<void>((resolve) => (release = resolve)),
        })
      },
    })
    expect(await screen.findByText('bar#2')).toBeVisible()
    const lens = app.lenses.bar!
    const presented = app.router.stores.matches.get()
    const navigation = act(() => app.router.navigate({ to: '/xyz' }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    release()
    await navigation
    expect(screen.getByText('bar#2')).not.toBeVisible()
    expect(lens).not.toBe(app.router)
    expect(lens.stores.status.get()).toBe('idle')
    expect(lens.stores.location.get().pathname).toBe('/foo/bar')
    expect(lens.stores.resolvedLocation.get()!.pathname).toBe('/foo/bar')
    expect(lens.stores.matches.get()).toBe(presented)
    expect(lens.stores.getMatchStore('/foo/bar').get()).toBe(presented[2])
    expect(app.router.stores.location.get().pathname).toBe('/xyz')

    await app.go('/foo/bar')
    expect(lens.stores.location.get()).toBe(app.router.stores.location.get())
    expect(lens.stores.matches.get()).toBe(app.router.stores.matches.get())
  })

  test('slot routers read options updated by RouterProvider', async () => {
    const app = setup({ initial: '/foo/bar' })
    await screen.findByText('bar#2')
    const lens = app.lenses.bar!
    app.router.update({ ...app.router.options, defaultPreloadDelay: 7 })
    expect(lens.options.defaultPreloadDelay).toBe(7)
    expect(lens.options).toBe(lens.options)
  })
})

describe('gate 5: no stale effects on reveal', () => {
  test('search and loader data changed while hidden only reach effects fresh', async () => {
    const app = setup({ initial: '/users/1?q=a' })
    expect(await screen.findByText('memo q=a data=a')).toBeVisible()
    await app.go('/xyz')
    const events = app.mark()
    await app.go('/users/1', { q: 'b' })
    const ev = events()
    // React bug react/react#38474: the memoized consumer shows the fresh
    // values.
    expect(screen.getByText('memo q=b data=b')).toBeVisible()
    expect(pick(ev, 'layout', 'memo')).toEqual(['b|b'])
    expect(pick(ev, 'effect', 'memo')).toEqual(['b|b'])
    expect(pick(ev, 'cleanup', 'memo')).toEqual([])
    expect(pick(ev, 'layout', 'user')).toEqual(['1'])
  })
})

describe('gate 6: monotonic slot keys', () => {
  test('re-creating an evicted slot in one navigation mounts fresh state', async () => {
    const app = setup({ initial: '/users/1', cache: { restore: 'traverse' } })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBeVisible()
    expect(count(/^user#/)).toBe(1)
  })
})

describe('gate 7: dormant-ancestor eviction', () => {
  test('evicting a child under a hidden layout unmounts its DOM', async () => {
    const app = setup({ initial: '/foo/bar' })
    await screen.findByText('bar#2')
    await app.go('/foo/asdf')
    await app.go('/xyz')
    expect(screen.getByText('bar#2')).not.toBeVisible()
    await act(() =>
      app.router.invalidate({ filter: (m) => m.routeId === '/foo/bar' }),
    )
    expect(screen.queryByText('bar#2')).toBeNull()
    expect(screen.getByText(/^foo#1/)).not.toBeVisible()
    await app.go('/foo/asdf')
    expect(screen.getByText(/^asdf#/)).toBeVisible()
  })
})

describe('gate 8: security eviction', () => {
  test('clearCache drops hidden slots', async () => {
    const app = setup({ initial: '/users/1' })
    await screen.findByText(/^user#1/)
    await app.go('/foo/bar')
    await app.go('/xyz')
    act(() => app.router.clearCache())
    expect(count(/^(user|foo|bar)#/)).toBe(0)
  })

  test('clearCache blocks the slot that is still visible', async () => {
    const app = setup({ initial: '/users/1' })
    await screen.findByText(/^user#1/)
    act(() => app.router.clearCache())
    await app.go('/xyz')
    expect(count(/^user#/)).toBe(0)
  })

  test('an invalidate redirect drops the departing slot', async () => {
    const auth = { user: true }
    const app = setup({
      initial: '/users/1',
      configure: (routes) => {
        routes.usersRoute.update({
          beforeLoad: () => {
            if (!auth.user) {
              throw redirect({ to: '/xyz' })
            }
          },
        })
      },
    })
    await screen.findByText(/^user#1/)
    auth.user = false
    await act(() => app.router.invalidate())
    expect(screen.getByText('xyz')).toBeVisible()
    expect(count(/^user#/)).toBe(0)
  })

  test('a successful invalidate keeps caching the visible slot', async () => {
    const app = setup({ initial: '/users/1' })
    fireEvent.click(await screen.findByText('inc-1'))
    await act(() => app.router.invalidate())
    await app.go('/xyz')
    await app.go('/users/1')
    expect(screen.getByText('user#1 id=1 data=1 count=1')).toBeVisible()
  })
})

describe('gate 9: parent slot ownership', () => {
  test('per-param parents own separate child outlets', async () => {
    const app = setup({ initial: '/users/1/posts', configure: perParam })
    fireEvent.click(await screen.findByText('posts-inc-1'))
    await app.go('/users/2/posts')
    expect(screen.getByText(/^posts#\d+ id=2 count=0$/)).toBeVisible()
    await app.go('/users/1/posts')
    expect(screen.getByText('posts#3 id=1 count=1')).toBeVisible()
    expect(screen.getByText(/^posts#\d+ id=2 count=0$/)).not.toBeVisible()
  })
})

describe('gate 10: non-success and never-visible guards', () => {
  test('error and notFound slots are not cached', async () => {
    const fail = { error: false, notFound: false }
    const app = setup({
      initial: '/xyz',
      configure: (routes) => {
        routes.usersRoute.update({
          loader: ({ params }: any) => {
            if (fail.error) {
              throw new Error('boom')
            }
            if (fail.notFound) {
              throw notFound()
            }
            return { id: params.id, q: '' }
          },
          errorComponent: () => <div>user-error</div>,
          notFoundComponent: () => <div>user-not-found</div>,
        })
      },
    })
    await screen.findByText('xyz')
    fail.error = true
    await app.go('/users/1')
    expect(screen.getByText('user-error')).toBeVisible()
    await app.go('/xyz')
    expect(screen.queryByText('user-error')).toBeNull()
    fail.error = false
    fail.notFound = true
    await app.go('/users/2')
    expect(screen.getByText('user-not-found')).toBeVisible()
    await app.go('/xyz')
    expect(screen.queryByText('user-not-found')).toBeNull()
  })

  test.each([
    ['', undefined],
    [' with its own onCatch', () => {}],
  ])(
    'a render error caught by a route boundary%s is not cached',
    async (_, onCatch) => {
      const crash = { on: false }
      const app = setup({
        initial: '/xyz',
        configure: (routes) => {
          routes.barRoute.update({
            component: () => {
              if (crash.on) {
                throw new Error('render')
              }
              return <div>bar-ok</div>
            },
            errorComponent: () => <div>bar-error</div>,
            onCatch,
          })
        },
      })
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      await screen.findByText('xyz')
      crash.on = true
      await app.go('/foo/bar')
      expect(screen.getByText('bar-error')).toBeVisible()
      crash.on = false
      await app.go('/foo/asdf')
      expect(screen.queryByText('bar-error')).toBeNull()
      await app.go('/foo/bar')
      expect(screen.getByText('bar-ok')).toBeVisible()
    },
  )
})

describe('<Navigate> in a cached route', () => {
  test('redirects again when the route is revealed', async () => {
    const rootRoute = createRootRoute()
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({ getParentRoute: () => rootRoute, path: '/' }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/home',
          component: () => <p>home</p>,
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/redirect',
          component: () => <Navigate to="/home" />,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      outlet: createActivityOutlet(),
    })
    render(<RouterProvider router={router} />)
    for (let i = 0; i < 2; i++) {
      await act(() => router.navigate({ to: '/redirect' }))
      expect(await screen.findByText('home')).toBeVisible()
      expect(router.state.location.pathname).toBe('/home')
    }
  })
})
