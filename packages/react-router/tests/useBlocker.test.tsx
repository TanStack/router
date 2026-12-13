import React from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

import { notFoundRouteId } from '@tanstack/router-core'
import { z } from 'zod'
import {
  Block,
  RouterContextProvider,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useNavigate,
} from '../src'
import type { RouterHistory } from '../src'

let history: RouterHistory

beforeEach(() => {
  history = createBrowserHistory()
  expect(window.location.pathname).toBe('/')
})

afterEach(() => {
  history.destroy()
  window.history.replaceState(null, 'root', '/')
  vi.clearAllMocks()
  vi.resetAllMocks()
  cleanup()
})

describe('useBlocker', () => {
  test('does not block navigation when not enabled', async () => {
    const rootRoute = createRootRoute()

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker({ shouldBlockFn: () => false })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
        </>
      )
    }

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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker({ shouldBlockFn: () => true, disabled: true })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
        </>
      )
    }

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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker({ shouldBlockFn: () => true })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
        </>
      )
    }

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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker({ shouldBlockFn })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
          <button onClick={() => navigate({ to: '/posts', replace: true })}>
            Posts
          </button>
        </>
      )
    }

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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker({ shouldBlockFn })

      return (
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
    }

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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()

      useBlocker<Router>({
        shouldBlockFn: ({ next }) => {
          if (next.fullPath === '/posts') {
            return true
          }
          return false
        },
      })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          <button onClick={() => navigate({ to: '/invoices' })}>
            Invoices
          </button>
        </>
      )
    }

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
      history,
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

  test('should allow navigation from 404 page when blocker is active', async () => {
    const rootRoute = createRootRoute({
      notFoundComponent: function NotFoundComponent() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true })

        return (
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
      history,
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
    const rootRoute = createRootRoute({
      notFoundComponent: function NotFoundComponent() {
        const navigate = useNavigate()

        useBlocker({ shouldBlockFn: () => true })

        return (
          <>
            <h1>Not Found</h1>
            <button onClick={() => navigate({ to: '/another-404' as any })}>
              Go to Another 404
            </button>
          </>
        )
      },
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
      history,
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

    const IndexComponent = () => {
      const navigate = useNavigate()
      const resolver = useBlocker({
        shouldBlockFn: () => true,
        withResolver: true,
      })

      return (
        <>
          <h1>Index</h1>
          <div data-testid="status">{resolver.status}</div>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          {resolver.status === 'blocked' ? (
            <>
              <button onClick={() => resolver.reset()}>Reset</button>
              <button onClick={() => resolver.proceed()}>Proceed</button>
            </>
          ) : null}
        </>
      )
    }

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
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

  test('<Block /> supports modern render-prop and legacy props', async () => {
    const rootRoute = createRootRoute()
    const legacyBlockerFn = vi.fn(() => true)

    const IndexComponent = () => {
      const navigate = useNavigate()

      return (
        <>
          <Block shouldBlockFn={() => true} withResolver>
            {(resolver) => (
              <>
                <div data-testid="block-status">{resolver.status}</div>
                {resolver.status === 'blocked' ? (
                  <button onClick={() => resolver.proceed()}>Proceed</button>
                ) : null}
              </>
            )}
          </Block>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
        </>
      )
    }

    const PostsComponent = () => {
      const navigate = useNavigate()
      const [condition, setCondition] = React.useState<boolean | undefined>(
        undefined,
      )

      return (
        <>
          <Block blockerFn={legacyBlockerFn} condition={condition} />
          <h1>Posts</h1>
          <button onClick={() => setCondition(false)}>Allow</button>
          <button onClick={() => navigate({ to: '/' })}>Index</button>
        </>
      )
    }

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: PostsComponent,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
      history,
    })

    render(<RouterProvider router={router} />)

    expect(await screen.findByText('idle')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Posts' }))
    expect(await screen.findByText('blocked')).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Proceed' }))
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    // Legacy <Block blockerFn /> without condition blocks by default
    fireEvent.click(await screen.findByRole('button', { name: 'Index' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(legacyBlockerFn).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/posts')
    expect(screen.getByRole('heading', { name: 'Posts' })).toBeInTheDocument()

    // Negative control: setting condition={false} allows navigation without calling blockerFn
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }))
    fireEvent.click(screen.getByRole('button', { name: 'Index' }))
    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect(legacyBlockerFn).toHaveBeenCalledTimes(1)
  })

  test('passes notFoundRouteId when navigating to an unmatched route', async () => {
    const shouldBlockFn = vi.fn().mockReturnValue(true)
    const rootRoute = createRootRoute()

    const IndexComponent = () => {
      const navigate = useNavigate()
      useBlocker({ shouldBlockFn })

      return (
        <>
          <h1>Index</h1>
          <button onClick={() => navigate({ to: '/missing-page' as any })}>
            Missing
          </button>
        </>
      )
    }

    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: IndexComponent,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history,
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

  test('preserves committed blocker order and updates callback, resolver, and beforeUnload without re-registering', async () => {
    const blockSpy = vi.spyOn(history, 'block')
    const order: Array<string> = []
    let updateForm!: (next: {
      version: number
      enableBeforeUnload?: boolean | (() => boolean)
      withResolver: boolean
      disabled?: boolean
    }) => void

    function FormBlocker() {
      const [state, setState] = React.useState<{
        version: number
        enableBeforeUnload?: boolean | (() => boolean)
        withResolver: boolean
        disabled?: boolean
      }>({
        version: 1,
        enableBeforeUnload: false,
        withResolver: false,
        disabled: undefined,
      })
      updateForm = setState

      const resolver = useBlocker({
        shouldBlockFn: () => {
          order.push(`form-v${state.version}`)
          return state.withResolver
        },
        enableBeforeUnload: state.enableBeforeUnload,
        withResolver: state.withResolver,
        disabled: state.disabled,
      })

      return (
        <>
          <div data-testid="form-version">{state.version}</div>
          <div data-testid="form-status">
            {resolver ? resolver.status : 'idle'}
          </div>
          {resolver && resolver.status === 'blocked' ? (
            <button onClick={() => resolver.reset()}>Reset</button>
          ) : null}
        </>
      )
    }

    function LaterBlocker() {
      useBlocker({
        shouldBlockFn: () => {
          order.push('later')
          return true
        },
        enableBeforeUnload: false,
      })
      return null
    }

    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function IndexComponent() {
        const navigate = useNavigate()
        return (
          <>
            <h1>Index</h1>
            <FormBlocker />
            <LaterBlocker />
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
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

    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(order).toEqual(['form-v1', 'later'])

    const beforeUnload1 = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload1)
    expect(beforeUnload1.defaultPrevented).toBe(false)

    // Re-render FormBlocker with new inline callback, boolean beforeUnload,
    // and disabled undefined -> false; must NOT re-register or move behind LaterBlocker.
    act(() => {
      updateForm({
        version: 2,
        enableBeforeUnload: true,
        withResolver: false,
        disabled: false,
      })
    })
    expect(blockSpy).toHaveBeenCalledTimes(2)

    order.length = 0
    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(order).toEqual(['form-v2', 'later'])

    const beforeUnload2 = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload2)
    expect(beforeUnload2.defaultPrevented).toBe(true)

    // Function-valued enableBeforeUnload and enabling withResolver still keep position
    let allowUnload = true
    act(() => {
      updateForm({
        version: 3,
        enableBeforeUnload: () => !allowUnload,
        withResolver: true,
        disabled: false,
      })
    })
    expect(blockSpy).toHaveBeenCalledTimes(2)

    const beforeUnload3 = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload3)
    expect(beforeUnload3.defaultPrevented).toBe(false)

    allowUnload = false
    const beforeUnload4 = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnload4)
    expect(beforeUnload4.defaultPrevented).toBe(true)

    order.length = 0
    fireEvent.click(postsButton)
    expect(await screen.findByText('blocked')).toBeInTheDocument()
    // FormBlocker ran first and blocked with resolver, so LaterBlocker never ran
    expect(order).toEqual(['form-v3'])
    // Opening the resolver UI re-rendered FormBlocker without re-registering
    expect(blockSpy).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(await screen.findByText('idle')).toBeInTheDocument()
    expect(blockSpy).toHaveBeenCalledTimes(2)

    // Disabling unregisters and re-enabling registers again
    act(() => {
      updateForm({
        version: 4,
        enableBeforeUnload: true,
        withResolver: false,
        disabled: true,
      })
    })
    const beforeUnloadDisabled = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnloadDisabled)
    expect(beforeUnloadDisabled.defaultPrevented).toBe(false)

    act(() => {
      updateForm({
        version: 5,
        enableBeforeUnload: true,
        withResolver: false,
        disabled: false,
      })
    })
    expect(blockSpy).toHaveBeenCalledTimes(3)
    const beforeUnloadReenabled = new Event('beforeunload', {
      cancelable: true,
    })
    window.dispatchEvent(beforeUnloadReenabled)
    expect(beforeUnloadReenabled.defaultPrevented).toBe(true)
  })

  test('does not publish new blocker options from a suspended render before commit', async () => {
    const order: Array<string> = []
    let releaseSuspend!: () => void
    const pendingPromise = new Promise<void>((resolve) => {
      releaseSuspend = resolve
    })
    let shouldSuspend = false
    let formRenders = 0

    function SuspendableChild({ version }: { version: number }) {
      if (version === 2 && shouldSuspend) {
        throw pendingPromise
      }
      return <span data-testid="child-version">v{version}</span>
    }

    function FormBlocker({ version }: { version: number }) {
      formRenders++
      const resolver = useBlocker({
        shouldBlockFn: () => {
          order.push(`form-v${version}`)
          return true
        },
        enableBeforeUnload: version === 2,
        withResolver: version === 2,
      })

      return (
        <>
          <div data-testid="form-status">
            {resolver ? resolver.status : 'idle'}
          </div>
          {resolver && resolver.status === 'blocked' ? (
            <button onClick={() => resolver.reset()}>Reset</button>
          ) : null}
          <SuspendableChild version={version} />
        </>
      )
    }

    function LaterBlocker() {
      useBlocker({
        shouldBlockFn: () => {
          order.push('later')
          return false
        },
        enableBeforeUnload: false,
      })
      return null
    }

    let startUpdate!: () => void
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function IndexComponent() {
        const navigate = useNavigate()
        const [version, setVersion] = React.useState(1)
        startUpdate = () => {
          shouldSuspend = true
          React.startTransition(() => {
            setVersion(2)
          })
        }

        return (
          <>
            <h1>Index</h1>
            <React.Suspense fallback={<div>Loading...</div>}>
              <FormBlocker version={version} />
            </React.Suspense>
            <LaterBlocker />
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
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
    expect(screen.getByTestId('child-version')).toHaveTextContent('v1')
    const committedRenders = formRenders

    act(() => {
      startUpdate()
    })

    // FormBlocker rendered with version 2, then suspended before commit
    expect(formRenders).toBeGreaterThan(committedRenders)
    expect(screen.getByTestId('child-version')).toHaveTextContent('v1')

    // Uncommitted enableBeforeUnload: true must not leak while suspended
    const beforeUnloadSuspended = new Event('beforeunload', {
      cancelable: true,
    })
    window.dispatchEvent(beforeUnloadSuspended)
    expect(beforeUnloadSuspended.defaultPrevented).toBe(false)

    // Uncommitted shouldBlockFn / withResolver must not leak while suspended
    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(order).toEqual(['form-v1'])
    expect(screen.getByTestId('form-status')).toHaveTextContent('idle')

    // Now resolve suspension and commit version 2
    await act(async () => {
      shouldSuspend = false
      releaseSuspend()
      await pendingPromise
    })
    expect(screen.getByTestId('child-version')).toHaveTextContent('v2')

    const beforeUnloadCommitted = new Event('beforeunload', {
      cancelable: true,
    })
    window.dispatchEvent(beforeUnloadCommitted)
    expect(beforeUnloadCommitted.defaultPrevented).toBe(true)

    order.length = 0
    fireEvent.click(postsButton)
    expect(await screen.findByText('blocked')).toBeInTheDocument()
    // FormBlocker still precedes LaterBlocker after committing version 2
    expect(order).toEqual(['form-v2'])

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(await screen.findByText('idle')).toBeInTheDocument()
  })

  test('re-registers blocker on router replacement and isolates retired registrations from in-flight navigations', async () => {
    const secondHistory = createMemoryHistory({ initialEntries: ['/'] })
    let releaseFirstBlocker!: () => void
    const firstBlockerGate = new Promise<boolean>((resolve) => {
      releaseFirstBlocker = () => resolve(false)
    })
    const router1Fn = vi.fn(() => true)
    const router2Fn = vi.fn(() => true)

    const makeRouter = (h: RouterHistory) => {
      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: () => <h1>Index</h1>,
      })
      const postsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>Posts</h1>,
      })
      return createRouter({
        routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
        history: h,
      })
    }

    function BlockedChild({ fn }: { fn: () => boolean }) {
      useBlocker({ shouldBlockFn: fn })
      return <div data-testid="blocked-child">active</div>
    }

    const router1 = makeRouter(history)
    const router2 = makeRouter(secondHistory)

    // Register a pending blocker ahead of BlockedChild on router1's history
    const removeGate = history.block({
      blockerFn: () => firstBlockerGate,
      enableBeforeUnload: false,
    })

    const { rerender, unmount } = render(
      <RouterContextProvider router={router1}>
        <BlockedChild fn={router1Fn} />
      </RouterContextProvider>,
    )
    expect(screen.getByTestId('blocked-child')).toBeInTheDocument()

    expect(history._getBlockers()).toHaveLength(2)
    expect(secondHistory._getBlockers()).toHaveLength(0)

    // Start a navigation on router1 while firstBlockerGate is pending, then replace router
    const inFlightNav = router1.navigate({ to: '/posts' })
    rerender(
      <RouterContextProvider router={router2}>
        <BlockedChild fn={router2Fn} />
      </RouterContextProvider>,
    )

    expect(history._getBlockers()).toHaveLength(1)
    expect(secondHistory._getBlockers()).toHaveLength(1)

    // Resuming router1's in-flight navigation must NOT invoke router2Fn
    releaseFirstBlocker()
    await inFlightNav
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(router2Fn).not.toHaveBeenCalled()
    expect(router1Fn).not.toHaveBeenCalled()

    await router2.navigate({ to: '/posts' })
    expect(router2Fn).toHaveBeenCalledTimes(1)
    expect(secondHistory.location.pathname).toBe('/')

    removeGate()
    unmount()
    expect(secondHistory._getBlockers()).toHaveLength(0)
  })

  test('does not publish stale resolver state when an async shouldBlockFn resolves after router replacement', async () => {
    const secondHistory = createMemoryHistory({ initialEntries: ['/'] })
    let releaseAsyncBlocker!: (block: boolean) => void
    const asyncBlockerPromise = new Promise<boolean>((resolve) => {
      releaseAsyncBlocker = resolve
    })

    const makeRouter = (h: RouterHistory) => {
      const rootRoute = createRootRoute()
      const indexRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/',
        component: () => <h1>Index</h1>,
      })
      const postsRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
        component: () => <h1>Posts</h1>,
      })
      return createRouter({
        routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
        history: h,
      })
    }

    function BlockedChild({ fn }: { fn: () => boolean | Promise<boolean> }) {
      const resolver = useBlocker({ shouldBlockFn: fn, withResolver: true })
      return <div data-testid="async-status">{resolver.status}</div>
    }

    const router1 = makeRouter(history)
    const router2 = makeRouter(secondHistory)

    const { rerender, unmount } = render(
      <RouterContextProvider router={router1}>
        <BlockedChild fn={() => asyncBlockerPromise} />
      </RouterContextProvider>,
    )
    expect(screen.getByTestId('async-status')).toHaveTextContent('idle')

    const nav1 = router1.navigate({ to: '/posts' })
    rerender(
      <RouterContextProvider router={router2}>
        <BlockedChild fn={() => false} />
      </RouterContextProvider>,
    )

    // Resolving router1's pending shouldBlockFn must NOT transition router2's resolver to blocked
    await act(async () => {
      releaseAsyncBlocker(true)
      await nav1
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(screen.getByTestId('async-status')).toHaveTextContent('idle')

    unmount()
  })

  test('legacy useBlocker overloads preserve callback, resolver, and beforeUnload semantics without re-registering', async () => {
    const blockSpy = vi.spyOn(history, 'block')
    const legacyFn = vi.fn(() => true)
    let setCond!: React.Dispatch<React.SetStateAction<boolean>>

    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function IndexComponent() {
        const navigate = useNavigate()
        const [cond, _setCond] = React.useState(true)
        setCond = _setCond
        useBlocker(legacyFn, cond)

        return (
          <>
            <h1>Index</h1>
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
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
    expect(blockSpy).toHaveBeenCalledTimes(1)

    const beforeUnloadBlocked = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnloadBlocked)
    expect(beforeUnloadBlocked.defaultPrevented).toBe(true)

    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(legacyFn).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/')

    act(() => {
      setCond(false)
    })
    expect(blockSpy).toHaveBeenCalledTimes(1)

    const beforeUnloadAllowed = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnloadAllowed)
    expect(beforeUnloadAllowed.defaultPrevented).toBe(false)

    fireEvent.click(postsButton)
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()
    expect(legacyFn).toHaveBeenCalledTimes(1)
  })

  test('legacy useBlocker() and useBlocker({}) preserve resolver and beforeUnload defaults', async () => {
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: function IndexComponent() {
        const navigate = useNavigate()
        const resolver = useBlocker({})

        return (
          <>
            <h1>Index</h1>
            <div data-testid="empty-opts-status">{resolver.status}</div>
            {resolver.status === 'blocked' ? (
              <button onClick={() => resolver.proceed()}>Proceed</button>
            ) : null}
            <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          </>
        )
      },
    })
    const postsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
      component: function PostsComponent() {
        const navigate = useNavigate()
        const resolver = useBlocker()

        return (
          <>
            <h1>Posts</h1>
            <div data-testid="no-args-status">{resolver.status}</div>
            <button onClick={() => navigate({ to: '/' })}>Index</button>
          </>
        )
      },
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
      history,
    })

    render(<RouterProvider router={router} />)

    // Legacy useBlocker({}) blocks with resolver and enables beforeUnload
    expect(await screen.findByTestId('empty-opts-status')).toHaveTextContent(
      'idle',
    )
    const beforeUnloadEmpty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnloadEmpty)
    expect(beforeUnloadEmpty.defaultPrevented).toBe(true)

    fireEvent.click(await screen.findByRole('button', { name: 'Posts' }))
    expect(await screen.findByText('blocked')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }))
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    // Legacy useBlocker() (no args) blocks without resolver and enables beforeUnload
    const beforeUnloadNoArgs = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(beforeUnloadNoArgs)
    expect(beforeUnloadNoArgs.defaultPrevented).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Index' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(window.location.pathname).toBe('/posts')
    expect(screen.getByTestId('no-args-status')).toHaveTextContent('idle')
  })
})
