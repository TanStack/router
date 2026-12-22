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

test.each([
  ['router.invalidate()', 'Home'],
  ['router.navigate()', 'Login'],
])('shows one page after %s during hydration', async (action, page) => {
  // The route file of the server's page is still on its way.
  const homeFile = createControlledPromise<void>()
  const makeRouter = (isServer: boolean) => {
    const Home = () => <main>Home</main>
    const root = createRootRoute({ component: Outlet })
    const home = createRoute({
      getParentRoute: () => root,
      path: '/',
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

  // For example an auth client that reports the user's session.
  await act(async () => {
    void (action === 'router.invalidate()'
      ? router.invalidate()
      : router.navigate({ to: '/login' }))
  })
  await act(async () => {
    homeFile.resolve()
    await hydration
    await vi.waitFor(() => expect(router.state.status).toBe('idle'))
  })

  expect(
    Array.from(container.querySelectorAll('main'), (main) => main.innerHTML),
  ).toEqual([page])
})
