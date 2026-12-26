import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { Suspense, createElement as h } from 'react'
import {
  RouterContextProvider,
  Scripts,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  attachRouterServerSsrUtils,
  renderRouterToStream,
} from '@tanstack/react-router/ssr/server'
import { ssrBench } from '../../../bench'

const routeTree = createRootRoute()
const text = 'Streaming a document while waiting for more data. '.repeat(5120)

async function prepare() {
  const late = createControlledPromise<string>()
  const content = createControlledPromise<void>()
  const router = createRouter({
    routeTree,
    history: createMemoryHistory(),
    isServer: true,
    dehydrate: () => ({ late }),
  })
  const ssr = attachRouterServerSsrUtils({ router, manifest: undefined })
  await ssr.dehydrate()
  // A turn later, React's output is drained and only hydration holds the close.
  ssr.onRenderFinished(() => {
    void setImmediate().then(() => late.resolve('after-patch'))
  })
  function Article() {
    if (content.status === 'pending') {
      throw content
    }
    return h('article', null, text)
  }
  const { response } = await renderRouterToStream({
    router,
    request: new Request('http://localhost/'),
    responseHeaders: new Headers(),
    children: h(RouterContextProvider, {
      router,
      children: h(
        'html',
        null,
        h(
          'body',
          null,
          h(Suspense, { fallback: 'loading-article' }, h(Article)),
          h(Scripts),
        ),
      ),
    }),
  })
  return { response, content, router }
}

let stream = await prepare()
stream.content.resolve()
const html = await stream.response.text()
stream.router.history.destroy()
assert.ok(html.includes('loading-article'))
assert.ok(html.includes(`<article>${text}</article>`))
assert.ok(html.indexOf('after-patch') > html.lastIndexOf('$RC('))
assert.equal(
  html.indexOf('</body></html>'),
  html.length - '</body></html>'.length,
)

export let benchmarkSink = 0
ssrBench(
  'React Suspense patch with hydration pending through EOF',
  async () => {
    const reader = stream.response.body!.getReader()
    stream.content.resolve()
    let bytes = 0
    for (;;) {
      const result = await reader.read()
      if (result.done) {
        benchmarkSink = bytes
        return
      }
      bytes += result.value.byteLength
    }
  },
  {
    async beforeEach() {
      stream = await prepare()
    },
    async afterEach() {
      stream.router.history.destroy()
      await setImmediate()
    },
  },
)
