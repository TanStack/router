import { ErrorBoundary, Suspense, onCleanup } from 'solid-js'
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
import type {
  AnyRoute,
  AnyRouter,
  AnySerializationAdapter,
} from '@tanstack/router-core'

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

  async function render(
    mode: 'string' | 'stream',
    options: {
      routeTree: AnyRoute
      disableGlobalCatchBoundary?: boolean
      serializationAdapters?: Array<AnySerializationAdapter>
      defaultErrorComponent?: () => string
    },
  ) {
    const request = new Request('http://localhost/parent/child')
    const handler = createRequestHandler({
      request,
      createRouter: () => createRouter({ ...options, isServer: true }),
    })
    const response = await handler(({ router, responseHeaders }) => {
      const children = () => <RouterServer router={router} />
      return mode === 'stream'
        ? renderRouterToStream({ request, router, responseHeaders, children })
        : renderRouterToString({ router, responseHeaders, children })
    })
    return { status: response.status, html: await response.text() }
  }

  describe.each(['string', 'stream'] as const)('%s SSR', (mode) => {
    it('passes loader errors unchanged to application boundaries', async () => {
      const failure = Object.assign(new TypeError('invalid post'), {
        retry: () => {},
      })
      const caught = vi.fn((error: Error) => <p>{error.message}</p>)
      const root = createRootRoute({
        component: () => (
          <ErrorBoundary fallback={caught}>
            <Outlet />
          </ErrorBoundary>
        ),
        errorComponent: () => 'Wrong boundary',
      })
      const child = createRoute({
        getParentRoute: () => root,
        path: '/parent/child',
        loader: () => {
          throw failure
        },
      })
      const { html } = await render(mode, {
        routeTree: root.addChildren([child]),
      })
      expect(caught.mock.calls[0]?.[0]).toBe(failure)
      expect(html).toContain('invalid post')
      expect(html).not.toContain('Wrong boundary')
    })

    it.each([true, false])(
      'bubbles through a not-found boundary to an ancestor (lazy: %s)',
      async (lazy) => {
        const onCatch = vi.fn()
        const root = createRootRoute({
          component: () => (
            <main>
              Root Shell
              <Outlet />
            </main>
          ),
        })
        const parent = createRoute({
          getParentRoute: () => root,
          path: '/parent',
          component: () => (
            <div>
              Parent Shell
              <Outlet />
            </div>
          ),
          notFoundComponent: () => 'Unexpected not found',
          errorComponent: lazy
            ? createLazyErrorComponent()
            : ({ error }) => <div>Route error: {error.message}</div>,
          onCatch,
        })
        const child = createRoute({
          getParentRoute: () => parent,
          path: '/child',
          loader: () => {
            throw new Error('child ssr boom')
          },
        })
        const { status, html } = await render(mode, {
          routeTree: root.addChildren([parent.addChildren([child])]),
        })
        expect(status).toBe(500)
        expect(onCatch).not.toHaveBeenCalled()
        expect(html).toContain('Root Shell')
        expect(html).toContain('Route error:')
        expect(html).toContain('child ssr boom')
        expect(html).not.toContain('Parent Shell')
        expect(html).not.toContain('Unexpected not found')
      },
    )

    it.each(['loader', 'render'] as const)(
      'renders a %s failure with an unsupported cause without exposing private data',
      async (source) => {
        const cause: Record<string, unknown> = { nested: 'private-cause' }
        if (source === 'loader') {
          cause.retry = () => {}
        } else {
          cause.loop = cause
        }
        const error = new Error('Unknown error', { cause })
        if (source === 'render') {
          Object.assign(error, { secret: 'private-field', retry: () => {} })
        }
        const fail = (): never => {
          throw error
        }
        const root = createRootRoute({
          errorComponent: (props) => {
            expect(props.error).toBe(error)
            return <div data-testid="fallback">{props.error.message}</div>
          },
        })
        const child = createRoute({
          getParentRoute: () => root,
          path: '/parent/child',
          loader: source === 'loader' ? fail : undefined,
          component: fail,
        })
        const { html } = await render(mode, {
          routeTree: root.addChildren([child]),
        })
        expect(html).toContain('data-testid="fallback"')
        expect(html).toContain('Unknown error')
        expect(html).not.toContain('private-cause')
        expect(html).not.toContain('private-field')
        expect(html).not.toContain('errorComponent.test.tsx')
      },
    )

    it('forwards a render notFound through the error boundary without serializing headers', async () => {
      const root = createRootRoute({
        component: () => (
          <div>
            Root Shell
            <Outlet />
          </div>
        ),
        notFoundComponent: (props) => <div>Missing: {String(props.data)}</div>,
      })
      const child = createRoute({
        getParentRoute: () => root,
        path: '/parent/child',
        errorComponent: () => 'Wrong boundary',
        component: () => {
          throw notFound({
            data: 'missing-post',
            headers: { 'x-private': 'secret-header' },
          })
        },
      })
      const { html } = await render(mode, {
        routeTree: root.addChildren([child]),
      })
      expect(html).toContain('Root Shell')
      expect(html).toContain('Missing:')
      expect(html).toContain('missing-post')
      expect(html).not.toContain('Wrong boundary')
      expect(html).not.toContain('secret-header')
    })

    it.each([false, true])(
      'keeps the default loader error UI inside the shell (global boundary disabled: %s)',
      async (disableGlobalCatchBoundary) => {
        const root = createRootRoute({
          component: () => (
            <main>
              Root Shell
              <Outlet />
            </main>
          ),
        })
        const child = createRoute({
          getParentRoute: () => root,
          path: '/parent/child',
          errorComponent: false,
          loader: () => {
            throw new Error('uncaught child boom')
          },
        })
        const { status, html } = await render(mode, {
          routeTree: root.addChildren([child]),
          disableGlobalCatchBoundary,
        })
        expect(status).toBe(500)
        expect(html).toContain('Root Shell')
        expect(html).toContain('Something went wrong!')
        expect(html).toContain('uncaught child boom')
        expect(html).toContain('$_TSR')
      },
    )
  })

  it('validates shared cause data without revisiting each path', async () => {
    const leaf = { code: 'shared-leaf' }
    let cause: object = leaf
    for (let i = 0; i < 8; i++) {
      cause = { left: cause, right: cause }
    }
    let visits = 0
    const adapter = createSerializationAdapter({
      key: 'date',
      test: (value): value is Date => {
        if (value === leaf) {
          visits++
        }
        return value instanceof Date
      },
      toSerializable: (value) => value.toISOString(),
      fromSerializable: (value) => new Date(value),
    })
    const root = createRootRoute({ errorComponent: () => 'Caught' })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/parent/child',
      component: () => {
        throw new Error('failed', { cause })
      },
    })
    const { html } = await render('string', {
      routeTree: root.addChildren([child]),
      serializationAdapters: [adapter],
    })
    expect(html).toContain('shared-leaf')
    // Allow the serializer its own pass after validation.
    expect(visits).toBeLessThanOrEqual(2)
  })

  it('uses the resource adapter even when the same error was thrown on an earlier request', async () => {
    class AppError extends Error {}
    const shared = new AppError('reused error')
    const toSerializable = vi.fn((error: AppError) => error.message)
    const serializationAdapters = [
      createSerializationAdapter({
        key: 'app-error',
        test: (value): value is AppError => value instanceof AppError,
        toSerializable,
        fromSerializable: (message) => new AppError(message),
      }),
    ]
    const root = createRootRoute({ errorComponent: () => 'Caught' })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/parent/child',
      loader: () => {
        throw shared
      },
    })
    const failure = await render('stream', {
      routeTree: root.addChildren([child]),
      serializationAdapters,
    })
    expect(failure.html).toContain('Caught')
    expect(toSerializable).toHaveBeenCalledOnce()
    toSerializable.mockClear()

    const next = createRootRoute()
    const resource = createRoute({
      getParentRoute: () => next,
      path: '/parent/child',
      component: () => (
        <Await promise={Promise.resolve({ result: shared })} fallback="Pending">
          {({ result }) => <div>Resource: {result.message}</div>}
        </Await>
      ),
    })
    const success = await render('stream', {
      routeTree: next.addChildren([resource]),
      serializationAdapters,
    })
    expect(success.html).toContain('Resource:')
    expect(toSerializable).toHaveBeenCalledWith(shared)
  })

  it.each([undefined, false] as const)(
    'respects defaultErrorComponent with child errorComponent=%s',
    async (errorComponent) => {
      const root = createRootRoute({ errorComponent: () => 'Parent error' })
      const child = createRoute({
        getParentRoute: () => root,
        path: '/parent/child',
        errorComponent,
        loader: () => {
          throw new Error('boom')
        },
      })
      const { html } = await render('string', {
        routeTree: root.addChildren([child]),
        defaultErrorComponent: () => 'Default error',
      })
      expect(html).toContain(
        errorComponent === false ? 'Parent error' : 'Default error',
      )
    },
  )

  it('keeps the pending UI for an ssr: data-only failure', async () => {
    const root = createRootRoute({
      component: () => (
        <div>
          Parent Shell
          <Outlet />
        </div>
      ),
      errorComponent: () => 'Parent error',
    })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/parent/child',
      ssr: 'data-only',
      loader: () => {
        throw new Error('data-only child boom')
      },
      pendingComponent: () => 'Child Pending',
    })
    const { status, html } = await render('string', {
      routeTree: root.addChildren([child]),
    })
    expect(status).toBe(500)
    expect(html).toContain('Parent Shell')
    expect(html).toContain('Child Pending')
    expect(html).not.toContain('Parent error')
    expect(html).not.toContain('Something went wrong!')
  })

  it.each(['bare', 'parent', 'root'])(
    'renders the correct layout for a %s loader notFound',
    async (target) => {
      const root = createRootRoute({
        component: () => (
          <div>
            Root Shell
            <Outlet />
          </div>
        ),
        notFoundComponent: () => 'Root SSR NF',
      })
      const parent = createRoute({
        getParentRoute: () => root,
        path: '/parent',
        loader: () => ({ label: 'parent-ready' }),
        component: () => {
          const data = parent.useLoaderData()
          return (
            <div>
              Parent Shell ({data().label})<Outlet />
            </div>
          )
        },
        notFoundComponent: () => 'Parent SSR NF',
      })
      const child = createRoute({
        getParentRoute: () => parent,
        path: '/child',
        loader: () => {
          if (target === 'parent') {
            throw notFound({ routeId: parent.id })
          }
          if (target === 'root') {
            throw notFound({ routeId: rootRouteId })
          }
          throw notFound()
        },
      })
      const { status, html } = await render('string', {
        routeTree: root.addChildren([parent.addChildren([child])]),
      })
      expect(status).toBe(404)
      expect(html).toContain('Root Shell')
      if (target === 'bare') {
        expect(html.replace(/<!--[\s\S]*?-->/g, '')).toContain(
          'Parent Shell (parent-ready)',
        )
      } else {
        expect(html).not.toContain('Parent Shell')
      }
      expect(html).toContain(
        target === 'root' ? 'Root SSR NF' : 'Parent SSR NF',
      )
    },
  )
})
