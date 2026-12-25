import * as React from 'react'
import { act, cleanup } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { dehydrateSsrMatchId } from '../../router-core/src/ssr/ssr-match-id'
import { hydrate } from '../src/ssr/client'
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useMatch,
} from '../src'
import type { TsrSsrGlobal } from '../src/ssr/client'

declare global {
  interface Window {
    $_TSR?: TsrSsrGlobal
  }
}

const testCleanups: Array<() => void | Promise<void>> = []

afterEach(async () => {
  while (testCleanups.length) {
    await testCleanups.pop()!()
  }
  cleanup()
  vi.restoreAllMocks()
  window.$_TSR = undefined
  document.body.innerHTML = ''
})

/**
 * A layout that stays mounted renders a summary of the active item in its own
 * Suspense boundary, outside its outlet. `hold` keeps that boundary dehydrated.
 */
async function hydrateLayoutWithItemSummary() {
  const gate: { held?: Promise<void> } = {}
  const summaryReads: Array<string> = []
  const freshReads: Array<string> = []
  const errors: Array<string> = []
  const pageCommitted = vi.fn()

  function ItemSummary({ useItemId }: { useItemId: () => string }) {
    const id = useItemId()
    if (typeof window !== 'undefined' && gate.held) {
      React.use(gate.held)
    }
    summaryReads.push(id)
    return <p data-testid="summary">{`Summary of item ${id}`}</p>
  }

  function FreshSibling({ useItemId }: { useItemId: () => string }) {
    const id = useItemId()
    freshReads.push(id)
    return <p data-testid="fresh">{`Fresh ${id}`}</p>
  }

  let showFresh: (show: boolean) => void = () => {}

  const makeRouteTree = () => {
    const rootRoute = createRootRoute({
      component: function Layout() {
        const activeId = useMatch({
          from: '/items/$id',
          shouldThrow: false,
          select: (match) => match.params.id,
        })
        const [fresh, setFresh] = React.useState(false)
        showFresh = setFresh
        const useItemId = () => itemRoute.useParams().id
        return (
          <>
            {/* The boundary stays when the item route leaves, so React hydrates
                it with its original children before it drops the summary. */}
            <React.Suspense fallback={<p>Loading summary</p>}>
              {activeId ? <ItemSummary useItemId={useItemId} /> : null}
            </React.Suspense>
            {fresh && activeId ? <FreshSibling useItemId={useItemId} /> : null}
            <Outlet />
          </>
        )
      },
    })
    const itemRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/items/$id',
      component: function Item() {
        React.useLayoutEffect(pageCommitted, [])
        return <p data-testid="page">Item page</p>
      },
    })
    const loginRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/login',
      component: () => <p data-testid="page">Login page</p>,
    })
    return rootRoute.addChildren([itemRoute, loginRoute])
  }

  const makeRouter = () =>
    createRouter({
      routeTree: makeRouteTree(),
      history: createMemoryHistory({ initialEntries: ['/items/1'] }),
    })

  const serverRouter = makeRouter()
  serverRouter.isServer = true
  await serverRouter.load()
  const serverHtml = renderToString(<RouterProvider router={serverRouter} />)
  expect(serverHtml).toContain('Summary of item 1')
  summaryReads.length = 0

  const router = makeRouter()
  window.$_TSR = {
    router: {
      manifest: { routes: {} },
      dehydratedData: {},
      matches: serverRouter.stores.matches.get().map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        u: match.updatedAt,
        s: match.status,
        l: match.loaderData,
        e: match.error,
        ssr: match.ssr,
      })),
    },
    h: vi.fn(),
    e: vi.fn(),
    c: vi.fn(),
    p: vi.fn(),
    buffer: [],
    initialized: false,
  }
  await hydrate(router)

  let release!: () => void
  gate.held = new Promise<void>((resolve) => {
    release = () => {
      gate.held = undefined
      resolve()
    }
  })

  const container = document.createElement('div')
  container.innerHTML = serverHtml
  document.body.appendChild(container)
  const summaryNode = container.querySelector('[data-testid="summary"]')

  const collect = (error: unknown) => {
    errors.push(String(error instanceof Error ? (error.cause ?? error) : error))
  }
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})

  await act(async () => {
    const root = hydrateRoot(container, <RouterProvider router={router} />, {
      onCaughtError: collect,
      onUncaughtError: collect,
      onRecoverableError: collect,
    })
    testCleanups.push(async () => {
      await act(() => root.unmount())
    })
    await Promise.resolve()
  })
  // The page itself is hydrated. Only the layout's summary is still held.
  expect(pageCommitted).toHaveBeenCalled()
  expect(summaryReads).toEqual([])
  expect(errors).toEqual([])

  const text = (id: string) =>
    container.querySelector(`[data-testid="${id}"]`)?.textContent

  return {
    router,
    errors,
    summaryReads,
    freshReads,
    summaryNode,
    text,
    container,
    release: () => act(async () => release()),
    showFresh: () => act(async () => showFresh(true)),
    go: (to: string) => act(() => router.navigate({ to })),
  }
}

describe('a reader in a layout that stays mounted', () => {
  // Known gap, on `main` and with `stores.departed`: see #8576.
  test.fails(
    'leaving the route it reads does not throw while its boundary is dehydrated',
    async () => {
      const app = await hydrateLayoutWithItemSummary()

      await app.go('/login')

      expect(app.errors).toEqual([])
      expect(app.text('page')).toBe('Login page')
      expect(app.text('summary')).toBeUndefined()
    },
  )

  test('leaving the route it reads does not throw once its boundary has hydrated', async () => {
    const app = await hydrateLayoutWithItemSummary()

    await app.release()
    expect(app.summaryReads).toEqual(['1'])
    await app.go('/login')

    expect(app.errors).toEqual([])
    expect(app.text('page')).toBe('Login page')
    expect(app.text('summary')).toBeUndefined()
  })

  // Known gap, on `main` and with `stores.departed`: see #8576.
  test.fails(
    'its first read agrees with the server HTML after two navigations to the same route',
    async () => {
      const app = await hydrateLayoutWithItemSummary()

      await app.go('/items/2')
      await app.go('/items/3')
      await app.release()

      expect(app.errors).toEqual([])
      expect(app.summaryReads[0]).toBe('1')
      expect(app.text('summary')).toBe('Summary of item 3')
      // It caught up in place: React kept the server-rendered node.
      expect(app.container.querySelector('[data-testid="summary"]')).toBe(
        app.summaryNode,
      )
    },
  )

  test('a fresh sibling reads only the live match while another reader is held', async () => {
    const app = await hydrateLayoutWithItemSummary()

    await app.go('/items/2')
    await app.go('/items/3')
    await app.showFresh()

    expect(app.text('fresh')).toBe('Fresh 3')
    expect(new Set(app.freshReads)).toEqual(new Set(['3']))
  })
})
