import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createElement } from 'react'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  attachRouterServerSsrUtils,
  renderRouterToStream,
} from '@tanstack/react-router/ssr/server'
import { ssrBench } from '../../../bench'
import type { AnyRouter } from '@tanstack/react-router'

const paragraphs = Array.from(
  { length: 64 },
  (_, index) => index + ': ' + 'Streaming a complete page. '.repeat(64),
)
const children = createElement(
  'main',
  null,
  paragraphs.map((text, key) => createElement('p', { key }, text)),
)
const expected =
  '<main>' + paragraphs.map((p) => '<p>' + p + '</p>').join('') + '</main>'
const routeTree = createRootRoute()
const responseHeaders = new Headers()
let router: AnyRouter
let request: Request
let html: string

ssrBench(
  'ssr held readable document (react)',
  async () => {
    const { response } = await renderRouterToStream({
      request,
      router,
      responseHeaders,
      children,
    })
    html = await response.text()
  },
  {
    beforeEach() {
      request = new Request('http://localhost/', {
        headers: { 'user-agent': 'Googlebot' },
      })
      router = createRouter({
        routeTree,
        history: createMemoryHistory(),
        isServer: true,
      })
      attachRouterServerSsrUtils({
        router,
        manifest: undefined,
      }).disableHydration()
    },
    async afterEach() {
      router.history.destroy()
      assert.equal(html, expected)
      assert.equal(router.serverSsr, undefined)
      // Let React's scheduled preload work finish between documents.
      await setImmediate()
    },
  },
)
