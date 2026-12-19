import { createContext, runInContext } from 'node:vm'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { act, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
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

test.each(['pending', 'committed', 'masked reload'])(
  'a late footer hydrates in place and follows the displayed link: %s',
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
    const container = document.createElement('div')
    document.body.append(container)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onRecoverableError = vi.fn()
    let root: ReturnType<typeof hydrateRoot> | undefined
    try {
      attachRouterServerSsrUtils({ router: server, manifest: { routes: {} } })
      await server.load()
      await server.serverSsr!.dehydrate()
      container.innerHTML = renderToString(<RouterProvider router={server} />)
      const bootstrap = createContext({
        document: { currentScript: document.createElement('script') },
      })
      bootstrap.self = bootstrap
      const scripts = server.serverSsr!.takeInitialHydrationScriptTags()!
      for (const tag of scripts.before) {
        runInContext(tag.children!, bootstrap)
      }
      vi.stubGlobal('$_TSR', bootstrap.$_TSR)
      await hydrate(client)
      const { getByText } = within(container)
      const details = getByText('Details')
      expect(details).toHaveAttribute('href', '/#details')
      await act(() => {
        root = hydrateRoot(container, <RouterProvider router={client} />, {
          onRecoverableError,
        })
      })
      if (!masked) {
        await act(() => getByText('Open about').click())
        expect(client.state.location.pathname).toBe('/about')
        expect(client.state.status).toBe('pending')
        if (phase === 'committed') {
          await act(async () => {
            loader.resolve()
            await loader
          })
          expect(getByText('About page')).toBeInTheDocument()
        }
      }
      expect(details).toHaveAttribute('href', '/#details')
      expect(getByText('Home')).toHaveAttribute('aria-current', 'page')
      await act(async () => {
        chunk.resolve({ default: Footer })
        await chunk
      })
      expect(getByText('Details')).toBe(details)
      if (phase === 'committed') {
        expect(getByText('About')).toHaveAttribute('href', '/about#section')
      }
      expect(getByText(masked ? 'Home' : 'About')).toHaveAttribute(
        'aria-current',
        'page',
      )
      expect(getByText(masked ? 'About' : 'Home')).not.toHaveAttribute(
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
      expect(onRecoverableError).not.toHaveBeenCalled()
      expect(errors).not.toHaveBeenCalled()
    } finally {
      await act(() => root?.unmount())
      server.serverSsr?.cleanup()
      server.history.destroy()
      history.destroy()
      vi.unstubAllGlobals()
      errors.mockRestore()
      container.remove()
    }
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
