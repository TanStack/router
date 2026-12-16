import assert from 'node:assert/strict'
import {
  Outlet,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useMatches,
} from '@tanstack/react-router'
import {
  RouterServer,
  attachRouterServerSsrUtils,
  renderRouterToString,
} from '@tanstack/react-router/ssr/server'
import { ssrBench } from '../bench'
import type { AnyRoute, AnyRouter } from '@tanstack/react-router'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    breadcrumb?: string
  }
}

export function nestedLayoutBench(
  scenario: 'outlets' | 'useMatches',
  depth: number,
) {
  const breadcrumbs = Array.from({ length: depth }, (_, index) =>
    index === 0 ? 'Home' : `Section ${index}`,
  )

  function layout(index: number) {
    const staticData = { breadcrumb: breadcrumbs[index]! }

    function render(breadcrumb: string | undefined) {
      return (
        <section>
          <h2>{breadcrumb}</h2>
          {index + 1 < depth && <Outlet />}
        </section>
      )
    }

    function MatchesLayout() {
      return render(useMatches()[index]!.staticData.breadcrumb)
    }

    function OutletLayout() {
      return render(staticData.breadcrumb)
    }

    return {
      staticData,
      component: scenario === 'useMatches' ? MatchesLayout : OutletLayout,
    }
  }

  const routeTree = createRootRoute(layout(0))
  let parent: AnyRoute = routeTree
  for (let index = 1; index < depth; index++) {
    const parentRoute = parent
    const child = createRoute({
      getParentRoute: () => parentRoute,
      path: 'section',
      ...layout(index),
    })
    parentRoute.addChildren([child])
    parent = child
  }

  const path = '/section'.repeat(depth - 1)
  const responseHeaders = new Headers()
  let router: AnyRouter
  let response: Response
  ssrBench(
    `ssr nested ${scenario} (react, ${depth} matches)`,
    async () => {
      response = await renderRouterToString({
        router,
        responseHeaders,
        children: <RouterServer router={router} />,
      })
    },
    {
      async beforeEach() {
        router = createRouter({
          routeTree,
          history: createMemoryHistory({ initialEntries: [path] }),
          isServer: true,
        })
        attachRouterServerSsrUtils({ router, manifest: undefined })
        router.serverSsr!.disableHydration()
        await router.load()
      },
      async afterEach() {
        router.history.destroy()
        assert.equal(response.status, 200)
        assert.equal(router.state.matches.length, depth)
        const html = await response.text()
        assert.deepEqual(
          Array.from(html.matchAll(/<h2>(.*?)<\/h2>/g), (match) => match[1]),
          breadcrumbs,
        )
      },
    },
  )
}
