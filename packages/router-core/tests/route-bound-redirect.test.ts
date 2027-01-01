import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, onTestFinished, test, vi } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter, loadServerResponse } from './routerTestUtils'
import type { AnyRoute } from '../src'

// The ID of a route below a pathless layout is not its path.
describe.each(['_auth', 'auth'])('below the pathless layout "%s"', (id) => {
  /** The layout `/app` redirects every page but `/app/new`. */
  function createRouter(options: {
    mask?: { to: string }
    routeMask?: { to: string }
    isServer?: boolean
  }) {
    const root = new BaseRootRoute({})
    const pathless = new BaseRoute({ getParentRoute: () => root, id })
    const app: AnyRoute = new BaseRoute({
      getParentRoute: () => pathless,
      path: 'app',
      beforeLoad: ({ location }) => {
        if (location.pathname !== '/app/new') {
          throw app.redirect({
            to: './new',
            mask: options.mask,
          })
        }
      },
    })
    const pages = ['old', 'new', 'shown'].map(
      (path) => new BaseRoute({ getParentRoute: () => app, path }),
    )
    const routeTree = root.addChildren([
      pathless.addChildren([app.addChildren(pages)]),
    ])
    return createTestRouter({
      routeTree,
      routeMasks: options.routeMask
        ? [{ routeTree, from: '/app/new', ...options.routeMask }]
        : undefined,
      history: createMemoryHistory({ initialEntries: ['/app/old'] }),
      isServer: options.isServer,
    })
  }

  test.each([
    { name: 'a relative `to`', options: {}, shown: '/app/new' },
    {
      name: 'a relative mask',
      options: { mask: { to: './shown' } },
      shown: '/app/shown',
    },
    {
      name: 'a relative route mask',
      options: { routeMask: { to: './shown' } },
      shown: '/app/shown',
    },
  ])('$name starts at the path of the route', async ({ options, shown }) => {
    const router = createRouter(options)
    await router.load()
    expect(router.state.location.pathname).toBe('/app/new')
    expect(router.history.location.pathname).toBe(shown)

    const response = await loadServerResponse(
      createRouter({ ...options, isServer: true }),
      '/app/old',
    )
    expect(response.headers.get('Location')).toBe(shown)
  })
})

test('the options of a redirect keep their start when another route navigates', async () => {
  const root = new BaseRootRoute({})
  const post = new BaseRoute({ getParentRoute: () => root, path: 'post' })
  const settings = new BaseRoute({
    getParentRoute: () => root,
    path: 'settings',
  })
  const profile = new BaseRoute({
    getParentRoute: () => settings,
    path: 'profile',
  })
  const router = createTestRouter({
    routeTree: root.addChildren([post, settings.addChildren([profile])]),
    history: createMemoryHistory({ initialEntries: ['/post'] }),
  })
  await router.load()

  const { options } = settings.redirect({ to: './profile' })
  // This is how `useNavigate({ from: '/post' })` adds its default.
  await router.navigate({ ...options, from: options.from ?? '/post' })

  expect(router.state.location.pathname).toBe('/settings/profile')
})

// A unit test often renders a part of the app below routes of its own.
test('a redirect starts at the path of its route in a router without that route', async () => {
  const appRoot = new BaseRootRoute({})
  const auth = new BaseRoute({ getParentRoute: () => appRoot, id: '_auth' })
  const posts = new BaseRoute({ getParentRoute: () => auth, path: 'posts' })
  createTestRouter({
    routeTree: appRoot.addChildren([auth.addChildren([posts])]),
    history: createMemoryHistory(),
  })

  const root = new BaseRootRoute({})
  const post = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts/$postId',
    beforeLoad: ({ params }) => {
      if (params.postId !== 'new') {
        throw posts.redirect({ to: './new' })
      }
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([post]),
    history: createMemoryHistory({ initialEntries: ['/posts/7'] }),
  })
  await router.load()

  expect(router.state.location.pathname).toBe('/posts/new')
})

test('a guard can redirect relative to a route of another branch', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => warn.mockRestore())
  const root = new BaseRootRoute({})
  const settings = new BaseRoute({
    getParentRoute: () => root,
    path: 'settings',
  })
  const profile = new BaseRoute({
    getParentRoute: () => settings,
    path: 'profile',
  })
  const account = new BaseRoute({
    getParentRoute: () => root,
    path: 'account',
    beforeLoad: () => {
      throw settings.redirect({ to: './profile' })
    },
  })
  const router = createTestRouter({
    routeTree: root.addChildren([settings.addChildren([profile]), account]),
    history: createMemoryHistory({ initialEntries: ['/account'] }),
  })
  await router.load()
  expect(router.state.location.pathname).toBe('/settings/profile')
  expect(warn).not.toHaveBeenCalled()
})
