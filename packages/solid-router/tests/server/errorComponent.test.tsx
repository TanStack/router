import { Suspense, onCleanup } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import {
  Await,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  rootRouteId,
} from '../../src'
import {
  RouterServer,
  createRequestHandler,
  renderRouterToStream,
  renderRouterToString,
} from '../../src/ssr/server'
import type { AnyRouter } from '@tanstack/router-core'

function createLazyErrorComponent() {
  return lazyRouteComponent(
    () =>
      Promise.resolve({
        ErrorComponent: ({ error }: { error: Error }) => (
          <div data-testid="error-component">Route error: {error.message}</div>
        ),
      }),
    'ErrorComponent',
  )
}

describe('errorComponent (server)', () => {
  it('cleans up components and router state after a synchronous string-render error', async () => {
    vi.useFakeTimers()
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    try {
      const rootRoute = createRootRoute()
      const handler = createRequestHandler({
        request: new Request('http://localhost/'),
        createRouter: () =>
          createRouter({ routeTree: rootRoute, isServer: true }),
      })
      let requestRouter: AnyRouter | undefined
      const componentCleanup = vi.fn()

      const response = await handler(({ router, responseHeaders }) => {
        requestRouter = router
        return renderRouterToString({
          router,
          responseHeaders,
          children: () => {
            onCleanup(componentCleanup)
            throw new Error('render boom')
          },
        })
      })

      expect(response.status).toBe(500)
      expect(requestRouter?.serverSsr).toBeUndefined()
      // Solid's synchronous renderer schedules disposal for the next task.
      await vi.runOnlyPendingTimersAsync()
      expect(componentCleanup).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      consoleError.mockRestore()
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it.each([
    ['Error', new Error('loader boom')],
    ['Error with cause', new Error('loader boom', { cause: false })],
    ['string', 'loader boom'],
    ['empty string', ''],
    ['false', false],
    ['zero', 0],
    ['negative zero', -0],
    ['bigint zero', 0n],
    ['null', null],
    ['undefined', undefined],
    ['NaN', NaN],
    ['object', { message: 'loader boom' }],
  ])(
    'normalizes a thrown %s for the SSR error component',
    async (_, thrown) => {
      const onError = vi.fn()
      let renderedError: Error | undefined
      const rootRoute = createRootRoute()

      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        loader: () => {
          throw thrown
        },
        component: () => <div>Index route</div>,
        onError,
        errorComponent: ({ error }) => {
          renderedError = error
          return (
            <div data-testid="error-component">
              Route error: {error.message}
            </div>
          )
        },
      })

      const routeTree = rootRoute.addChildren([indexRoute])
      const handler = createRequestHandler({
        request: new Request('http://localhost/'),
        createRouter: () => createRouter({ routeTree, isServer: true }),
      })

      const response = await handler(async ({ router, responseHeaders }) => {
        const result = await renderRouterToString({
          router,
          responseHeaders,
          children: () => <RouterServer router={router} />,
        })
        const match = router.stores.matches
          .get()
          .find((match) => match.routeId === indexRoute.id)
        expect(match?.status).toBe('error')
        expect(match?.error).toBe(thrown)
        return result
      })

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('data-testid="error-component"')
      expect(renderedError).toBeInstanceOf(Error)
      if (thrown instanceof Error) {
        expect(renderedError).toBe(thrown)
      } else {
        expect(renderedError?.message).toBe(
          typeof thrown === 'string' ? thrown : 'Unknown error',
        )
        expect(renderedError?.cause).toBe(thrown)
      }
      expect(onError).toHaveBeenCalledWith(thrown)
      expect(html).not.toContain('Index route')
    },
  )

  it.each(['string', 'stream'] as const)(
    'handles a lazy error component during %s rendering',
    async (mode) => {
      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: () => {
          throw new Error('render boom')
        },
        errorComponent: createLazyErrorComponent(),
      })
      const routeTree = rootRoute.addChildren([indexRoute])
      const request = new Request('http://localhost/')
      const handler = createRequestHandler({
        request,
        createRouter: () => createRouter({ routeTree, isServer: true }),
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({ request, router, responseHeaders, children })
          : renderRouterToString({ router, responseHeaders, children })
      })
      const html = await response.text()

      if (mode === 'stream') {
        expect(html).toContain('data-testid="error-component"')
        expect(html).toContain('render boom')
      } else {
        // The error boundary's Suspense fallback is blank during string rendering.
        expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
        expect(html).not.toContain('data-testid="error-component"')
      }
    },
  )

  it('renders the route error component when a streamed Await rejects', async () => {
    let rejectDeferred!: (error: Error) => void
    const deferred = new Promise<string>((_resolve, reject) => {
      rejectDeferred = reject
    })
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      loader: () => ({ deferred }),
      component: () => {
        const data = indexRoute.useLoaderData()
        return (
          <Suspense fallback={<span>pending</span>}>
            <Await promise={data().deferred}>
              {() => <span>resolved</span>}
            </Await>
          </Suspense>
        )
      },
      errorComponent: createLazyErrorComponent(),
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const request = new Request('http://localhost/')
    const handler = createRequestHandler({
      request,
      createRouter: () => createRouter({ routeTree, isServer: true }),
    })
    const response = await handler(({ router, responseHeaders }) =>
      renderRouterToStream({
        request,
        router,
        responseHeaders,
        children: () => <RouterServer router={router} />,
      }),
    )
    const htmlPromise = response.text()

    rejectDeferred(new Error('deferred boom'))
    const html = await htmlPromise

    expect(html).toContain('data-testid="error-component"')
    expect(html).toContain('deferred boom')
    expect(html).not.toContain('pending')
  })

  it.each([false, true])(
    'bubbles child loader error to ancestor errorComponent on SSR (lazy=%s)',
    async (isLazy) => {
      const rootRoute = createRootRoute({
        component: () => (
          <div data-testid="root-shell">
            Root Shell
            <Outlet />
          </div>
        ),
      })
      const parentRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        component: () => (
          <div data-testid="parent-shell">
            Parent Shell
            <Outlet />
          </div>
        ),
        errorComponent: isLazy
          ? createLazyErrorComponent()
          : ({ error }) => (
              <div data-testid="error-component">
                Route error: {error.message}
              </div>
            ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          throw new Error('child ssr boom')
        },
        component: () => <div>Child content</div>,
      })

      const handler = createRequestHandler({
        request: new Request('http://localhost/parent/child'),
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) =>
        renderRouterToString({
          router,
          responseHeaders,
          children: () => <RouterServer router={router} />,
        }),
      )

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('Root Shell')
      expect(html).toContain('Route error:')
      expect(html).toContain('child ssr boom')
      expect(html).not.toContain('Parent Shell')
      expect(html).not.toContain('Child content')
    },
  )

  it('untargeted child notFound keeps parent mounted on SSR while explicit routeId replaces parent', async () => {
    for (const mode of ['bare', 'parent', 'root'] as const) {
      const rootRoute = createRootRoute({
        component: () => (
          <div>
            Root Shell
            <Outlet />
          </div>
        ),
        notFoundComponent: () => <div>Root SSR NF</div>,
      })
      const parentRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        loader: () => ({ label: 'parent-ready' }),
        component: () => {
          const data = parentRoute.useLoaderData()
          return (
            <div>
              Parent Shell ({data().label})
              <Outlet />
            </div>
          )
        },
        notFoundComponent: () => <div>Parent SSR NF</div>,
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          if (mode === 'parent') {
            throw notFound({ routeId: parentRoute.id })
          }
          if (mode === 'root') {
            throw notFound({ routeId: rootRouteId })
          }
          throw notFound()
        },
        component: () => <div>Child content</div>,
      })

      const handler = createRequestHandler({
        request: new Request('http://localhost/parent/child'),
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) =>
        renderRouterToString({
          router,
          responseHeaders,
          children: () => <RouterServer router={router} />,
        }),
      )

      expect(response.status).toBe(404)
      const html = (await response.text()).replace(/<!--[\s\S]*?-->/g, '')
      if (mode === 'bare') {
        expect(html).toContain('Parent Shell (parent-ready)')
        expect(html).toContain('Parent SSR NF')
      } else if (mode === 'parent') {
        expect(html).toContain('Root Shell')
        expect(html).not.toContain('Parent Shell')
        expect(html).toContain('Parent SSR NF')
      } else {
        expect(html).toContain('Root Shell')
        expect(html).not.toContain('Parent Shell')
        expect(html).toContain('Root SSR NF')
      }
    }
  })

  it('SSR keeps parent shell mounted when child error has ssr: data-only', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <div>
          Root Shell
          <Outlet />
        </div>
      ),
    })
    const parentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/parent',
      component: () => (
        <div>
          Parent Shell
          <Outlet />
        </div>
      ),
      errorComponent: ({ error }) => <div>Parent error: {error.message}</div>,
    })
    const childRoute = createRoute({
      getParentRoute: () => parentRoute,
      path: '/child',
      ssr: 'data-only',
      loader: () => {
        throw new Error('data-only child boom')
      },
      pendingComponent: () => <div>Child Pending</div>,
      component: () => <div>Child content</div>,
    })

    const handler = createRequestHandler({
      request: new Request('http://localhost/parent/child'),
      createRouter: () =>
        createRouter({
          routeTree: rootRoute.addChildren([
            parentRoute.addChildren([childRoute]),
          ]),
          isServer: true,
        }),
    })

    const response = await handler(({ router, responseHeaders }) =>
      renderRouterToString({
        router,
        responseHeaders,
        children: () => <RouterServer router={router} />,
      }),
    )

    expect(response.status).toBe(500)
    const html = (await response.text()).replace(/<!--[\s\S]*?-->/g, '')
    expect(html).toContain('Parent Shell')
    expect(html).toContain('Child Pending')
    expect(html).not.toContain('Parent error:')
  })

  it.each([
    { childErrorComponent: undefined, expectDefault: true },
    { childErrorComponent: false as const, expectDefault: false },
  ])(
    'SSR respects defaultErrorComponent and child errorComponent=$childErrorComponent',
    async ({ childErrorComponent, expectDefault }) => {
      const rootRoute = createRootRoute({
        component: () => (
          <div>
            Root Shell
            <Outlet />
          </div>
        ),
      })
      const parentRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        component: () => (
          <div>
            Parent Shell
            <Outlet />
          </div>
        ),
        errorComponent: ({ error }) => <div>Parent error: {error.message}</div>,
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        errorComponent: childErrorComponent as any,
        loader: () => {
          throw new Error('solid default-error boom')
        },
        component: () => <div>Child content</div>,
      })

      const handler = createRequestHandler({
        request: new Request('http://localhost/parent/child'),
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            defaultErrorComponent: ({ error }) => (
              <div>Default error: {error.message}</div>
            ),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) =>
        renderRouterToString({
          router,
          responseHeaders,
          children: () => <RouterServer router={router} />,
        }),
      )

      expect(response.status).toBe(500)
      const html = (await response.text()).replace(/<!--[\s\S]*?-->/g, '')
      if (expectDefault) {
        expect(html).toContain('Parent Shell')
        expect(html).toContain('Default error: solid default-error boom')
        expect(html).not.toContain('Parent error:')
      } else {
        expect(html).toContain('Root Shell')
        expect(html).toContain('Parent error: solid default-error boom')
        expect(html).not.toContain('Parent Shell')
        expect(html).not.toContain('Default error:')
      }
    },
  )
})
