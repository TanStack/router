import { createContext, runInContext } from 'node:vm'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { act, within } from '@testing-library/react'
import { expect, onTestFinished, test, vi } from 'vitest'
import { hydrate } from '../src/ssr/client'
import { attachRouterServerSsrUtils } from '../src/ssr/server'
import {
  Link,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  retainSearchParams,
} from '../src'
import type { AnyRouter } from '../src'

/**
 * Puts the document that `server` renders into the page and hydrates it with
 * `client`. The app is only mounted by the returned function.
 */
async function openDocument(server: AnyRouter, client: AnyRouter) {
  const container = document.createElement('div')
  document.body.append(container)
  const messages = vi.spyOn(console, 'error').mockImplementation(() => {})
  let root: ReturnType<typeof hydrateRoot> | undefined
  onTestFinished(async () => {
    await act(() => root?.unmount())
    server.serverSsr?.cleanup()
    server.history.destroy()
    client.history.destroy()
    vi.unstubAllGlobals()
    messages.mockRestore()
    container.remove()
  })
  attachRouterServerSsrUtils({ router: server, manifest: { routes: {} } })
  await server.load()
  await server.serverSsr!.dehydrate()
  container.innerHTML = renderToString(<RouterProvider router={server} />)
  const bootstrap = createContext({
    document: { currentScript: document.createElement('script') },
  })
  bootstrap.self = bootstrap
  const scripts = server.serverSsr!.takeInitialHydrationScriptTags()!
  for (const { children } of scripts.before) {
    runInContext(children!, bootstrap)
  }
  vi.stubGlobal('$_TSR', bootstrap.$_TSR)
  await hydrate(client)
  return {
    page: within(container),
    messages,
    mount: () =>
      act(() => {
        root = hydrateRoot(container, <RouterProvider router={client} />, {
          onRecoverableError: messages,
        })
      }),
  }
}

test.each([
  {
    name: 'a shell',
    options: { isShell: true },
    url: '/about#section',
    active: ['about'],
    next: '/about?page=2#section',
  },
  {
    name: 'a prerendered page',
    options: { isPrerendering: true },
    url: '/?page=2',
    active: ['any hash'],
    next: '/?page=3',
  },
  {
    name: 'a page with a hash',
    options: {},
    url: '/#section',
    active: ['home', 'any hash'],
    next: '/?page=2#section',
  },
])(
  'the links of $name follow the URL that it is used for',
  async ({ options, url, active, next }) => {
    const states = vi.fn(({ isActive }: { isActive: boolean }) => (
      <span>{isActive ? 'active' : 'inactive'}</span>
    ))
    const routes = () => {
      const root = createRootRoute({
        validateSearch: (search: { page?: number }) => search,
        component: () => (
          <>
            <Link to="/" activeOptions={{ exact: true }} data-testid="home">
              {states}
            </Link>
            <Link to="/about" data-testid="about">
              {states}
            </Link>
            <Link
              to="/"
              hash
              activeOptions={{
                exact: true,
                includeHash: true,
                includeSearch: false,
              }}
              data-testid="any hash"
            >
              {states}
            </Link>
            <Link
              to="."
              search={({ page = 1 }) => ({ page: page + 1 })}
              hash
              data-testid="next"
            >
              Next
            </Link>
            <Outlet />
          </>
        ),
      })
      const page = (path: string) =>
        createRoute({ getParentRoute: () => root, path, component: () => path })
      return root.addChildren([page('/'), page('/about')])
    }
    const server = createRouter({
      routeTree: routes(),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: true,
      ...options,
    })
    const client = createRouter({
      routeTree: routes(),
      history: createMemoryHistory({ initialEntries: [url] }),
    })
    const { page, messages, mount } = await openDocument(server, client)
    const names = ['home', 'about', 'any hash']
    const links = names.map((name) => page.getByTestId(name))
    const expectActive = (expected: Array<string>) => {
      names.forEach((name, i) => {
        const isActive = expected.includes(name)
        expect(page.getByTestId(name)).toBe(links[i])
        expect(links[i]!.textContent).toBe(isActive ? 'active' : 'inactive')
        expect(links[i]!.getAttribute('aria-current')).toBe(
          isActive ? 'page' : null,
        )
        expect(links[i]!.className).toBe(isActive ? 'active' : '')
      })
    }
    expectActive(['home', 'any hash'])
    expect(page.getByTestId('next')).toHaveAttribute('href', '/?page=2')
    await mount()
    expectActive(active)
    expect(page.getByTestId('next')).toHaveAttribute('href', next)
    expect(messages).not.toHaveBeenCalled()
  },
)

// Issue #8233
test.each(['pending', 'committed', 'masked reload'])(
  'links that hydrate late start with what the server has rendered: %s',
  async (phase) => {
    const loader = createControlledPromise<void>()
    const chunk = createControlledPromise<{ default: typeof Footer }>()
    function Footer() {
      return (
        <footer>
          <Link to="/" activeOptions={{ exact: true }}>
            Home
          </Link>
          <Link to="/about" hash>
            About
          </Link>
          <Link to="." hash="details">
            Details
          </Link>
        </footer>
      )
    }
    function routes(LateFooter: React.ComponentType) {
      const root = createRootRoute({
        validateSearch: (search) => search,
        search: {
          middlewares: [
            retainSearchParams<Record<string, unknown>>(['filter']),
          ],
        },
        component: () => (
          <>
            <Link to="/about" hash={phase === 'committed' ? 'section' : ''}>
              Open about
            </Link>
            <Outlet />
            <React.Suspense fallback={null}>
              <LateFooter />
            </React.Suspense>
          </>
        ),
      })
      return root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: '/',
          component: () => <p>Landing</p>,
        }),
        createRoute({
          getParentRoute: () => root,
          path: '/about',
          loader: () => loader,
          component: () => <p>About page</p>,
        }),
      ])
    }

    const history = createMemoryHistory({
      initialEntries: [phase === 'committed' ? '/#section' : '/'],
    })
    const masked = phase === 'masked reload'
    if (masked) {
      const previous = createRouter({ history, routeTree: routes(Footer) })
      await previous.load()
      await previous.navigate({
        to: '/',
        search: { filter: 'red' },
        mask: { to: '/', search: { filter: undefined } },
      })
      expect(history.location.href).toBe('/')
    }
    const server = createRouter({
      routeTree: routes(Footer),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer: true,
    })
    const client = createRouter({
      history,
      routeTree: routes(React.lazy(() => chunk)),
    })
    const { page, messages, mount } = await openDocument(server, client)
    const details = page.getByText('Details')
    await mount()
    if (!masked) {
      await act(() => page.getByText('Open about').click())
      expect(client.state.location.pathname).toBe('/about')
      expect(client.state.status).toBe('pending')
      if (phase === 'committed') {
        await act(async () => {
          loader.resolve()
          await loader
        })
        expect(page.getByText('About page')).toBeInTheDocument()
      }
    }
    expect(details).toHaveAttribute('href', '/#details')
    expect(page.getByText('Home')).toHaveAttribute('aria-current', 'page')

    await act(async () => {
      chunk.resolve({ default: Footer })
      await chunk
    })
    expect(page.getByText('Details')).toBe(details)
    if (phase === 'committed') {
      expect(page.getByText('About')).toHaveAttribute('href', '/about#section')
    }
    expect(page.getByText(masked ? 'Home' : 'About')).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(page.getByText(masked ? 'About' : 'Home')).not.toHaveAttribute(
      'data-status',
    )
    const href = details.getAttribute('href')
    expect(href).toBe(masked ? '/?filter=red#details' : '/about#details')
    await act(async () => {
      details.click()
      loader.resolve()
      await loader
    })
    expect(client.state.resolvedLocation?.href).toBe(href)
    expect(messages).not.toHaveBeenCalled()
  },
)

test('only hash-sensitive links need a second hydration render', async () => {
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: '/target' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/target#section'] }),
  })
  await router.load()
  const serverRouter = createRouter({
    routeTree: router.routeTree,
    history: createMemoryHistory({ initialEntries: ['/target'] }),
    isServer: true,
  })
  await serverRouter.load()
  const ordinary = vi.fn(({ isActive }: { isActive: boolean }) =>
    String(isActive),
  )
  const hashSensitive = vi.fn(({ isActive }: { isActive: boolean }) =>
    String(isActive),
  )
  const tree = (includeHash = false, contextRouter = router) => (
    <RouterContextProvider router={contextRouter}>
      <Link
        to="/target"
        hash="other"
        activeOptions={{ includeHash }}
        activeProps={{ title: 'active' }}
        inactiveProps={{ title: 'inactive' }}
        data-testid="ordinary"
      >
        {ordinary}
      </Link>
      <Link
        to="/target"
        hash="section"
        activeOptions={{ includeHash: true }}
        activeProps={{ title: 'active' }}
        inactiveProps={{ title: 'inactive' }}
        data-testid="hash"
      >
        {hashSensitive}
      </Link>
    </RouterContextProvider>
  )
  const container = document.createElement('div')
  document.body.append(container)
  container.innerHTML = renderToString(tree(false, serverRouter))
  expect(container.querySelector('[data-testid="ordinary"]')?.textContent).toBe(
    'true',
  )
  expect(container.querySelector('[data-testid="hash"]')?.textContent).toBe(
    'false',
  )
  ordinary.mockClear()
  hashSensitive.mockClear()
  const onRecoverableError = vi.fn()
  const diagnostics = vi.spyOn(console, 'error').mockImplementation(() => {})
  const serverAnchor = container.querySelector('[data-testid="ordinary"]')
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(() => {
      root = hydrateRoot(container, tree(), { onRecoverableError })
    })
    expect(ordinary).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="ordinary"]')).toBe(
      serverAnchor,
    )
    expect(hashSensitive.mock.calls.map(([state]) => state.isActive)).toEqual([
      false,
      true,
    ])
    expect(container.querySelector('[data-testid="hash"]')).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(container.querySelector('[data-testid="hash"]')).toHaveAttribute(
      'title',
      'active',
    )
    await act(() => root!.render(tree(true)))
    expect(
      container.querySelector('[data-testid="ordinary"]'),
    ).not.toHaveAttribute('aria-current')
    expect(container.querySelector('[data-testid="ordinary"]')).toHaveAttribute(
      'title',
      'inactive',
    )
    await act(() => root!.render(tree(false)))
    expect(container.querySelector('[data-testid="ordinary"]')).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(diagnostics).not.toHaveBeenCalled()
  } finally {
    await act(() => root?.unmount())
    router.history.destroy()
    serverRouter.history.destroy()
    diagnostics.mockRestore()
    container.remove()
  }
})

test('hash-sensitive links retain the server snapshot in a delayed hydration boundary', async () => {
  const rootRoute = createRootRoute()
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/target' }),
  ])
  const serverRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/target'] }),
    isServer: true,
  })
  const clientRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/target#section'] }),
  })
  await Promise.all([serverRouter.load(), clientRouter.load()])
  let ready = true
  let resolve!: () => void
  const pending = new Promise<void>((done) => {
    resolve = done
  })
  const ordinary = vi.fn(() => 'ordinary')
  const hashSensitive = vi.fn(({ isActive }: { isActive: boolean }) =>
    String(isActive),
  )
  function DeferredLinks() {
    if (!ready) {
      throw pending
    }
    return (
      <>
        <Link to="/target">{ordinary}</Link>
        <Link to="/target" hash="section" activeOptions={{ includeHash: true }}>
          {hashSensitive}
        </Link>
      </>
    )
  }
  const tree = (router: typeof clientRouter) => (
    <RouterContextProvider router={router}>
      <React.Suspense fallback={<p>Loading</p>}>
        <DeferredLinks />
      </React.Suspense>
    </RouterContextProvider>
  )
  const container = document.createElement('div')
  document.body.append(container)
  container.innerHTML = renderToString(tree(serverRouter))
  const serverAnchor = container.querySelector('a')
  ordinary.mockClear()
  hashSensitive.mockClear()
  ready = false
  const onRecoverableError = vi.fn()
  const diagnostics = vi.spyOn(console, 'error').mockImplementation(() => {})
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(() => {
      root = hydrateRoot(container, tree(clientRouter), { onRecoverableError })
    })
    expect(ordinary).not.toHaveBeenCalled()
    expect(hashSensitive).not.toHaveBeenCalled()
    await act(async () => {
      ready = true
      resolve()
      await pending
    })
    expect(ordinary).toHaveBeenCalledTimes(1)
    expect(hashSensitive.mock.calls.map(([state]) => state.isActive)).toEqual([
      false,
      true,
    ])
    expect(container.querySelector('a')).toBe(serverAnchor)
    expect(container.querySelectorAll('a')[1]).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(diagnostics).not.toHaveBeenCalled()
  } finally {
    await act(() => root?.unmount())
    serverRouter.history.destroy()
    clientRouter.history.destroy()
    diagnostics.mockRestore()
    container.remove()
  }
})
