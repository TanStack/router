import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { act } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'
import { createViewCacheOutlet } from '../../src/viewCache'
import type { Root } from 'react-dom/client'

test('server renders route content inside a visible Activity', async () => {
  const rootRoute = createRootRoute()
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: 'layout',
    component: () => (
      <main>
        <Outlet />
      </main>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      layoutRoute.addChildren([
        createRoute({
          getParentRoute: () => layoutRoute,
          path: '/',
          component: () => <p>home</p>,
        }),
      ]),
    ]),
    outlet: createViewCacheOutlet(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
  })
  await router.load()

  expect(renderToString(<RouterProvider router={router} />)).toBe(
    '<!--&--><!--$--><main><!--&--><p>home</p><!--/&--></main><!--/$--><!--/&-->',
  )
})

describe('hydrates the server tree', () => {
  function Id({ name }: { name: string }) {
    return <i data-name={name}>{React.useId()}</i>
  }

  const createAppRouter = (path: string, isServer: boolean) => {
    const rootRoute = createRootRoute()
    const layoutRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/app',
      component: () => (
        <main>
          <Id name="layout" />
          <Outlet />
        </main>
      ),
      notFoundComponent: () => <Id name="not-found" />,
    })
    return createRouter({
      routeTree: rootRoute.addChildren([
        layoutRoute.addChildren([
          createRoute({
            getParentRoute: () => layoutRoute,
            path: '/',
            component: () => <Id name="home" />,
          }),
        ]),
      ]),
      outlet: createViewCacheOutlet(),
      history: createMemoryHistory({ initialEntries: [path] }),
      isServer,
    })
  }

  const ids = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('i'), (i) => [
      i.dataset.name,
      i.textContent,
    ])

  test.each([
    ['/app', ['layout', 'home']],
    ['/app/missing', ['layout', 'not-found']],
  ])('keeps useId() values for %s', async (path, names) => {
    const server = createAppRouter(path, true)
    await server.load()
    const container = document.createElement('div')
    container.innerHTML = renderToString(<RouterProvider router={server} />)
    document.body.appendChild(container)
    const serverIds = ids(container)
    expect(serverIds.map(([name]) => name)).toEqual(names)

    const client = createAppRouter(path, false)
    await client.load()
    client.ssr = { manifest: { routes: {} } }
    const onRecoverableError = vi.fn()
    let root: Root | undefined
    await act(async () => {
      root = hydrateRoot(container, <RouterProvider router={client} />, {
        onRecoverableError,
      })
    })
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(ids(container)).toEqual(serverIds)
    root!.unmount()
    container.remove()
  })
})
