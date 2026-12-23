import { expect } from 'vitest'
import * as historyModule from '../../../packages/history/dist/esm/index.js'
import { ssrBench } from '../bench'
import { getRouter } from './src/router'

// The import by path has the published type, without internal names.
const { createServerHistory } =
  historyModule as unknown as typeof import('@tanstack/history')

const href = '/a/b/c/d?q=router'
const origin = 'https://example.com'
const startOptions = { defaultSsr: undefined, serializationAdapters: [] }

function createRequestRouter(href: string, origin: string) {
  const router = getRouter()
  router.update({
    history: createServerHistory(href),
    isShell: false,
    isPrerendering: false,
    origin: router.options.origin ?? origin,
    ...startOptions,
    basepath: '/',
  })
  return router
}

// Prime the server's route-tree cache before measuring fresh requests.
const first = createRequestRouter('/first', 'https://first.example')
export let lastRouter = createRequestRouter(href, origin)
expect(lastRouter.isServer).toBe(true)
expect(lastRouter).not.toBe(first)
expect(lastRouter.routeTree).toBe(first.routeTree)
expect(lastRouter.routesById).toBe(first.routesById)
expect(lastRouter.history).not.toBe(first.history)
expect(lastRouter.options).not.toBe(first.options)
expect(lastRouter.origin).toBe(origin)
expect(lastRouter.state.location.href).toBe(href)
expect(first.origin).toBe('https://first.example')
expect(first.state.location.href).toBe('/first')

ssrBench('ssr server router construction and request update (react)', () => {
  for (let i = 0; i < 32; i++) {
    lastRouter = createRequestRouter(href, origin)
  }
})
