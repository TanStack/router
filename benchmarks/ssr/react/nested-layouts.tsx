import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import {
  Outlet,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  rootRouteId,
  useMatch,
  useMatches,
} from '@tanstack/react-router'
import {
  RouterServer,
  attachRouterServerSsrUtils,
  renderRouterToString,
} from '@tanstack/react-router/ssr/server'
import { isCodSpeedAnalysis } from '../../cpu-simulation'
import { ssrBench } from '../bench'
import type { AnyRoute, AnyRouter } from '@tanstack/react-router'

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    breadcrumb?: string
  }
}

export function nestedLayoutBench(
  scenario:
    | 'outlets'
    | 'useMatches'
    | 'useMatch from'
    | 'useMatch nearest'
    | 'useMatch bound'
    | 'useMatch bound selected',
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

    const from = index === 0 ? rootRouteId : '/section'.repeat(index)
    const api = getRouteApi<string, AnyRouter>(from)
    function BoundLayout() {
      return render(api.useMatch<AnyRouter>().staticData.breadcrumb)
    }

    function SelectedLayout() {
      return render(
        api.useMatch<AnyRouter, string | undefined>({
          select: (match) => match.staticData.breadcrumb,
        }),
      )
    }

    function TargetedLayout() {
      return render(useMatch<AnyRouter, string>({ from }).staticData.breadcrumb)
    }

    function NearestLayout() {
      return render(useMatch({ strict: false }).staticData.breadcrumb)
    }

    return {
      staticData,
      component: {
        outlets: OutletLayout,
        useMatches: MatchesLayout,
        'useMatch from': TargetedLayout,
        'useMatch nearest': NearestLayout,
        'useMatch bound': BoundLayout,
        'useMatch bound selected': SelectedLayout,
      }[scenario],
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
        // End the previous warmup's job before setting up the next render.
        if (isCodSpeedAnalysis()) {
          await setImmediate()
        }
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
