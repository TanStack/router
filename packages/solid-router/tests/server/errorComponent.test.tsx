import { JSDOM, VirtualConsole } from 'jsdom'
import { Suspense, onCleanup } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import {
  Await,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  createSerializationAdapter,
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

  it.each([
    ['string', false],
    ['string', true],
    ['stream', false],
    ['stream', true],
  ] as const)(
    'bubbles child loader error to ancestor errorComponent on SSR and serializes it for hydration (mode=%s, lazy=%s)',
    async (mode, isLazy) => {
      const consoleWarn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined)
      const routeOnCatch = vi.fn()
      const defaultOnCatch = vi.fn()
      try {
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
          onCatch: routeOnCatch,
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

        const request = new Request('http://localhost/parent/child')
        const handler = createRequestHandler({
          request,
          createRouter: () =>
            createRouter({
              routeTree: rootRoute.addChildren([
                parentRoute.addChildren([childRoute]),
              ]),
              defaultOnCatch,
              isServer: true,
            }),
        })

        const response = await handler(({ router, responseHeaders }) => {
          const children = () => <RouterServer router={router} />
          return mode === 'stream'
            ? renderRouterToStream({
                request,
                router,
                responseHeaders,
                children,
              })
            : renderRouterToString({ router, responseHeaders, children })
        })

        expect(response.status).toBe(500)
        expect(routeOnCatch).not.toHaveBeenCalled()
        expect(defaultOnCatch).not.toHaveBeenCalled()
        expect(consoleWarn).not.toHaveBeenCalled()
        const html = await response.text()
        expect(html).toContain('Root Shell')
        expect(html).toContain('Route error:')
        expect(html).toContain('child ssr boom')
        expect(html).not.toContain('Parent Shell')
        expect(html).not.toContain('Child content')

        // Solid.ErrorBoundary must catch the bubbled error natively during SSR
        // and serialize it into Solid's `_$HY.r` map so client hydration enters
        // the fallback directly without rendering Parent Shell and mismatching.
        const dom = new JSDOM(html, {
          runScripts: 'dangerously',
          url: 'http://localhost/parent/child',
        })
        try {
          const serializedErrors = Object.values(
            (dom.window as any)._$HY?.r ?? {},
          )
          expect(serializedErrors).toContainEqual(
            expect.objectContaining({ message: 'child ssr boom' }),
          )
        } finally {
          dom.window.close()
        }
      } finally {
        consoleWarn.mockRestore()
      }
    },
  )

  it.each(['string', 'stream'] as const)(
    'safely serializes errors with function properties and strips server stacks/secrets during Solid SSR (%s)',
    async (mode) => {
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
        errorComponent: ({ error }) => (
          <div data-testid="error-component">Route error: {error.message}</div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          throw Object.assign(new Error('safe public message'), {
            dbPassword: 'super-secret-password',
            nonSerializableFn: () => 'nope',
            cause: { nestedSecret: 'also-secret', fn: () => {} },
          })
        },
        component: () => <div>Child content</div>,
      })

      const request = new Request('http://localhost/parent/child')
      const handler = createRequestHandler({
        request,
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({
              request,
              router,
              responseHeaders,
              children,
            })
          : renderRouterToString({ router, responseHeaders, children })
      })

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('Root Shell')
      expect(html).toContain('Route error:')
      expect(html).toContain('safe public message')
      expect(html).not.toContain('Parent Shell')
      expect(html).not.toContain('Seroval Error')
      expect(html).not.toContain('super-secret-password')
      expect(html).not.toContain('also-secret')
      expect(html).not.toContain('errorComponent.test.tsx')

      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/parent/child',
      })
      try {
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        const err = serializedErrors.find(
          (e) => e?.message === 'safe public message',
        )
        expect(err).toBeDefined()
        expect(err.dbPassword).toBeUndefined()
        expect(err.cause).toBeUndefined()
      } finally {
        dom.window.close()
      }
    },
  )

  it.each([
    ['string', 'loader failure', 'loader failure'],
    ['null', null, null],
    ['false', false, false],
    ['negative zero', -0, -0],
    ['bigint zero', 0n, 0n],
    ['NaN', NaN, NaN],
    ['undefined', undefined, undefined],
  ] as const)(
    'preserves normalized primitive cause (%s) in Solid SSR hydration payload',
    async (_, thrown, expectedCause) => {
      const rootRoute = createRootRoute({
        component: () => (
          <div>
            <Outlet />
          </div>
        ),
      })
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        loader: () => {
          throw thrown
        },
        component: () => <div>Index</div>,
        errorComponent: ({ error }) => (
          <div data-testid="error-component">
            {error.message}:{String(error.cause)}
          </div>
        ),
      })
      const handler = createRequestHandler({
        request: new Request('http://localhost/'),
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([indexRoute]),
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
      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/',
      })
      try {
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        const err = serializedErrors.find(
          (e) =>
            e &&
            typeof e.message === 'string' &&
            Object.prototype.hasOwnProperty.call(e, 'cause'),
        )
        expect(err).toBeDefined()
        expect(Object.is(err.cause, expectedCause)).toBe(true)
      } finally {
        dom.window.close()
      }
    },
  )

  it.each(['string', 'stream'] as const)(
    'preserves sanitized notFound() cause for render-time throws during Solid SSR (%s)',
    async (mode) => {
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
        errorComponent: ({ error }) => (
          <div data-testid="parent-error">Parent error: {error.message}</div>
        ),
        notFoundComponent: (props) => (
          <div data-testid="parent-nf">
            Parent Render NF: {String(props.data)}
          </div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        component: () => {
          throw notFound({
            data: 'missing-post',
            headers: { 'x-server-only': 'secret-header' },
          })
        },
      })

      const request = new Request('http://localhost/parent/child')
      const handler = createRequestHandler({
        request,
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({
              request,
              router,
              responseHeaders,
              children,
            })
          : renderRouterToString({ router, responseHeaders, children })
      })

      const html = await response.text()
      expect(html).toContain('Parent Shell')
      expect(html).toContain('Parent Render NF:')
      expect(html).toContain('missing-post')
      expect(html).not.toContain('Parent error:')
      expect(html).not.toContain('secret-header')
      expect(html).not.toContain('errorComponent.test.tsx')

      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/parent/child',
      })
      try {
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        const err = serializedErrors.find((e) => e?.cause?.isNotFound === true)
        expect(err).toBeDefined()
        expect(err.cause).toEqual({
          isNotFound: true,
          data: 'missing-post',
        })
      } finally {
        dom.window.close()
      }
    },
  )

  it.each(['string', 'stream'] as const)(
    'preserves non-Error thrown object cause in Solid SSR hydration payload (%s)',
    async (mode) => {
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
        errorComponent: ({ error }) => (
          <div data-testid="parent-error">
            Code: {(error.cause as { code?: string } | undefined)?.code}
          </div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          throw { code: 'FORBIDDEN', status: 403 }
        },
        component: () => <div>Child content</div>,
      })

      const request = new Request('http://localhost/parent/child')
      const handler = createRequestHandler({
        request,
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({
              request,
              router,
              responseHeaders,
              children,
            })
          : renderRouterToString({ router, responseHeaders, children })
      })

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('Root Shell')
      expect(html).toContain('Code:')
      expect(html).toContain('FORBIDDEN')
      expect(html).not.toContain('Parent Shell')

      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/parent/child',
      })
      try {
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        const err = serializedErrors.find((e) => e?.cause?.code === 'FORBIDDEN')
        expect(err).toBeDefined()
        expect(err.cause).toEqual({ code: 'FORBIDDEN', status: 403 })
      } finally {
        dom.window.close()
      }
    },
  )

  it.each([
    ['string', 'error-subclass'],
    ['stream', 'error-subclass'],
    ['string', 'non-error-class'],
    ['stream', 'non-error-class'],
  ] as const)(
    'does not emit uninitialized $_TSR.t references in Solid SSR hydration scripts for adapter-handled throws (mode=%s, kind=%s)',
    async (mode, kind) => {
      class CustomAppError extends Error {
        constructor(
          message: string,
          public code: string,
        ) {
          super(message)
        }
      }
      class CustomPayload {
        constructor(public code: string) {}
      }

      const serializationAdapters = [
        createSerializationAdapter({
          key: 'custom-app-error',
          test: (v): v is CustomAppError => v instanceof CustomAppError,
          toSerializable: (v) => ({ message: v.message, code: v.code }),
          fromSerializable: (v) => new CustomAppError(v.message, v.code),
        }),
        createSerializationAdapter({
          key: 'custom-payload',
          test: (v): v is CustomPayload => v instanceof CustomPayload,
          toSerializable: (v) => ({ code: v.code }),
          fromSerializable: (v) => new CustomPayload(v.code),
        }),
      ]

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
        errorComponent: ({ error }) => (
          <div data-testid="parent-error">Route error: {error.message}</div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          if (kind === 'error-subclass') {
            throw new CustomAppError('adapter error boom', 'E_ADAPTER')
          }
          throw new CustomPayload('E_PAYLOAD')
        },
        component: () => <div>Child content</div>,
      })

      const request = new Request('http://localhost/parent/child')
      const handler = createRequestHandler({
        request,
        createRouter: () => {
          const router = createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          })
          router.options.serializationAdapters = serializationAdapters
          return router
        },
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({
              request,
              router,
              responseHeaders,
              children,
            })
          : renderRouterToString({ router, responseHeaders, children })
      })

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('Root Shell')
      expect(html).toContain('Route error:')
      expect(html).not.toContain('Parent Shell')

      const scriptErrors: Array<unknown> = []
      const virtualConsole = new VirtualConsole()
      virtualConsole.on('jsdomError', (err) => {
        scriptErrors.push(err)
      })
      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/parent/child',
        virtualConsole,
      })
      try {
        expect(scriptErrors).toEqual([])
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        const expectedMessage =
          kind === 'error-subclass' ? 'adapter error boom' : 'Unknown error'
        expect(serializedErrors).toContainEqual(
          expect.objectContaining({ message: expectedMessage }),
        )
      } finally {
        dom.window.close()
      }
    },
  )

  it('does not crash when an adapter test assumes objects (e.g. `in` operator) on plain-object or notFound throws', async () => {
    const objectOnlyAdapter = createSerializationAdapter({
      key: 'object-only',
      // Matches the e2e `carAdapter` pattern that assumes seroval only passes objects.
      test: (v): v is { __type: 'car'; name: string } =>
        '__type' in (v as any) && (v as any).__type === 'car',
      toSerializable: (v) => v.name,
      fromSerializable: (name) => ({ __type: 'car' as const, name }),
    })

    for (const kind of ['plain-object', 'render-not-found'] as const) {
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
        errorComponent: ({ error }) => (
          <div data-testid="parent-error">
            Code: {(error.cause as { code?: string } | undefined)?.code}
          </div>
        ),
        notFoundComponent: (props) => (
          <div data-testid="parent-nf">NF: {String(props.data)}</div>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader:
          kind === 'plain-object'
            ? () => {
                throw { code: 'FORBIDDEN' }
              }
            : undefined,
        component: () => {
          if (kind === 'render-not-found') {
            throw notFound({ data: 'missing-post' })
          }
          return <div>Child</div>
        },
      })

      const handler = createRequestHandler({
        request: new Request('http://localhost/parent/child'),
        createRouter: () => {
          const router = createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          })
          router.options.serializationAdapters = [objectOnlyAdapter]
          return router
        },
      })

      const response = await handler(({ router, responseHeaders }) =>
        renderRouterToString({
          router,
          responseHeaders,
          children: () => <RouterServer router={router} />,
        }),
      )

      const html = await response.text()
      expect(html).not.toContain('Seroval Error')
      if (kind === 'plain-object') {
        expect(response.status).toBe(500)
        expect(html).toContain('Code:')
        expect(html).toContain('FORBIDDEN')
      } else {
        expect(html).toContain('NF:')
        expect(html).toContain('missing-post')
      }
    }
  })

  it('preserves user adapter serialization for Error subclasses inside streamed <Await> data', async () => {
    class DeferredAppError extends Error {
      constructor(
        message: string,
        public code: string,
      ) {
        super(message)
      }
    }

    const deferredErrorAdapter = createSerializationAdapter({
      key: 'deferred-app-error',
      test: (v): v is DeferredAppError => v instanceof DeferredAppError,
      toSerializable: (v) => ({ message: v.message, code: v.code }),
      fromSerializable: (v) => new DeferredAppError(v.message, v.code),
    })

    const rootRoute = createRootRoute({
      component: () => <Outlet />,
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      loader: () => ({
        deferred: Promise.resolve({
          result: new DeferredAppError('deferred boom', 'E_DEFERRED'),
        }),
      }),
      component: () => {
        const data = indexRoute.useLoaderData()
        return (
          <Suspense fallback={<span>pending</span>}>
            <Await promise={data().deferred}>
              {(resolved: { result: DeferredAppError }) => (
                <div data-testid="await-result">{resolved.result.code}</div>
              )}
            </Await>
          </Suspense>
        )
      },
    })

    const request = new Request('http://localhost/')
    const handler = createRequestHandler({
      request,
      createRouter: () => {
        const router = createRouter({
          routeTree: rootRoute.addChildren([indexRoute]),
          isServer: true,
        })
        router.options.serializationAdapters = [deferredErrorAdapter]
        return router
      },
    })

    const response = await handler(({ router, responseHeaders }) =>
      renderRouterToStream({
        request,
        router,
        responseHeaders,
        children: () => <RouterServer router={router} />,
      }),
    )

    const html = await response.text()
    expect(html).toContain('E_DEFERRED')
    // Solid's createResource script must use the user adapter rather than
    // flattening DeferredAppError via the boundary error plugin.
    const solidResourceScripts = [
      ...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),
    ]
      .map((match) => match[1]!)
      .filter((src) => src.includes('_$HY.r[') || src.includes('$R['))
    expect(
      solidResourceScripts.some((src) =>
        src.includes('$_TSR.t.get("deferred-app-error")'),
      ),
    ).toBe(true)
  })

  it('preserves DOMException class/name and custom Error.name in Solid SSR hydration payloads', async () => {
    for (const kind of ['dom-exception', 'type-error'] as const) {
      const rootRoute = createRootRoute({
        component: () => (
          <div>
            <Outlet />
          </div>
        ),
      })
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        loader: () => {
          if (kind === 'dom-exception') {
            throw new DOMException('request timed out', 'TimeoutError')
          }
          throw Object.assign(new TypeError('bad input type'), {
            secretField: 'do-not-leak',
          })
        },
        component: () => <div>Index</div>,
        errorComponent: ({ error }) => (
          <div data-testid="error-component">
            {error.name}:{error.message}
          </div>
        ),
      })

      const handler = createRequestHandler({
        request: new Request('http://localhost/'),
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([indexRoute]),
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
      expect(html).not.toContain('do-not-leak')
      expect(html).not.toContain('errorComponent.test.tsx')

      const dom = new JSDOM(html, {
        runScripts: 'dangerously',
        url: 'http://localhost/',
      })
      try {
        const hyMap: Record<string, any> = (dom.window as any)._$HY?.r ?? {}
        const serializedErrors = Object.values(hyMap)
        if (kind === 'dom-exception') {
          const err = serializedErrors.find(
            (e) => e?.message === 'request timed out',
          )
          expect(err).toBeDefined()
          expect(err).toBeInstanceOf(dom.window.DOMException)
          expect(err.name).toBe('TimeoutError')
        } else {
          const err = serializedErrors.find(
            (e) => e?.message === 'bad input type',
          )
          expect(err).toBeDefined()
          expect(err.name).toBe('TypeError')
          expect(err.secretField).toBeUndefined()
        }
      } finally {
        dom.window.close()
      }
    }
  })

  it.each(['string', 'stream'] as const)(
    'preserves the root document shell and Scripts during Solid SSR when no errorComponent is defined anywhere (%s)',
    async (mode) => {
      const rootRoute = createRootRoute({
        component: () => (
          <div data-testid="root-shell">
            <nav>Root Shell</nav>
            <Outlet />
          </div>
        ),
      })
      const parentRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/parent',
        component: () => (
          <main data-testid="parent-shell">
            Parent Shell
            <Outlet />
          </main>
        ),
      })
      const childRoute = createRoute({
        getParentRoute: () => parentRoute,
        path: '/child',
        loader: () => {
          throw new Error('uncaught child boom')
        },
        component: () => <div>Child content</div>,
      })

      const request = new Request('http://localhost/parent/child')
      const handler = createRequestHandler({
        request,
        createRouter: () =>
          createRouter({
            routeTree: rootRoute.addChildren([
              parentRoute.addChildren([childRoute]),
            ]),
            isServer: true,
          }),
      })

      const response = await handler(({ router, responseHeaders }) => {
        const children = () => <RouterServer router={router} />
        return mode === 'stream'
          ? renderRouterToStream({
              request,
              router,
              responseHeaders,
              children,
            })
          : renderRouterToString({ router, responseHeaders, children })
      })

      expect(response.status).toBe(500)
      const html = await response.text()
      expect(html).toContain('<html>')
      expect(html).toContain('Root Shell')
      expect(html).toContain('Parent Shell')
      expect(html).toContain('Something went wrong!')
      expect(html).toContain('uncaught child boom')
      expect(html).toContain('$_TSR')
      expect(html).not.toContain('Child content')
    },
  )

  it('renders default ErrorComponent when failing route sets errorComponent: false with no ancestor boundary', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <div data-testid="root-shell">
          Root Shell
          <Outlet />
        </div>
      ),
    })
    const childRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      errorComponent: false,
      loader: () => {
        throw new Error('opt-out child boom')
      },
      component: () => <div>Child content</div>,
    })

    const handler = createRequestHandler({
      request: new Request('http://localhost/child'),
      createRouter: () =>
        createRouter({
          routeTree: rootRoute.addChildren([childRoute]),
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
    expect(html).toContain('Something went wrong!')
    expect(html).toContain('opt-out child boom')
    expect(html).not.toContain('Child content')
  })

  it('does not add an extra SSR ErrorBoundary around ssr: data-only failing route when no ancestor has an errorComponent', async () => {
    const rootRoute = createRootRoute({
      component: () => (
        <div data-testid="root-shell">
          Root Shell
          <Outlet />
        </div>
      ),
    })
    const childRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/child',
      ssr: 'data-only',
      loader: () => {
        throw new Error('data-only no-boundary boom')
      },
      pendingComponent: () => <div>DataOnly Pending</div>,
      component: () => <div>Child content</div>,
    })

    const handler = createRequestHandler({
      request: new Request('http://localhost/child'),
      createRouter: () =>
        createRouter({
          routeTree: rootRoute.addChildren([childRoute]),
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
    expect(html).toContain('DataOnly Pending')
    expect(html).not.toContain('Something went wrong!')
    // Only the global MatchesInner ErrorBoundary marker should exist (1 pair),
    // not an extra route-level ErrorBoundary around the data-only pending UI.
    expect(html.match(/<!--!\$e/g)?.length ?? 0).toBe(1)
  })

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
