import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'
import { createActivityOutlet } from '../../src/activity'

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
    outlet: createActivityOutlet(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
  })
  await router.load()

  expect(renderToString(<RouterProvider router={router} />)).toBe(
    '<!--&--><!--$--><main><!--&--><p>home</p><!--/&--></main><!--/$--><!--/&-->',
  )
})
