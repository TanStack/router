import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'

import * as Vue from 'vue'
import { notFoundRouteId } from '@tanstack/router-core'
import { z } from 'zod'
import {
  Block,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useNavigate,
} from '../src'

afterEach(() => {
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

describe('useBlocker', () => {
  test('does not block navigation when not enabled', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => false })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/posts')
  })

  test('does not block navigation when disabled', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true, disabled: true })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/posts')
  })

  test('blocks navigation when enabled', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')
  })

  test('gives correct arguments to shouldBlockFn', async () => {
    const rootRoute = createRootRoute()

    const shouldBlockFn = vi.fn().mockReturnValue(true)

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts', replace: true })}>
              Posts
            </button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')

    expect(shouldBlockFn).toHaveBeenCalledWith({
      action: 'REPLACE',
      current: {
        routeId: indexRoute.id,
        fullPath: indexRoute.fullPath,
        pathname: '/',
        params: {},
        search: {},
      },
      next: {
        routeId: postsRoute.id,
        fullPath: postsRoute.fullPath,
        pathname: '/posts',
        params: {},
        search: {},
      },
    })
  })

  test('gives correct arguments to shouldBlockFn with path and search params', async () => {
    const rootRoute = createRootRoute()

    const shouldBlockFn = vi.fn().mockReturnValue(true)

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button
              onClick={() =>
                navigate({
                  to: '/posts/$postId',
                  params: { postId: '10' },
                  search: { param1: 'foo', param2: 'bar' },
                })
              }
            >
              Posts
            </button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      validateSearch: z.object({
        param1: z.string().default('param1-default'),
        param2: z.string().default('param2-default'),
      }),
      path: '/posts/$postId',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')

    expect(shouldBlockFn).toHaveBeenCalledWith({
      action: 'PUSH',
      current: {
        routeId: indexRoute.id,
        fullPath: indexRoute.fullPath,
        pathname: '/',
        params: {},
        search: {},
      },
      next: {
        routeId: postsRoute.id,
        fullPath: postsRoute.fullPath,
        pathname: '/posts/10',
        params: { postId: '10' },
        search: { param1: 'foo', param2: 'bar' },
      },
    })
  })

  test('conditionally blocking navigation works', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker<Router>({
          shouldBlockFn: ({ next }) => {
            if (next.fullPath === '/posts') {
              return true
            }
            return false
          },
        })
        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
            <button onClick={() => navigate({ to: '/invoices' })}>
              Invoices
            </button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const invoicesRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/invoices',
      component: () => {
        return (
          <>
            <h1>Invoices</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute, invoicesRoute]),
    })

    type Router = typeof router

    render(<RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')

    const invoicesButton = await screen.findByRole('button', {
      name: 'Invoices',
    })

    fireEvent.click(invoicesButton)

    expect(
      await screen.findByRole('heading', { name: 'Invoices' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/invoices')
  })

  test('<Block /> disabled property is reactive', async () => {
    const rootRoute = createRootRoute()

    // Use a shared reactive ref for the disabled state
    const disabled = Vue.ref(false)

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        return () => (
          <>
            <Block shouldBlockFn={() => true} disabled={disabled.value} />
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent as any,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    let postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')

    // Update the shared ref - Vue's reactivity will propagate the change
    disabled.value = true

    postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/posts')
  })

  test('should allow navigation from 404 page when blocker is active', async () => {
    const NotFoundComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true })
        return () => (
          <>
            <h1>Not Found</h1>
            <button onClick={() => navigate({ to: '/' })}>Go Home</button>
            <button onClick={() => navigate({ to: '/posts' })}>
              Go to Posts
            </button>
          </>
        )
      },
    })

    const rootRoute = createRootRoute({
      notFoundComponent: NotFoundComponent,
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        return (
          <>
            <h1>Index</h1>
          </>
        )
      },
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => {
        return (
          <>
            <h1>Posts</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    await router.navigate({ to: '/non-existent' as any })

    expect(
      await screen.findByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/non-existent')

    const homeButton = await screen.findByRole('button', { name: 'Go Home' })
    fireEvent.click(homeButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')
  })

  test('should handle blocker navigation from 404 to another 404', async () => {
    const NotFoundComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true })
        return () => (
          <>
            <h1>Not Found</h1>
            <button onClick={() => navigate({ to: '/another-404' as any })}>
              Go to Another 404
            </button>
          </>
        )
      },
    })

    const rootRoute = createRootRoute({
      notFoundComponent: NotFoundComponent,
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        return (
          <>
            <h1>Index</h1>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    render(<RouterProvider router={router} />)

    await router.navigate({ to: '/non-existent' })

    expect(
      await screen.findByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()

    const anotherButton = await screen.findByRole('button', {
      name: 'Go to Another 404',
    })
    fireEvent.click(anotherButton)

    expect(
      await screen.findByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/non-existent')
  })

  test('navigate function should handle external URLs with ignoreBlocker', async () => {
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <div>Home</div>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({
        initialEntries: ['/'],
      }),
    })

    await expect(
      router.navigate({
        to: 'https://example.com',
        ignoreBlocker: true,
      }),
    ).resolves.toBeUndefined()

    await expect(
      router.navigate({
        to: 'https://example.com',
      }),
    ).resolves.toBeUndefined()
  })

  test('withResolver transitions idle -> blocked -> idle on reset and proceed', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()
        const resolver = useBlocker({
          shouldBlockFn: () => true,
          withResolver: true,
        })

        return () => (
          <>
            <h1>Index</h1>
            <div data-testid="status">{resolver.value.status}</div>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
            {resolver.value.status === 'blocked' ? (
              <>
                <button onClick={() => resolver.value.reset?.()}>Reset</button>
                <button onClick={() => resolver.value.proceed?.()}>
                  Proceed
                </button>
              </>
            ) : null}
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent as any,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => <h1>Posts</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('idle')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Posts' }))
    expect(await screen.findByText('blocked')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')

    fireEvent.click(await screen.findByRole('button', { name: 'Reset' }))
    expect(await screen.findByText('idle')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')

    fireEvent.click(await screen.findByRole('button', { name: 'Posts' }))
    expect(await screen.findByText('blocked')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Proceed' }))
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/posts')
  })

  test('<Block /> supports withResolver render prop, legacy props, and reactive disabled toggling', async () => {
    const rootRoute = createRootRoute()
    const legacyBlockerFn = vi.fn(() => true)
    const disabled = Vue.ref(true)
    const legacyCondition = Vue.ref<boolean | undefined>(undefined)

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        return () => (
          <>
            <Block
              shouldBlockFn={() => true}
              withResolver
              disabled={disabled.value}
              children={(resolver) => (
                <>
                  <div data-testid="block-status">{resolver.status}</div>
                  {resolver.status === 'blocked' ? (
                    <button onClick={() => resolver.proceed()}>Proceed</button>
                  ) : null}
                </>
              )}
            />
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })

    const PostsComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()

        return () => (
          <>
            {legacyCondition.value === undefined ? (
              <Block blockerFn={legacyBlockerFn} />
            ) : (
              <Block
                blockerFn={legacyBlockerFn}
                condition={legacyCondition.value}
              />
            )}
            <h1>Posts</h1>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent as any,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: PostsComponent as any,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('idle')).toBeInTheDocument()

    // Enable blocker from initially disabled state
    disabled.value = false
    await Vue.nextTick()

    await fireEvent.click(await screen.findByRole('button', { name: 'Posts' }))
    expect(await screen.findByText('blocked')).toBeInTheDocument()

    await fireEvent.click(
      await screen.findByRole('button', { name: 'Proceed' }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    // Legacy <Block blockerFn /> with omitted/undefined condition blocks by default
    await fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(legacyBlockerFn).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/posts')
    expect(screen.getByRole('heading', { name: 'Posts' })).toBeInTheDocument()

    // Negative control: setting condition to false allows navigation without calling blockerFn
    legacyCondition.value = false
    await Vue.nextTick()
    await fireEvent.click(screen.getByRole('button', { name: 'Index' }))
    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect(legacyBlockerFn).toHaveBeenCalledTimes(1)
  })

  test('passes notFoundRouteId when navigating to an unmatched route', async () => {
    const shouldBlockFn = vi.fn().mockReturnValue(true)
    const rootRoute = createRootRoute()

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()
        useBlocker({ shouldBlockFn })

        return () => (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/missing-page' as any })}>
              Missing
            </button>
          </>
        )
      },
    })

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent as any,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
    })

    render(<RouterProvider router={router} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Missing' }))

    expect(shouldBlockFn).toHaveBeenCalledWith({
      action: 'PUSH',
      current: {
        routeId: indexRoute.id,
        fullPath: indexRoute.fullPath,
        pathname: '/',
        params: {},
        search: {},
      },
      next: {
        routeId: notFoundRouteId,
        fullPath: '/missing-page',
        pathname: '/missing-page',
        params: {},
        search: {},
      },
    })
  })

  test('<Block /> preserves committed blocker order and updates callback, resolver, and beforeUnload without re-registering', async () => {
    const history = createBrowserHistory()
    try {
      const blockSpy = vi.spyOn(history, 'block')
      const order: Array<string> = []
      const version = Vue.ref(1)
      const enableBeforeUnload = Vue.ref<boolean | (() => boolean)>(false)
      const withResolver = Vue.ref(false)

      const IndexComponent = Vue.defineComponent({
        setup() {
          const navigate = useNavigate()

          return () => {
            const currentVersion = version.value
            const currentWithResolver = withResolver.value

            return (
              <>
                <Block
                  shouldBlockFn={() => {
                    order.push(`form-v${currentVersion}`)
                    return currentWithResolver
                  }}
                  enableBeforeUnload={enableBeforeUnload.value}
                  withResolver={currentWithResolver}
                  children={(resolver) => (
                    <>
                      <div data-testid="form-status">
                        {resolver ? resolver.status : 'idle'}
                      </div>
                      {resolver && resolver.status === 'blocked' ? (
                        <button onClick={() => resolver.reset()}>Reset</button>
                      ) : null}
                    </>
                  )}
                />
                <Block
                  shouldBlockFn={() => {
                    order.push('later')
                    return true
                  }}
                  enableBeforeUnload={false}
                />
                <h1>Index</h1>
                <button onClick={() => navigate({ to: '/posts' })}>
                  Posts
                </button>
              </>
            )
          }
        },
      })

      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: IndexComponent as any,
      })
      const postsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>Posts</h1>,
      })

      const router = createRouter({
        routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
        history,
      })

      render(<RouterProvider router={router} />)

      const postsButton = await screen.findByRole('button', { name: 'Posts' })
      expect(blockSpy).toHaveBeenCalledTimes(2)

      await fireEvent.click(postsButton)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(order).toEqual(['form-v1', 'later'])

      const beforeUnload1 = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(beforeUnload1)
      expect(beforeUnload1.defaultPrevented).toBe(false)

      // Updating callback and enableBeforeUnload must not re-register or reorder blockers
      version.value = 2
      enableBeforeUnload.value = true
      await Vue.nextTick()
      expect(blockSpy).toHaveBeenCalledTimes(2)

      order.length = 0
      await fireEvent.click(postsButton)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(order).toEqual(['form-v2', 'later'])

      const beforeUnload2 = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(beforeUnload2)
      expect(beforeUnload2.defaultPrevented).toBe(true)

      // Function-valued enableBeforeUnload and toggling withResolver preserve order
      version.value = 3
      enableBeforeUnload.value = () => false
      withResolver.value = true
      await Vue.nextTick()
      expect(blockSpy).toHaveBeenCalledTimes(2)

      const beforeUnload3 = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(beforeUnload3)
      expect(beforeUnload3.defaultPrevented).toBe(false)

      order.length = 0
      await fireEvent.click(postsButton)
      expect(await screen.findByText('blocked')).toBeInTheDocument()
      expect(order).toEqual(['form-v3'])
      expect(blockSpy).toHaveBeenCalledTimes(2)

      await fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
      expect(await screen.findByText('idle')).toBeInTheDocument()
      expect(blockSpy).toHaveBeenCalledTimes(2)
    } finally {
      history.destroy()
    }
  })

  test('does not register blocker from an unresolved Vue Suspense branch', async () => {
    const history = createBrowserHistory()
    try {
      let releaseSuspend!: () => void
      const pendingPromise = new Promise<void>((resolve) => {
        releaseSuspend = resolve
      })

      const AsyncBlockedChild = Vue.defineComponent({
        async setup() {
          useBlocker({ shouldBlockFn: () => true })
          await pendingPromise
          return () => <div data-testid="async-ready">ready</div>
        },
      })

      const IndexComponent = Vue.defineComponent({
        setup() {
          const navigate = useNavigate()
          return () => (
            <>
              <h1>Index</h1>
              <Vue.Suspense>
                {{
                  default: () => <AsyncBlockedChild />,
                  fallback: () => <div>Loading...</div>,
                }}
              </Vue.Suspense>
              <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
            </>
          )
        },
      })

      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: IndexComponent as any,
      })
      const postsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>Posts</h1>,
      })

      const router = createRouter({
        routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
        history,
      })

      render(<RouterProvider router={router} />)
      await screen.findByText('Loading...')

      // Pending Suspense branch has not committed, so no blocker should be registered
      expect(history._getBlockers()).toHaveLength(0)
      const beforeUnloadPending = new Event('beforeunload', {
        cancelable: true,
      })
      window.dispatchEvent(beforeUnloadPending)
      expect(beforeUnloadPending.defaultPrevented).toBe(false)

      releaseSuspend()
      await screen.findByTestId('async-ready')

      expect(history._getBlockers()).toHaveLength(1)
      const beforeUnloadCommitted = new Event('beforeunload', {
        cancelable: true,
      })
      window.dispatchEvent(beforeUnloadCommitted)
      expect(beforeUnloadCommitted.defaultPrevented).toBe(true)
    } finally {
      history.destroy()
    }
  })

  test('useBlocker preserves committed order when reactive disabled getter updates without changing boolean value', async () => {
    const history = createBrowserHistory()
    try {
      const blockSpy = vi.spyOn(history, 'block')
      const order: Array<string> = []
      const form = Vue.ref<{ version: number; disabled?: boolean }>({
        version: 1,
        disabled: undefined,
      })

      const IndexComponent = Vue.defineComponent({
        setup() {
          const navigate = useNavigate()
          useBlocker({
            get shouldBlockFn() {
              const v = form.value.version
              return () => {
                order.push(`form-v${v}`)
                return false
              }
            },
            get disabled() {
              return form.value.disabled
            },
            enableBeforeUnload: false,
          })
          useBlocker({
            shouldBlockFn: () => {
              order.push('later')
              return true
            },
            enableBeforeUnload: false,
          })

          return () => (
            <>
              <h1>Index</h1>
              <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
            </>
          )
        },
      })

      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: IndexComponent as any,
      })
      const postsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>Posts</h1>,
      })

      const router = createRouter({
        routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
        history,
      })

      render(<RouterProvider router={router} />)

      const postsButton = await screen.findByRole('button', { name: 'Posts' })
      expect(blockSpy).toHaveBeenCalledTimes(2)

      // Replace reactive ref with disabled: undefined -> false; must NOT re-register
      form.value = { version: 2, disabled: false }
      await Vue.nextTick()
      expect(blockSpy).toHaveBeenCalledTimes(2)

      await fireEvent.click(postsButton)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(order).toEqual(['form-v2', 'later'])
    } finally {
      history.destroy()
    }
  })

  test('retired blocker does not execute when disabled during an in-flight navigation and mount-time navigation sees enabled blockers', async () => {
    const history = createMemoryHistory({ initialEntries: ['/'] })
    let releaseGate!: () => void
    const gate = new Promise<boolean>((resolve) => {
      releaseGate = () => resolve(false)
    })
    const secondFn = vi.fn(() => true)
    const disabled = Vue.ref(false)
    let blockerCountAtNavStart = 0

    const removeGate = history.block({
      blockerFn: () => {
        blockerCountAtNavStart = history._getBlockers().length
        return gate
      },
      enableBeforeUnload: false,
    })

    const IndexComponent = Vue.defineComponent({
      setup() {
        const navigate = useNavigate()
        useBlocker({
          shouldBlockFn: secondFn,
          withResolver: true,
          get disabled() {
            return disabled.value
          },
        })
        // A later onMounted hook navigating must see the blocker registered synchronously on mount
        Vue.onMounted(() => {
          navigate({ to: '/posts' })
        })
        return () => <h1>Index</h1>
      },
    })

    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent as any,
    })
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: () => <h1>Posts</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
      history,
    })

    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { name: 'Index' })

    // Mount-time navigation captured both blockers when it started
    expect(blockerCountAtNavStart).toBe(2)

    // Disabling before the earlier gate settles must prevent the retired second blocker from running
    disabled.value = true
    await Vue.nextTick()
    releaseGate()

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()
    expect(secondFn).not.toHaveBeenCalled()
    removeGate()
  })
})
