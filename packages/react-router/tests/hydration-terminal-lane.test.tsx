import { useId } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { dehydrateSsrMatchId } from '../../router-core/src/ssr/ssr-match-id'
import {
  Outlet,
  RouterProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  useRouter,
} from '../src'
import { createRequestHandler, renderRouterToString } from '../src/ssr/server'
import { readServerDocument } from './utils'
import type { AnyRouteMatch, AnyRouter } from '@tanstack/router-core'
import type { TsrSsrGlobal } from '@tanstack/router-core/ssr/client'
import type { ErrorComponentProps } from '../src'

function bootstrap(
  matches: Array<{
    match: AnyRouteMatch
    status: AnyRouteMatch['status']
    ssr: AnyRouteMatch['ssr']
    data?: unknown
    error?: unknown
    notFound?: boolean
  }>,
): void {
  window.$_TSR = {
    router: {
      manifest: undefined,
      matches: matches.map(({ match, status, ssr, data, error, notFound }) => ({
        i: dehydrateSsrMatchId(match.id),
        l: data,
        e: error,
        s: status,
        ssr,
        u: Date.now(),
        ...(notFound ? { g: true } : {}),
      })),
    },
    h: vi.fn(),
    e: vi.fn(),
    c: vi.fn(),
    p: vi.fn(),
    buffer: [],
  } as TsrSsrGlobal
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  delete window.$_TSR
  delete (window as Window & { $R?: unknown }).$R
})

async function renderServer(router: AnyRouter, status: number) {
  const request = new Request(
    new URL(router.history.location.href, 'http://localhost'),
  )
  let response: Response
  vi.stubGlobal('window', undefined)
  try {
    response = await createRequestHandler({
      request,
      createRouter: () => router,
    })(({ responseHeaders }) =>
      renderRouterToString({
        router,
        responseHeaders,
        children: (
          <html>
            <body>
              <RouterProvider router={router} />
            </body>
          </html>
        ),
      }),
    )
  } finally {
    vi.unstubAllGlobals()
  }
  expect(response.status).toBe(status)
  const html = await response.text()
  if (router.options.scrollRestoration) {
    expect(html.match(/tsr-scroll-restoration-v1_3/g)).toHaveLength(1)
  }
  const container = document.createElement('div')
  container.innerHTML = readServerDocument(html).body.innerHTML
  return container
}

async function hydrateApp(container: HTMLElement, router: AnyRouter) {
  await hydrate(router)
  const onRecoverableError = vi.fn()
  render(<RouterProvider router={router} />, {
    container,
    hydrate: true,
    reactStrictMode: true,
    onRecoverableError,
  })
  expect(onRecoverableError).not.toHaveBeenCalled()
}

describe('hydration terminal lane', () => {
  test.each(['ancestor', 'default', 'parent default'])(
    'hydrates the lazy %s error UI and recovers on invalidation',
    async (owner) => {
      const onCatch = vi.fn()
      const loader = vi
        .fn(() => 'Recovered')
        .mockImplementationOnce(() => {
          throw new Error('loader failed')
        })
      let resetFailure!: () => void
      function Failure({ error, reset }: ErrorComponentProps) {
        resetFailure = reset
        const router = useRouter()
        const id = useId()
        return (
          <button onClick={() => router.invalidate()}>
            {id}: {String(error)}
          </button>
        )
      }
      function makeRouter(isServer: boolean) {
        const lazy = lazyRouteComponent(async () => ({ default: Failure }))
        const root = createRootRoute({
          shellComponent: ({ children }) => (
            <>
              {children}
              <Scripts />
            </>
          ),
          component: () => (
            <main>
              <Outlet />
            </main>
          ),
          errorComponent: owner === 'ancestor' ? lazy : undefined,
        })
        const child = createRoute({
          getParentRoute: () => root,
          path: '/',
          loader,
          component: () => <p>{child.useLoaderData()}</p>,
          errorComponent: owner === 'default' ? undefined : false,
        })
        return createRouter({
          routeTree: root.addChildren([child]),
          history: createMemoryHistory(),
          isServer,
          scrollRestoration: true,
          defaultErrorComponent: lazy,
          defaultOnCatch: onCatch,
        })
      }
      const container = await renderServer(makeRouter(true), 500)
      const button = container.querySelector('button')!
      expect(button).toHaveTextContent('loader failed')
      const layout = button.closest('main')
      expect(layout).not.toBeNull()
      expect(onCatch).not.toHaveBeenCalled()
      const client = makeRouter(false)
      await hydrateApp(container, client)
      expect(container.querySelector('button')).toBe(button)
      expect(onCatch).not.toHaveBeenCalled()
      const handler = client.state.matches[owner === 'default' ? 1 : 0]!
      expect(handler.status).toBe(owner === 'default' ? 'error' : 'success')
      expect(handler.error).toMatchObject({ message: 'loader failed' })
      await act(() => resetFailure())
      expect(loader).toHaveBeenCalledOnce()
      expect(container.querySelector('button')).toBe(button)
      fireEvent.click(button)
      await vi.waitFor(() => expect(container).toHaveTextContent('Recovered'))
      if (layout) {
        expect(container.querySelector('main')).toBe(layout)
      }
      expect(loader).toHaveBeenCalledTimes(2)
    },
  )

  test('hydrates the rendered layout when it is also the legacy fallback', async () => {
    function makeRouter(isServer: boolean) {
      const root = createRootRoute({
        component: () => (
          <>
            <Outlet />
            <Scripts />
          </>
        ),
      })
      const parent = createRoute({
        getParentRoute: () => root,
        path: 'parent',
        loader: () => 'layout',
        component: () => (
          <main>
            {parent.useLoaderData()}
            <Outlet />
          </main>
        ),
        notFoundComponent: () => <b>Missing</b>,
      })
      const child = createRoute({
        getParentRoute: () => parent,
        path: 'child',
        beforeLoad: () => {
          throw notFound()
        },
      })
      return createRouter({
        routeTree: root.addChildren([parent.addChildren([child])]),
        notFoundRoute: parent,
        history: createMemoryHistory({
          initialEntries: ['/parent/child/extra'],
        }),
        isServer,
      })
    }
    const container = await renderServer(makeRouter(true), 404)
    const layout = container.querySelector('main')
    expect(layout).toHaveTextContent('layout')
    expect(layout).toHaveTextContent('Missing')
    await hydrateApp(container, makeRouter(false))
    expect(container.querySelector('main')).toBe(layout)
  })

  test('keeps server data while loading only the missing client suffix', async () => {
    const parentLoader = vi.fn(() => 'client-parent')
    const childLoader = vi.fn(() => 'client-child')
    const rootRoute = createRootRoute({ component: Outlet })
    const parentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      loader: parentLoader,
      component: () => (
        <>
          <div>{parentRoute.useLoaderData()}</div>
          <Outlet />
        </>
      ),
    })
    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      ssr: false,
      loader: childLoader,
      component: () => <div>{childRoute.useLoaderData()}</div>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/parent/child'] }),
      routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    })
    const matches = router.matchRoutes(router.state.location)
    bootstrap([
      { match: matches[0]!, status: 'success', ssr: true },
      {
        match: matches[1]!,
        status: 'success',
        ssr: true,
        data: 'server-parent',
      },
      { match: matches[2]!, status: 'pending', ssr: false },
    ])

    await hydrate(router)
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('server-parent')).toBeInTheDocument()
    expect(await screen.findByText('client-child')).toBeInTheDocument()
    expect(screen.queryByText('client-parent')).not.toBeInTheDocument()
    expect(parentLoader).not.toHaveBeenCalled()
    expect(childLoader).toHaveBeenCalledTimes(1)
  })

  test('keeps a hydrated pending fallback through its minimum before a terminal result', async () => {
    const loader = vi.fn(() => ({ name: 'client' }))
    const rootRoute = createRootRoute({
      ssr: false,
      loader,
      component: () => (
        <>
          <div>{rootRoute.useLoaderData().name}</div>
          <Outlet />
        </>
      ),
      pendingMs: 0,
      pendingMinMs: 100,
      pendingComponent: () => <div role="status">Missing page pending</div>,
      notFoundComponent: () => <div>Missing page</div>,
    })
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/missing'] }),
      routeTree: rootRoute,
    })
    const matches = router.matchRoutes(router.state.location)
    expect(matches[0]?._notFound).toBe(true)
    bootstrap([
      {
        match: matches[0]!,
        status: 'pending',
        ssr: false,
        notFound: true,
      },
    ])

    await hydrate(router)
    vi.useFakeTimers()
    vi.setSystemTime(0)
    render(<RouterProvider router={router} />)
    expect(screen.getByRole('status')).toHaveTextContent('Missing page pending')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(99)
    })
    expect(screen.getByRole('status')).toHaveTextContent('Missing page pending')
    expect(screen.queryByText('Missing page')).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5)
    })
    expect(loader).toHaveBeenCalledOnce()
    expect(screen.getByText('client')).toBeInTheDocument()
    expect(screen.getByText('Missing page')).toBeInTheDocument()
  })
})
