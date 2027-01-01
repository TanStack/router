// @vitest-environment node

import { setImmediate as nextTurn } from 'node:timers/promises'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Suspense } from 'react'
import { expect, test } from 'vitest'
import { QueryClient, useSuspenseQuery } from '@tanstack/react-query'
import {
  Await,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  RouterServer,
  createRequestHandler,
  renderRouterToStream,
} from '@tanstack/react-router/ssr/server'
import { setupRouterSsrQueryIntegration } from '../src'
import type { AnyRouter } from '@tanstack/react-router'

// Skipped by default, like the other tests that depend on garbage collections.
const testMemory = test.runIf(process.env.RUN_SSR_GC_TESTS === '1')

setFlagsFromString('--expose-gc')
const gc: (options: { type: 'minor' | 'major' }) => void = runInNewContext('gc')

const later = (value: string) =>
  new Promise<string>((resolve) => setTimeout(resolve, 1, value))

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <html>
      <body>
        <Outlet />
      </body>
    </html>
  ),
})
const pageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/page',
  loader: ({ context }) => {
    context.queryClient.setQueryData(['loaded'], 'loaded query')
    return { title: 'loader', deferred: later('deferred value') }
  },
  component: Page,
  errorComponent: () => 'failed',
})
const routeTree = rootRoute.addChildren([pageRoute])

function Page() {
  const { title, deferred } = pageRoute.useLoaderData()
  return (
    <>
      <h1>{title}</h1>
      <Suspense>
        <Await promise={deferred}>{(value: string) => <p>{value}</p>}</Await>
        <Streamed />
      </Suspense>
    </>
  )
}
function Streamed() {
  const { data } = useSuspenseQuery({
    queryKey: ['streamed'],
    queryFn: () => later('streamed query'),
  })
  return <p>{data}</p>
}

async function requestDocument() {
  let routerRef!: WeakRef<AnyRouter>
  const handle = createRequestHandler({
    request: new Request('http://localhost/page'),
    createRouter: () => {
      const queryClient = new QueryClient()
      const router = createRouter({ routeTree, context: { queryClient } })
      setupRouterSsrQueryIntegration({ router, queryClient })
      routerRef = new WeakRef<AnyRouter>(router)
      return router
    },
  })
  const response = await handle(({ request, router, responseHeaders }) =>
    renderRouterToStream({
      request,
      router,
      responseHeaders,
      children: <RouterServer router={router} />,
    }),
  )
  const html = await response.text()
  // The next request of a server starts in another turn of the event loop.
  await nextTurn()
  return { html, routerRef }
}

testMemory(
  'a finished request is freed without a full garbage collection',
  async () => {
    // V8 keeps the first instances of every class.
    for (let i = 0; i < 20; i++) {
      const { html } = await requestDocument()
      for (const text of ['loader', 'deferred value', 'streamed query']) {
        expect(html).toContain(text)
      }
    }
    // Now, so that no full collection starts by itself.
    gc({ type: 'major' })

    const finished: Array<WeakRef<AnyRouter>> = []
    for (let i = 0; i < 10; i++) {
      finished.push((await requestDocument()).routerRef)
    }
    // A server reclaims most memory with frequent, cheap collections like these.
    for (let i = 0; i < 3; i++) {
      gc({ type: 'minor' })
      await nextTurn()
    }

    // React keeps the last request.
    const survivors = finished.filter((router) => router.deref())
    expect(survivors.length).toBeLessThan(4)
  },
)
