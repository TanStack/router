import { afterEach, describe, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'

import { notFoundRouteId } from '@tanstack/router-core'
import { z } from 'zod'
import { createSignal } from 'solid-js'
import {
  Block,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
  useNavigate,
} from '../src'
import type { Setter } from 'solid-js'

afterEach(() => {
  window.history.replaceState(null, 'root', '/')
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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    type Router = typeof router

    render(() => <RouterProvider router={router} />)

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

    let _setDisabled: Setter<boolean> = null!

    const IndexComponent = () => {
      const navigate = useNavigate()

      const [disabled, setDisabled] = createSignal(false)
      _setDisabled = setDisabled

      return (
        <>
          <Block shouldBlockFn={() => true} disabled={disabled()} />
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
    })

    render(() => <RouterProvider router={router} />)

    let postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Index' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/')

    _setDisabled(true)

    postsButton = await screen.findByRole('button', { name: 'Posts' })

    fireEvent.click(postsButton)

    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()

    expect(window.location.pathname).toBe('/posts')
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
    })

    render(() => <RouterProvider router={router} />)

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
    })

    render(() => <RouterProvider router={router} />)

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
          <div data-testid="status">{resolver().status}</div>
          <button onClick={() => navigate({ to: '/posts' })}>Posts</button>
          {resolver().status === 'blocked' ? (
            <>
              <button onClick={() => resolver().reset?.()}>Reset</button>
              <button onClick={() => resolver().proceed?.()}>Proceed</button>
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
    })

    render(() => <RouterProvider router={router} />)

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

  test('<Block /> disabled toggles from true -> false -> true without duplicate blockers', async () => {
    const rootRoute = createRootRoute()
    const shouldBlockFn = vi.fn(() => true)
    let _setDisabled: Setter<boolean> = null!

    const IndexComponent = () => {
      const navigate = useNavigate()
      const [disabled, setDisabled] = createSignal(true)
      _setDisabled = setDisabled

      return (
        <>
          <Block shouldBlockFn={shouldBlockFn} disabled={disabled()} />
          <h1>Index</h1>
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
      component: () => <h1>Posts</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(() => <RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    // Enable blocker from initially disabled state
    _setDisabled(false)
    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(shouldBlockFn).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('heading', { name: 'Index' })).toBeInTheDocument()

    // Disable blocker again and verify cleanup removed the blocker
    _setDisabled(true)
    fireEvent.click(postsButton)
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/posts')
    expect(shouldBlockFn).toHaveBeenCalledTimes(1)
  })

  test('<Block /> supports reactive legacy condition and blockerFn props', async () => {
    const rootRoute = createRootRoute()
    const legacyBlockerFn = vi.fn(() => true)
    let _setCondition: Setter<boolean | undefined> = null!

    const IndexComponent = () => {
      const navigate = useNavigate()
      const [condition, setCondition] = createSignal<boolean | undefined>(
        undefined,
      )
      _setCondition = setCondition

      return (
        <>
          <Block blockerFn={legacyBlockerFn} condition={condition()} />
          <h1>Index</h1>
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
      component: () => <h1>Posts</h1>,
    })

    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute, postsRoute]),
    })

    render(() => <RouterProvider router={router} />)

    const postsButton = await screen.findByRole('button', { name: 'Posts' })

    // Undefined condition defaults to true and calls blockerFn
    fireEvent.click(postsButton)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(legacyBlockerFn).toHaveBeenCalledTimes(1)
    expect(window.location.pathname).toBe('/')
    expect(screen.getByRole('heading', { name: 'Index' })).toBeInTheDocument()

    // Setting condition to false allows navigation without calling blockerFn
    _setCondition(false)
    fireEvent.click(postsButton)
    expect(
      await screen.findByRole('heading', { name: 'Posts' }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/posts')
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
    })

    render(() => <RouterProvider router={router} />)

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
})
