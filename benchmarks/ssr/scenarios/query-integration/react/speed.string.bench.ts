import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createElement as h } from 'react'
import { QueryClient, queryOptions, useQuery } from '@tanstack/react-query'
import {
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import {
  RouterServer,
  attachRouterServerSsrUtils,
  renderRouterToString,
} from '@tanstack/react-router/ssr/server'
import { ssrBench } from '../../../bench'
import type { AnyRouter } from '@tanstack/react-router'

const items = Array.from({ length: 64 }, (_, index) => `query-item-${index}`)
const itemsQuery = queryOptions({
  queryKey: ['items'],
  queryFn: () => items,
  staleTime: Infinity,
})

const routeTree = createRootRoute({
  component: function Page() {
    const { data } = useQuery(itemsQuery)
    return h(
      'html',
      null,
      h(
        'body',
        null,
        data!.map((item) => h('p', { key: item }, item)),
        h(Scripts),
      ),
    )
  },
})

let router: AnyRouter
let html: string

ssrBench(
  'ssr query integration string (react)',
  async () => {
    const response = await renderRouterToString({
      router,
      responseHeaders: new Headers(),
      children: h(RouterServer, { router }),
    })
    html = await response.text()
  },
  {
    async beforeEach() {
      const queryClient = new QueryClient()
      queryClient.setQueryData(itemsQuery.queryKey, items)
      router = createRouter({
        routeTree,
        history: createMemoryHistory(),
        isServer: true,
      })
      setupRouterSsrQueryIntegration({ router, queryClient })
      attachRouterServerSsrUtils({ router, manifest: undefined })
      await router.load()
      await router.serverSsr!.dehydrate()
    },
    async afterEach() {
      router.history.destroy()
      const [body, payload] = html.split('$_TSR.router=')
      for (const item of items) {
        assert.ok(body!.includes(`<p>${item}</p>`))
        assert.ok(payload!.includes(`"${item}"`))
      }
      assert.ok(html.endsWith('</body></html>'))
      assert.equal(router.serverSsr, undefined)
      await setImmediate()
    },
  },
)
