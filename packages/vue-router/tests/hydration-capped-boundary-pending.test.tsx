import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/router-core'
import { hydrate as hydrateRouter } from '@tanstack/router-core/ssr/client'
import {
  NotFoundRoute,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
} from '../src'
import { dehydrateToBootstrap } from './ssr-test-utils'
import type { TsrSsrGlobal } from '@tanstack/router-core/ssr/client'
import type { AnyRouter, ErrorComponentProps } from '../src'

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
  vi.restoreAllMocks()
  window.$_TSR = undefined
  document.body.innerHTML = ''
})

describe('hydrating a server-capped boundary lane', () => {
  async function renderServer(makeRouter: (isServer: boolean) => AnyRouter) {
    const server = makeRouter(true)
    testCleanups.push(() => server.serverSsr?.cleanup())
    window.$_TSR = await dehydrateToBootstrap(server)
    const container = document.createElement('div')
    container.innerHTML = await renderToString(
      Vue.createSSRApp(() => <RouterProvider router={server} />),
    )
    async function hydrate() {
      // ScriptOnce removes itself before Vue hydrates.
      container.querySelector('script')?.remove()
      const router = makeRouter(false)
      await hydrateRouter(router)
      const warn = vi.spyOn(console, 'warn')
      const error = vi.spyOn(console, 'error')
      const app = Vue.createSSRApp(() => <RouterProvider router={router} />)
      app.mount(container)
      // ClientOnly switches slots on the next tick, after hydration.
      const adopted = container.firstElementChild
      testCleanups.push(() => app.unmount())
      await Vue.nextTick()
      expect([warn.mock.calls, error.mock.calls].flat(2).join(' ')).not.toMatch(
        /hydration|mismatch/i,
      )
      return adopted
    }
    return { container, hydrate }
  }

  test('a client-only route hydrates its lazy pending UI in place', async () => {
    const ready = createControlledPromise<void>()
    testCleanups.push(() => ready.resolve())
    const { container, hydrate } = await renderServer((isServer) => {
      const root = createRootRoute()
      const page = createRoute({
        getParentRoute: () => root,
        path: '/',
        ssr: false,
        loader: () => ready,
        pendingComponent: lazyRouteComponent(async () => ({
          default: () => <p>Loading account</p>,
        })),
      })
      return createRouter({
        routeTree: root.addChildren([page]),
        history: createMemoryHistory(),
        isServer,
      })
    })
    const pending = container.querySelector('p')
    expect(pending).toHaveTextContent('Loading account')
    expect(await hydrate()).toBe(pending)
    expect(container).toHaveTextContent('Loading account')
  })

  test.each([true, 'data-only'] as const)(
    'a lazy root handles a child error after the server renders ssr: %s',
    async (ssr) => {
      const { container, hydrate } = await renderServer((isServer) => {
        const root = createRootRoute({
          shellComponent: Vue.defineComponent(
            (_, { slots }) =>
              () =>
                Vue.h('main', [...slots.default!(), Vue.h('footer', 'End')]),
          ),
          errorComponent: lazyRouteComponent(async () => ({
            default: ({ error }: ErrorComponentProps) => <p>{String(error)}</p>,
          })),
        })
        const child = createRoute({
          getParentRoute: () => root,
          path: '/',
          ssr,
          errorComponent: false,
          pendingComponent: () => <p>Pending</p>,
          loader: () => {
            throw new Error('failed')
          },
        })
        return createRouter({
          routeTree: root.addChildren([child]),
          history: createMemoryHistory(),
          defaultErrorComponent: () => <p>Wrong owner</p>,
          defaultPendingMinMs: 0,
          scrollRestoration: true,
          isServer,
        })
      })
      const original = container.querySelector('main > p')
      expect(original).toHaveTextContent('Error: failed')
      expect(container.querySelectorAll('script')).toHaveLength(1)
      await hydrate()
      await vi.waitFor(() =>
        expect(container).toHaveTextContent('Error: failedEnd'),
      )
      expect(container.querySelector('main > p')).toBe(original)
    },
  )

  test('a rethrowing ancestor fallback reaches its parent once per render', async () => {
    const onCatch = vi.fn()
    const outerCatch = vi.fn()
    const fallback = vi.fn(({ error }: ErrorComponentProps): never => {
      throw error
    })
    const { container, hydrate } = await renderServer((isServer) => {
      const root = createRootRoute({
        errorComponent: () => <p>Outer</p>,
        onCatch: outerCatch,
      })
      const layout = createRoute({
        getParentRoute: () => root,
        path: 'layout',
        onCatch,
        errorComponent: fallback,
      })
      const child = createRoute({
        getParentRoute: () => layout,
        path: 'child',
        loader: () => {
          throw new Error('failed')
        },
      })
      return createRouter({
        routeTree: root.addChildren([layout.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/layout/child'] }),
        isServer,
      })
    })
    expect(onCatch).not.toHaveBeenCalled()
    expect(outerCatch).toHaveBeenCalledOnce()
    expect(fallback).toHaveBeenCalledOnce()
    await hydrate()
    expect(container).toHaveTextContent('Outer')
    expect(onCatch).not.toHaveBeenCalled()
    expect(outerCatch).toHaveBeenCalledTimes(2)
    expect(fallback).toHaveBeenCalledTimes(2)
  })

  test('an unhandled root failure hydrates the built-in view inside the shell', async () => {
    const { container, hydrate } = await renderServer((isServer) => {
      const root = createRootRoute({
        shellComponent: Vue.defineComponent(
          (_, { slots }) =>
            () =>
              Vue.h('main', slots.default!()),
        ),
        loader: () => {
          throw new Error('failed')
        },
      })
      return createRouter({
        routeTree: root,
        history: createMemoryHistory(),
        scrollRestoration: true,
        isServer,
      })
    })
    expect(container.firstChild).toBe(container.querySelector('main'))
    const button = container.querySelector('button')
    expect(button).toHaveTextContent('Hide Error')
    await hydrate()
    expect(container.querySelector('button')).toBe(button)
    expect(container.querySelector('main')).toHaveTextContent('failed')
  })

  test('a recorded 404 keeps the loaded layout and hydrates its outlet', async () => {
    const { container, hydrate } = await renderServer((isServer) => {
      const root = createRootRoute()
      const layout = createRoute({
        getParentRoute: () => root,
        path: 'layout',
        loader: () => 'Loaded',
        component: Vue.defineComponent({
          setup() {
            const data = layout.useLoaderData()
            return () => (
              <section>
                {data.value}
                <Outlet />
              </section>
            )
          },
        }),
        notFoundComponent: ({ data }) => <p>{String(data)}</p>,
      })
      const child = createRoute({
        getParentRoute: () => layout,
        path: 'child',
        loader: () => {
          throw notFound({ data: 'Missing' })
        },
      })
      return createRouter({
        routeTree: root.addChildren([layout.addChildren([child])]),
        history: createMemoryHistory({ initialEntries: ['/layout/child'] }),
        isServer,
      })
    })
    const original = container.querySelector('section > p')
    expect(original).toHaveTextContent('Missing')
    expect(container).toHaveTextContent('Loaded')
    await hydrate()
    expect(container.querySelector('section > p')).toBe(original)
  })

  test('a recorded root miss uses the configured default before the legacy route', async () => {
    const { container, hydrate } = await renderServer((isServer) => {
      const root = createRootRoute({
        beforeLoad: () => {
          throw notFound({ data: 'missing' })
        },
      })
      return createRouter({
        routeTree: root,
        history: createMemoryHistory(),
        isServer,
        notFoundRoute: new NotFoundRoute({
          getParentRoute: () => root,
          component: () => <p>Legacy</p>,
        }),
        defaultNotFoundComponent: ({ data }) => <p>Default: {String(data)}</p>,
      })
    })
    const original = container.querySelector('p')
    expect(original).toHaveTextContent('Default: missing')
    await hydrate()
    expect(container.querySelector('p')).toBe(original)
  })

  test.each([
    ['error', 'parent'],
    ['notFound', 'parent'],
    ['error', 'root'],
    ['notFound', 'root'],
  ] as const)(
    'keeps the server-rendered %s %s boundary visible through hydration',
    async (outcome, boundary) => {
      const childLoader = vi.fn(() => 'child data')
      const makeRouteTree = () => {
        const boundaryOptions = {
          beforeLoad: () => {
            throw outcome === 'notFound'
              ? notFound()
              : new Error('server route failure')
          },
          pendingComponent: () => (
            <div data-testid="boundary-pending">Boundary pending</div>
          ),
          errorComponent: () => (
            <div data-testid="boundary-error">Boundary error</div>
          ),
          notFoundComponent: () => (
            <div data-testid="boundary-not-found">Boundary not found</div>
          ),
        }
        const rootRoute = createRootRoute({
          component: Outlet,
          ...(boundary === 'root' ? boundaryOptions : {}),
        })
        const parentRoute = createRoute({
          getParentRoute: () => rootRoute,
          path: '/parent',
          component: Outlet,
          ...(boundary === 'parent' ? boundaryOptions : {}),
        })
        const childRoute = createRoute({
          getParentRoute: () => parentRoute,
          path: '/child',
          loader: childLoader,
          component: () => <div>Child</div>,
        })
        return rootRoute.addChildren([parentRoute.addChildren([childRoute])])
      }

      const serverRouter = createRouter({
        routeTree: makeRouteTree(),
        history: createMemoryHistory({
          initialEntries: ['/parent/child'],
        }),
      })
      serverRouter.isServer = true
      testCleanups.push(() => serverRouter.serverSsr?.cleanup())
      window.$_TSR = await dehydrateToBootstrap(serverRouter)

      const serverMatches = serverRouter.stores.matches.get()
      expect(serverMatches).toHaveLength(3)
      const serverBoundary = serverMatches[boundary === 'root' ? 0 : 1]!
      expect(serverBoundary.status).toBe(outcome)

      const serverApp = Vue.createSSRApp(
        Vue.defineComponent({
          setup: () => () => <RouterProvider router={serverRouter} />,
        }),
      )
      const serverHtml = await renderToString(serverApp)
      const expectedBoundary =
        outcome === 'notFound' ? 'Boundary not found' : 'Boundary error'
      expect(serverHtml).toContain(expectedBoundary)

      const clientRouter = createRouter({
        routeTree: makeRouteTree(),
        history: createMemoryHistory({
          initialEntries: ['/parent/child'],
        }),
      })

      await hydrateRouter(clientRouter)

      const container = document.createElement('div')
      container.innerHTML = serverHtml
      document.body.appendChild(container)
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const clientApp = Vue.createSSRApp(
        Vue.defineComponent({
          setup: () => () => <RouterProvider router={clientRouter} />,
        }),
      )
      let clientAppMounted = false
      testCleanups.push(() => {
        if (clientAppMounted) {
          clientApp.unmount()
        }
        container.remove()
      })

      clientApp.mount(container)
      clientAppMounted = true
      await Vue.nextTick()

      expect(container).toHaveTextContent(expectedBoundary)
      expect(container).not.toHaveTextContent('Boundary pending')
      expect(
        [consoleError.mock.calls, consoleWarn.mock.calls].flat(2).join(' '),
      ).not.toMatch(/hydration|mismatch/i)
      expect(childLoader).not.toHaveBeenCalled()
    },
  )
})
