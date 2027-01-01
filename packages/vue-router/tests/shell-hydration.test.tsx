import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import {
  Outlet,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '../src'
import { hydrateApp } from './ssr-test-utils'

// TanStack Start does this for an app in SPA mode.
vi.mock('@tanstack/router-core/isSpaMode', () => ({ isSpaMode: true }))

afterEach(() => {
  delete window.$_TSR
  vi.restoreAllMocks()
})

const LoadingHome = () => (
  <p class="skeleton" aria-busy="true">
    Loading home
  </p>
)

// Issue #8473
describe.each([
  { name: 'pending UI', getPendingUi: () => LoadingHome },
  {
    name: 'split pending UI',
    getPendingUi: () =>
      lazyRouteComponent(
        () =>
          new Promise<{ default: typeof LoadingHome }>((resolve) =>
            setTimeout(resolve, 5, { default: LoadingHome }),
          ),
      ),
  },
])('a shell with $name', ({ getPendingUi }) => {
  test.each([
    ['/unknown', 'Nothing here'],
    // The root shows the not-found view, not the layout.
    ['/posts/1/unknown', 'Nothing here'],
    ['/settings', 'Settings'],
  ])('hydrates at %s', async (url, content) => {
    const makeRouter = (initialEntry: string, isServer: boolean) => {
      const root = createRootRoute({
        component: () => (
          <>
            <header>Header</header>
            <Outlet />
          </>
        ),
        notFoundComponent: () => <p>Nothing here</p>,
      })
      const posts = createRoute({
        getParentRoute: () => root,
        path: '/posts',
        component: Outlet,
        pendingComponent: LoadingHome,
      })
      return createRouter({
        routeTree: root.addChildren([
          createRoute({
            getParentRoute: () => root,
            path: '/',
            component: () => <p>Home</p>,
            pendingComponent: getPendingUi(),
          }),
          createRoute({
            getParentRoute: () => root,
            path: '/settings',
            loader: () => new Promise((resolve) => setTimeout(resolve, 20)),
            component: () => <p>Settings</p>,
          }),
          posts.addChildren([
            createRoute({ getParentRoute: () => posts, path: '$postId' }),
          ]),
        ]),
        history: createMemoryHistory({ initialEntries: [initialEntry] }),
        isServer,
        isShell: isServer,
      })
    }
    const { container, mount } = await hydrateApp(makeRouter, '/', url)
    const views = [container.textContent]
    const observer = new MutationObserver(() => {
      views.push(container.textContent)
    })
    observer.observe(container, { childList: true, subtree: true })
    onTestFinished(() => observer.disconnect())
    const header = container.querySelector('header')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    mount()
    await vi.waitFor(() => expect(views.at(-1)).toBe(`Header${content}`))

    // The pending UI stays until there is something else to show.
    expect([...new Set(views)]).toEqual([
      'HeaderLoading home',
      `Header${content}`,
    ])
    const view = container.querySelector('p')
    expect(view).not.toHaveClass('skeleton')
    expect(view).not.toHaveAttribute('aria-busy')
    expect(container.querySelector('header')).toBe(header)
    const messages = [...error.mock.calls, ...warn.mock.calls].map(String)
    expect(messages.filter((message) => /mismatch/i.test(message))).toEqual([])
  })
})
