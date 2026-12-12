import * as React from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { Link, retainByCount } from '../../src'
import { viewCachePrerender } from '../../src/viewCache'
import { count, pick, searchOnly, setup } from './fixture'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const preload = (
  app: ReturnType<typeof setup>,
  to: string,
  prerender?: boolean,
) => act(() => app.router.preloadRoute({ to, prerender } as any))

describe('viewCachePrerender', () => {
  test('renders a preloaded route hidden and promotes it in place', async () => {
    const error = vi.spyOn(console, 'error')
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
    })
    await screen.findByText('xyz')
    const events = app.mark()
    await preload(app, '/users/1')
    const node = screen.getByText(/id=1 data=1 count=0/)
    expect(node).not.toBeVisible()
    expect(pick(events(), 'effect', 'user')).toEqual([])
    expect(pick(events(), 'layout', 'user')).toEqual([])

    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=0/)).toBe(node)
    expect(node).toBeVisible()
    expect(pick(events(), 'effect', 'user')).toEqual(['1'])
    expect(pick(events(), 'layout', 'user')).toEqual(['1'])
    expect(error).not.toHaveBeenCalled()
  })

  test('promotes a prerender of other search with only fresh values', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
      configure: searchOnly,
    })
    await screen.findByText('xyz')
    await preload(app, '/users/1')
    const node = screen.getByText(/id=1 data=1 count=0/)
    expect(screen.getByText('memo q= data=')).not.toBeVisible()
    const events = app.mark()
    await app.go('/users/1', { q: 'b' })
    const ev = events()
    expect(screen.getByText(/id=1 data=1 count=0/)).toBe(node)
    // React bug react/react#38474: the memoized consumer shows the fresh
    // values.
    expect(screen.getByText('memo q=b data=')).toBeVisible()
    expect(count(/^user#/)).toBe(1)
    expect(pick(ev, 'layout', 'memo')).toEqual(['b|'])
    expect(pick(ev, 'effect', 'memo')).toEqual(['b|'])
    expect(pick(ev, 'cleanup', 'memo')).toEqual([])
    expect(pick(ev, 'effect', 'user')).toEqual(['1'])
  })

  test('a nested prerender of other search reveals every level fresh', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
      configure: searchOnly,
    })
    await screen.findByText('xyz')
    await preload(app, '/users/1/posts')
    const node = screen.getByText(/^posts#\d+ id=1 count=0$/)
    const events = app.mark()
    await app.go('/users/1/posts', { q: 'b' })
    const ev = events()
    expect(screen.getByText(/^posts#\d+ id=1 count=0$/)).toBe(node)
    expect(node).toBeVisible()
    expect(screen.getByText('memo q=b data=')).toBeVisible()
    expect(pick(ev, 'effect', 'memo')).toEqual(['b|'])
    expect(pick(ev, 'effect', 'posts')).toEqual(['1'])
  })

  test('prerenders below a visible layout', async () => {
    const app = setup({
      initial: '/foo/bar',
      cache: { prerender: viewCachePrerender() },
    })
    await screen.findByText(/^bar#/)
    await preload(app, '/foo/asdf')
    const node = screen.getByText(/^asdf#/)
    expect(node).not.toBeVisible()
    await app.go('/foo/asdf')
    expect(screen.getByText(/^asdf#/)).toBe(node)
    expect(node).toBeVisible()
  })

  test('prerenders below a hidden layout', async () => {
    const app = setup({
      initial: '/foo/bar',
      cache: { prerender: viewCachePrerender() },
    })
    await screen.findByText(/^bar#/)
    await app.go('/xyz')
    await preload(app, '/foo/asdf')
    const node = screen.getByText(/^asdf#/)
    expect(node).not.toBeVisible()
    await app.go('/foo/asdf')
    expect(screen.getByText(/^asdf#/)).toBe(node)
    expect(node).toBeVisible()
    expect(screen.getByText(/^foo#1 count=0 at=\/foo\/asdf$/)).toBeVisible()
  })

  test('prerenders a sibling below a layout that was only prerendered', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
    })
    await screen.findByText('xyz')
    await preload(app, '/foo/bar')
    await preload(app, '/foo/asdf')
    const node = screen.getByText(/^asdf#/)
    expect(node).not.toBeVisible()
    await app.go('/foo/asdf')
    expect(screen.getByText(/^asdf#/)).toBe(node)
    expect(node).toBeVisible()
    expect(count(/^foo#/)).toBe(1)
  })

  test('precedence: route false > call prerender > route true > default', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender({ mode: 'opt-in' }) },
      configure: (routes) => {
        routes.indexRoute.update({ viewCache: false })
        routes.fooRoute.update({ viewCache: { prerender: true } })
        routes.usersRoute.update({ viewCache: { prerender: false } })
      },
    })
    await screen.findByText('xyz')
    await preload(app, '/', true)
    expect(count(/^index$/)).toBe(0)
    await preload(app, '/users/1', true)
    expect(count(/^user#/)).toBe(0)
    await preload(app, '/foo/asdf', false)
    expect(count(/^asdf#/)).toBe(0)
    await preload(app, '/foo/bar')
    expect(count(/^foo#/)).toBe(1)
    await app.go('/foo/bar')
    // `/foo` is on screen, so only `/foo/asdf` decides.
    await preload(app, '/foo/asdf')
    expect(count(/^asdf#/)).toBe(0)
    await preload(app, '/foo/asdf', true)
    expect(count(/^asdf#/)).toBe(1)
    // `prerender: false` still keeps the view after a visit.
    await app.go('/users/1')
    await app.go('/xyz')
    expect(screen.getByText(/id=1 data=1/)).not.toBeVisible()
  })

  test("a 'fresh' preload prerenders beside a visited view", async () => {
    const app = setup({
      initial: '/users/1',
      cache: { prerender: viewCachePrerender() },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await preload(app, '/users/1')
    expect(count(/^user#/)).toBe(1)
    const fresh = () =>
      act(() =>
        app.router.preloadRoute({ to: '/users/1', viewCache: 'fresh' } as any),
      )
    await fresh()
    await fresh()
    const node = screen.getByText(/id=1 data=1 count=0/)
    expect(node).not.toBeVisible()
    expect(count(/^user#/)).toBe(2)
    await app.go('/users/1', undefined, { viewCache: 'fresh' })
    expect(screen.getByText(/id=1 data=1 count=0/)).toBe(node)
    expect(node).toBeVisible()
    await act(() => app.router.history.back())
    await act(() => app.router.history.back())
    expect(await screen.findByText(/id=1 data=1 count=1/)).toBeVisible()
  })

  test("a 'reuse' navigation reveals the visited view over a 'fresh' prerender", async () => {
    const app = setup({
      initial: '/users/1',
      cache: { prerender: viewCachePrerender() },
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    await act(() =>
      app.router.preloadRoute({ to: '/users/1', viewCache: 'fresh' } as any),
    )
    expect(count(/^user#/)).toBe(2)
    await app.go('/users/1')
    expect(screen.getByText(/id=1 data=1 count=1/)).toBeVisible()
  })

  test('a function can decide prerender per match', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender({ mode: 'opt-in' }) },
      configure: (routes) => {
        routes.usersRoute.update({
          viewCache: (match: any) => ({ prerender: match.params.id === '1' }),
        })
      },
    })
    await screen.findByText('xyz')
    await preload(app, '/users/2')
    expect(count(/^user#/)).toBe(0)
    await preload(app, '/users/1')
    expect(screen.getByText(/id=1 data=1/)).not.toBeVisible()
  })

  test('a layout on screen that vetoes prerendering does not block its children', async () => {
    const app = setup({
      initial: '/users/1',
      cache: { prerender: viewCachePrerender() },
      configure: (routes) => {
        routes.usersRoute.update({ viewCache: { prerender: false } })
      },
    })
    await screen.findByText(/id=1 data=1/)
    await preload(app, '/users/1/posts')
    const node = screen.getByText(/^posts#\d+ id=1 count=0$/)
    expect(node).not.toBeVisible()
    await app.go('/users/1/posts')
    expect(screen.getByText(/^posts#\d+ id=1 count=0$/)).toBe(node)
    expect(node).toBeVisible()
  })

  test('a nested route opting out blocks prerendering its parents', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
      configure: (routes) => {
        routes.barRoute.update({ viewCache: false })
        routes.asdfRoute.update({ viewCache: { prerender: false } })
      },
    })
    await screen.findByText('xyz')
    await preload(app, '/foo/bar')
    await preload(app, '/foo/asdf')
    expect(count(/^foo#/)).toBe(0)
    expect(count(/^(bar|asdf)#/)).toBe(0)
  })

  test('the default applies without a link or route preference', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender({ mode: 'opt-in' }) },
    })
    await screen.findByText('xyz')
    await preload(app, '/users/1')
    expect(count(/^user#/)).toBe(0)
  })

  test('a link prerender trigger prerenders on intent', async () => {
    setup({
      initial: '/',
      cache: { prerender: viewCachePrerender({ mode: 'opt-in' }) },
      router: {
        defaultPreload: { data: 'intent', prerender: 'intent' },
        defaultPreloadDelay: 0,
      },
    })
    await screen.findByText('index')
    await act(async () => {
      fireEvent.mouseEnter(screen.getByText('link-xyz'))
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(screen.getByText('xyz')).not.toBeVisible()
  })

  test("a link prerenders with its current 'viewCache'", async () => {
    const app = setup({
      initial: '/users/1',
      cache: { prerender: viewCachePrerender() },
      router: { defaultPreload: 'intent', defaultPreloadDelay: 0 },
      configure: (routes) =>
        routes.xyzRoute.update({
          component: function Xyz() {
            const [fresh, setFresh] = React.useState(false)
            return (
              <div>
                <button onClick={() => setFresh(true)}>make-fresh</button>
                <Link
                  to="/users/$id"
                  params={{ id: '1' }}
                  viewCache={fresh ? 'fresh' : 'reuse'}
                >
                  link-user-1
                </Link>
              </div>
            )
          },
        }),
    })
    fireEvent.click(await screen.findByText('inc-1'))
    await app.go('/xyz')
    fireEvent.click(screen.getByText('make-fresh'))
    await act(async () => {
      fireEvent.mouseEnter(screen.getByText('link-user-1'))
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    expect(count(/^user#/)).toBe(2)
  })

  test('skips failed preloads', async () => {
    const app = setup({
      initial: '/xyz',
      cache: { prerender: viewCachePrerender() },
      configure: (routes) => {
        routes.usersRoute.update({
          loader: () => {
            throw new Error('nope')
          },
        })
      },
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await screen.findByText('xyz')
    await preload(app, '/users/1')
    expect(count(/^user#/)).toBe(0)
  })

  test('maxPreloaded bounds prerendered trees', async () => {
    const app = setup({
      initial: '/xyz',
      cache: {
        prerender: viewCachePrerender(),
        evict: retainByCount({ maxVisited: Infinity, maxPreloaded: 1 }),
      },
    })
    await screen.findByText('xyz')
    await preload(app, '/users/1')
    await preload(app, '/users/2')
    expect(count(/id=1 data=1/)).toBe(0)
    expect(screen.getByText(/id=2 data=2/)).not.toBeVisible()
    await app.go('/users/2')
    expect(screen.getByText(/id=2 data=2/)).toBeVisible()
  })

  test('defers evicting a suspended prerender until it commits (React bug react/react#37965)', async () => {
    const error = vi.spyOn(console, 'error')
    let resolve!: () => void
    const gate = new Promise<void>((r) => (resolve = r))
    const app = setup({
      initial: '/foo/bar',
      cache: {
        prerender: viewCachePrerender(),
        evict: retainByCount({ maxVisited: Infinity, maxPreloaded: 1 }),
      },
      configure: (routes) => {
        routes.asdfRoute.update({
          component: function Asdf() {
            React.use(gate)
            return <div>asdf-ready</div>
          },
        })
      },
    })
    await screen.findByText(/^bar#/)
    await preload(app, '/foo/asdf')
    await preload(app, '/users/1')
    await act(async () => {
      resolve()
      await gate
    })
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(screen.queryByText('asdf-ready')).toBeNull()
    expect(screen.getByText(/id=1 data=1/)).not.toBeVisible()
    await app.go('/foo/asdf')
    expect(screen.getByText('asdf-ready')).toBeVisible()
    expect(error).not.toHaveBeenCalled()
  })

  test('defers removing a revealed prerender that never committed (React bug react/react#37965)', async () => {
    const error = vi.spyOn(console, 'error')
    let resolve!: () => void
    const gate = new Promise<void>((r) => (resolve = r))
    const app = setup({
      initial: '/foo/bar',
      cache: { prerender: viewCachePrerender() },
      configure: (routes) => {
        routes.asdfRoute.update({
          component: function Asdf() {
            React.use(gate)
            return <div>asdf-ready</div>
          },
        })
      },
    })
    await screen.findByText(/^bar#/)
    await preload(app, '/foo/asdf')
    await app.go('/foo/asdf')
    await app.go('/xyz')
    await act(async () => {
      resolve()
      await gate
    })
    await act(() => new Promise((r) => setTimeout(r, 0)))
    expect(screen.getByText('xyz')).toBeVisible()
    expect(screen.queryByText('asdf-ready')).toBeNull()
    expect(error).not.toHaveBeenCalled()
  })

  // A prerender commits as one unit, so a suspended nested level holds back
  // its top slot and keeps the whole tree from being deleted uncommitted.
  test.each([
    [
      'eviction',
      { evict: retainByCount({ maxVisited: Infinity, maxPreloaded: 1 }) },
      (app: ReturnType<typeof setup>) => preload(app, '/users/1'),
    ],
    [
      'clearCache()',
      {},
      (app: ReturnType<typeof setup>) => act(() => app.router.clearCache()),
    ],
  ] as const)(
    'defers removing a prerender with a suspended nested level on %s (React bug react/react#37965)',
    async (_, cache, leave) => {
      const error = vi.spyOn(console, 'error')
      let resolve!: () => void
      const gate = new Promise<void>((r) => (resolve = r))
      const app = setup({
        initial: '/xyz',
        cache: { prerender: viewCachePrerender(), ...cache },
        configure: (routes) => {
          routes.asdfRoute.update({
            component: function Asdf() {
              React.use(gate)
              return <div>asdf-ready</div>
            },
          })
        },
      })
      await screen.findByText('xyz')
      await preload(app, '/foo/asdf')
      await leave(app)
      await act(async () => {
        resolve()
        await gate
      })
      await act(() => new Promise((r) => setTimeout(r, 0)))
      expect(screen.getByText('xyz')).toBeVisible()
      expect(screen.queryByText('asdf-ready')).toBeNull()
      expect(error).not.toHaveBeenCalled()
    },
  )
})
