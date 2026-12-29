import { expect } from 'vitest'
import {
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  attachRouterServerSsrUtils,
  transformReadableStreamWithRouter,
} from '@tanstack/react-router/ssr/server'
import { isCodSpeedAnalysis } from '../../../../cpu-simulation'
import { ssrBench } from '../../../bench'

const encoder = new TextEncoder()
const close = '</body></html>'

async function prepareStream() {
  const late = createControlledPromise<string>()
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory(),
    dehydrate: () => ({ late }),
  })
  const ssr = attachRouterServerSsrUtils({ router, manifest: undefined })
  await ssr.dehydrate()
  const boundary = ssr.takeInitialHydrationScriptTags()!.boundary!
  // Keep serialization pending through all 64 patches, including the last close.
  ssr.onRenderFinished(() => late.resolve('after-patches'))

  const shell = `<!doctype html><html><head><title>App</title></head><body><script>${boundary.children}</script>`
  const chunks = [
    encoder.encode(shell),
    ...Array.from({ length: 64 }, () => [
      encoder.encode('<script>applyPatch()</'),
      encoder.encode('script>'),
    ]).flat(),
    encoder.encode(close),
  ]
  let index = 0
  function transform() {
    const input = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index < chunks.length) {
          controller.enqueue(chunks[index++]!)
        } else {
          controller.close()
        }
      },
    })
    return transformReadableStreamWithRouter(router, input, {
      rendererSafePoint: 'script-close',
    })
  }
  return { shell, transform }
}

let stream = await prepareStream()
const html = await new Response(stream.transform()).text()
const prefix = stream.shell + '<script>applyPatch()</script>'.repeat(64)
expect(html.slice(0, prefix.length)).toBe(prefix)
expect(html.slice(prefix.length)).toMatch(
  /^<script>[^<]*after-patches[^<]*<\/script><\/body><\/html>$/,
)

export let benchmarkSink = 0
ssrBench(
  '64 React patch closes split after </',
  async () => {
    const reader = stream.transform().getReader()
    let totalBytes = 0
    for (;;) {
      const result = await reader.read()
      if (result.done) {
        benchmarkSink = totalBytes
        return
      }
      totalBytes += result.value.byteLength
    }
  },
  {
    async beforeEach() {
      // CodSpeed collects before measurement but not between warmup drains.
      if (isCodSpeedAnalysis()) {
        global.gc!()
      }
      stream = await prepareStream()
    },
  },
)
