import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { retainByCount } from '../../src'
import { viewCachePrerender } from '../../src/viewCache'
import { prng, setup } from './fixture'
import type { ViewCacheOptions } from '../../src/viewCache'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const paths = [
  '/',
  '/xyz',
  '/foo/bar',
  '/foo/asdf',
  '/users/1',
  '/users/2',
  '/users/3',
  '/users/1/posts',
  '/users/2/posts',
]

const shown = (e: Element | null): boolean =>
  !e || ((e as HTMLElement).style.display !== 'none' && shown(e.parentElement))

const leaves = () =>
  Array.from(document.querySelectorAll('div,span')).filter(
    (e) => e.children.length === 0,
  )

// [name, options, seed, max hidden trees]
const configs: Array<[string, ViewCacheOptions, number, number]> = [
  ['default', {}, 1, 7],
  [
    'small evict',
    { evict: retainByCount({ maxVisited: 2, maxPreloaded: 1 }) },
    2,
    3,
  ],
  [
    'fresh + prerender, mixed navigations',
    { revisit: 'fresh', prerender: viewCachePrerender() },
    3,
    7,
  ],
  [
    'prerender',
    {
      prerender: viewCachePrerender(),
      evict: retainByCount({ maxVisited: 3, maxPreloaded: Infinity }),
    },
    4,
    5,
  ],
]

test.each(configs)(
  'StrictMode fuzz (%s): 200 navigations, reveals, preloads and evictions',
  async (_, cache, seed, retained) => {
    const error = vi.spyOn(console, 'error')
    const warn = vi.spyOn(console, 'warn')
    const rand = prng(seed)
    const pickOne = <T,>(items: Array<T>) =>
      items[Math.floor(rand() * items.length)]!
    const app = setup({ cache, strict: true })
    await screen.findByText('index')
    let staleEffects = 0

    const settle = () =>
      act(async () => {
        do {
          await new Promise((resolve) => setTimeout(resolve, 0))
        } while (app.router.stores.status.get() !== 'idle')
      })

    for (let step = 0; step < 200; step++) {
      const events = app.mark()
      const r = rand()
      if (r < 0.6) {
        const to = pickOne(paths)
        await app.go(
          to,
          to.startsWith('/users') ? { q: pickOne(['', 'a', 'b']) } : undefined,
          cache.revisit && {
            viewCache: pickOne(['reuse', 'fresh', undefined]),
          },
        )
      } else if (r < 0.7) {
        act(() => app.router.history.back())
      } else if (r < 0.78) {
        act(() => app.router.history.forward())
      } else if (r < 0.88) {
        await act(() => app.router.preloadRoute({ to: pickOne(paths) } as any))
      } else if (r < 0.9) {
        act(() => app.router.clearCache())
      } else if (r < 0.92) {
        await act(() =>
          app.router.invalidate({ filter: (m) => m.routeId === '/foo/bar' }),
        )
      } else {
        const button = screen.queryAllByRole('button').find((b) => shown(b))
        if (button) {
          fireEvent.click(button)
        }
      }
      await settle()

      const location = app.router.stores.location.get()
      const path = location.pathname
      const q = (location.search as { q?: string }).q ?? ''
      const visible = leaves()
        .filter(shown)
        .map((e) => e.textContent)
      const id = /^\/users\/(\d)/.exec(path)?.[1]
      // Match-derived values reach effects only for the visible lane.
      staleEffects += events().filter(
        ([what, name, , detail]) =>
          (what === 'layout' || what === 'effect') &&
          ((name === 'user' && detail !== id) ||
            (name === 'posts' && detail !== id) ||
            (name === 'memo' && detail !== `${q}|${q}`)),
      ).length

      if (id) {
        expect(visible).toEqual([
          expect.stringMatching(
            new RegExp(`^user#\\d+ id=${id} data=${id} count=\\d+$`),
          ),
          `memo q=${q} data=${q}`,
          ...(path.endsWith('/posts')
            ? [
                expect.stringMatching(
                  new RegExp(`^posts#\\d+ id=${id} count=\\d+$`),
                ),
              ]
            : []),
        ])
      } else if (path.startsWith('/foo/')) {
        expect(visible).toEqual([
          expect.stringMatching(new RegExp(`^foo#\\d+ count=\\d+ at=${path}$`)),
          expect.stringMatching(new RegExp(`^${path.slice(5)}#\\d+$`)),
        ])
      } else {
        expect(visible).toEqual([path === '/' ? 'index' : 'xyz'])
      }
      // Hidden trees stay bounded: at most `retained` top-level trees, each
      // with at most a layout and two hidden children.
      expect(leaves().length).toBeLessThanOrEqual((retained + 1) * 4)
    }

    for (const e of app.log) {
      if (e[0] === 'user-data') {
        expect((e[3] as { id: string }).id).toBe(e[2])
      }
    }
    expect(staleEffects).toBe(0)

    act(() => app.router.clearCache())
    await app.go('/xyz')
    expect(leaves().map((e) => e.textContent)).toEqual(['xyz'])
    expect(error).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  },
  60_000,
)
