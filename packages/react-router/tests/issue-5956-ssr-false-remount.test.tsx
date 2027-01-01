import * as React from 'react'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { dehydrateSsrMatchId } from '../../router-core/src/ssr/ssr-match-id'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import type { TsrSsrGlobal } from '@tanstack/router-core/ssr/client'

afterEach(() => {
  cleanup()
  delete window.$_TSR
})

test.each([false, 'data-only'] as const)(
  'a page hydrated with ssr: %s stays mounted when its search changes',
  async (ssr) => {
    const mounted = vi.fn()
    const rootRoute = createRootRoute({ component: Outlet })
    // A Start client build removes the `ssr` option from its routes: only the
    // server's answer says how this page was rendered there.
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      validateSearch: (search: Record<string, unknown>) => ({
        page: Number(search.page ?? 1),
      }),
      loaderDeps: ({ search }) => ({ page: search.page }),
      loader: ({ deps }) => `Page ${deps.page}`,
      component: function Posts() {
        React.useEffect(() => {
          mounted()
        }, [])
        return <p>{postsRoute.useLoaderData()}</p>
      },
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/posts?page=1'] }),
      routeTree: rootRoute.addChildren([postsRoute]),
    })
    const [root, posts] = router.matchRoutes(router.state.location)
    window.$_TSR = {
      router: {
        manifest: undefined,
        matches: [
          {
            i: dehydrateSsrMatchId(root!.id),
            s: 'success',
            ssr: true,
            u: Date.now(),
          },
          // The server loads a data-only page but leaves its rendering, and
          // everything about a client-only page, to the browser.
          ssr
            ? {
                i: dehydrateSsrMatchId(posts!.id),
                s: 'success',
                ssr,
                l: 'Page 1',
                u: Date.now(),
              }
            : {
                i: dehydrateSsrMatchId(posts!.id),
                s: 'pending',
                ssr,
                u: Date.now(),
              },
        ],
      },
      h: vi.fn(),
      e: vi.fn(),
      c: vi.fn(),
      p: vi.fn(),
      buffer: [],
    } as TsrSsrGlobal

    await hydrate(router)
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Page 1')).toBeInTheDocument()

    await act(() => router.navigate({ to: '/posts', search: { page: 2 } }))
    expect(await screen.findByText('Page 2')).toBeInTheDocument()
    expect(mounted).toHaveBeenCalledTimes(1)
  },
)
