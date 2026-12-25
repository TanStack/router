import * as React from 'react'
import { act } from '@testing-library/react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { createControlledPromise } from '@tanstack/router-core'
import { dehydrateSsrMatchId } from '../../router-core/src/ssr/ssr-match-id'
import { hydrate } from '../src/ssr/client'
import {
  Await,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '../src'
import type { TsrSsrGlobal } from '../src/ssr/client'

declare global {
  interface Window {
    $_TSR?: TsrSsrGlobal
  }
}

afterEach(() => {
  window.$_TSR = undefined
  document.body.innerHTML = ''
})

/** The server has rendered `/`, the browser still loads its route file. */
async function openHome({
  ssr = true,
  isLoaded,
}: { ssr?: boolean | 'data-only'; isLoaded?: boolean } = {}) {
  const homeFile = createControlledPromise<void>()
  const homeData = createControlledPromise<string>()
  const makeRouter = (isServer: boolean) => {
    const Home = () => <main>Home</main>
    const root = createRootRoute({ component: Outlet })
    const home = createRoute({
      getParentRoute: () => root,
      path: '/',
      ssr,
      loader: () => (isServer ? 'server data' : homeData),
      component: isServer
        ? Home
        : lazyRouteComponent(() => homeFile.then(() => ({ default: Home }))),
    })
    const login = createRoute({
      getParentRoute: () => root,
      path: '/login',
      component: () => <main>Login</main>,
    })
    return createRouter({
      routeTree: root.addChildren([home, login]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
      isServer,
    })
  }

  const server = makeRouter(true)
  await server.load()
  const container = document.createElement('div')
  container.innerHTML = renderToString(<RouterProvider router={server} />)
  document.body.append(container)
  window.$_TSR = {
    router: {
      manifest: { routes: {} },
      dehydratedData: {},
      matches: server.stores.matches.get().map((match) => ({
        i: dehydrateSsrMatchId(match.id),
        u: match.updatedAt,
        s: match.status,
        l: match.loaderData,
        ssr: match.ssr,
      })),
    },
    h: vi.fn(),
    e: vi.fn(),
    c: vi.fn(),
    p: vi.fn(),
    buffer: [],
    initialized: false,
  }

  const router = makeRouter(false)
  if (isLoaded) {
    homeFile.resolve()
    homeData.resolve('client data')
    // For example an auth client that reports a stored session.
    await router.invalidate()
  }
  const hydration = hydrate(router)
  let app!: ReturnType<typeof hydrateRoot>
  await act(async () => {
    app = hydrateRoot(
      container,
      <Await promise={hydration}>
        {() => <RouterProvider router={router} />}
      </Await>,
      { onRecoverableError: () => {} },
    )
  })
  onTestFinished(() => act(() => app.unmount()))
  return { router, container, hydration, homeFile, homeData }
}

test.each([
  ['router.invalidate()', 'Home'],
  ['router.navigate()', 'Login'],
])('shows one page after %s during hydration', async (action, page) => {
  const { router, container, hydration, homeFile, homeData } = await openHome()

  // For example an auth client that reports the user's session.
  await act(async () => {
    void (action === 'router.invalidate()'
      ? router.invalidate()
      : router.navigate({ to: '/login' }))
  })
  await act(async () => {
    homeFile.resolve()
    homeData.resolve('client data')
    await hydration
    await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  })

  expect(
    Array.from(container.querySelectorAll('main'), (main) => main.innerHTML),
  ).toEqual([page])
})

test('opens another page while the file of the page from the server loads', async () => {
  const { router, container, hydration } = await openHome()

  await act(async () => {
    void router.navigate({ to: '/login' })
    await hydration
  })

  expect(
    Array.from(container.querySelectorAll('main'), (main) => main.innerHTML),
  ).toEqual(['Login'])
})

test('loads the URL that the user opened while such a page was loading', async () => {
  const { router, hydration, homeFile, homeData } = await openHome()
  await act(async () => {
    void router.invalidate()
    homeFile.resolve()
  })

  // The browser follows a plain <a href="#pricing"> without the app.
  await act(async () => router.history.push('/#pricing'))
  await act(async () => {
    homeData.resolve('client data')
    await hydration
  })

  await act(() =>
    vi.waitFor(() => {
      expect(router.state.resolvedLocation?.hash).toBe('pricing')
    }),
  )
  expect(router.state.location.hash).toBe('pricing')
})

test.each([false, 'data-only'] as const)(
  'loads what the server left open although a load was done before, ssr: %s',
  async (ssr) => {
    const { container, hydration } = await openHome({ ssr, isLoaded: true })
    await act(() => hydration)

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toBe('Home')
      }),
    )
  },
)
