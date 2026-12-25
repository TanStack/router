import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import {
  createRequestHandler,
  renderSsrHtmlResponse,
} from '@tanstack/router-core/ssr/server'
import { setupCoreRouterSsrQueryIntegration } from '../src'
import type { QueryClient } from '@tanstack/query-core'

export function createRouter(queryClient: QueryClient, isServer: boolean) {
  const rootRoute = new BaseRootRoute({})
  const router = new RouterCore(
    {
      isServer,
      routeTree: rootRoute.addChildren(
        ['/', '/login'].map(
          (path) => new BaseRoute({ getParentRoute: () => rootRoute, path }),
        ),
      ),
    },
    () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }),
  )
  setupCoreRouterSsrQueryIntegration({ router, queryClient })
  return router
}

/** Renders a page and returns the scripts that Router puts into it. */
export async function renderScripts(
  queryClient: QueryClient,
  render: () => Promise<unknown>,
) {
  let initial: Array<string> = []
  const handler = createRequestHandler({
    createRouter: () => createRouter(queryClient, true),
    request: new Request('http://localhost/'),
  })
  const response = await handler(({ router, responseHeaders }) =>
    renderSsrHtmlResponse({
      router,
      responseHeaders,
      render: async () => {
        const { before, boundary } =
          router.serverSsr!.takeInitialHydrationScriptTags()!
        initial = [...before, boundary!].map(({ children }) => children!)
        await render()
        return initial.map((source) => `<script>${source}</script>`).join('')
      },
    }),
  )
  const all = Array.from(
    (await response.text()).matchAll(/<script[^>]*>(.*?)<\/script>/gs),
    ([, source]) => source!,
  )
  return { initial, late: all.slice(initial.length) }
}
