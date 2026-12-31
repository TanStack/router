// @module-tag process
import { setImmediate } from 'node:timers/promises'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createControlledPromise } from '@tanstack/router-core'
import {
  attachRouterServerSsrUtils,
  createRequestHandler,
  normalizeSsrResponse,
} from '@tanstack/router-core/ssr/server'
import {
  RouterContextProvider,
  Scripts,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '../src'
import type { RouterManagedTag } from '@tanstack/router-core'
import type * as RouterSsrServer from '@tanstack/router-core/ssr/server'
import type * as VueServerRenderer from 'vue/server-renderer'

const rendererMocks = vi.hoisted(() => ({
  renderToWebStream: vi.fn(),
  renderToString: vi.fn(),
}))
const routerTransformMocks = vi.hoisted(() => ({
  readableOptions: vi.fn(),
}))

vi.mock('@tanstack/router-core/ssr/server', async (importOriginal) => {
  const actual = await importOriginal<typeof RouterSsrServer>()
  return {
    ...actual,
    transformReadableStreamWithRouter: (
      ...args: Parameters<typeof actual.transformReadableStreamWithRouter>
    ) => {
      routerTransformMocks.readableOptions(args[2])
      return actual.transformReadableStreamWithRouter(...args)
    },
  }
})

vi.mock('vue/server-renderer', async () => {
  const actual = await vi.importActual<typeof VueServerRenderer>(
    'vue/server-renderer',
  )
  return {
    ...actual,
    renderToWebStream: rendererMocks.renderToWebStream,
    renderToString: rendererMocks.renderToString,
  }
})

const actualVueServerRenderer = await vi.importActual<typeof VueServerRenderer>(
  'vue/server-renderer',
)

// Imported after mock so the wrapper picks up the mocked binding.
const { renderRouterToStream } = await import('../src/ssr/renderRouterToStream')

function unwrapResponse(
  result: Awaited<ReturnType<typeof renderRouterToStream>>,
) {
  return normalizeSsrResponse(result).response
}

afterEach(() => {
  rendererMocks.renderToWebStream.mockReset()
  rendererMocks.renderToString.mockReset()
  routerTransformMocks.readableOptions.mockReset()
  vi.restoreAllMocks()
})

async function buildRouter() {
  const rootRoute = createRootRoute({
    component: { template: '<div/>' } as any,
  })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: rootRoute,
  })
  router.isServer = true
  attachRouterServerSsrUtils({ router, manifest: undefined })
  await router.load()
  return router
}

function drainBody(response: Response) {
  const reader = response.body!.getReader()
  return (async () => {
    for (;;) {
      const { done } = await reader.read()
      if (done) return true
    }
  })().catch(() => true)
}

function createManualVueStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  const stream = new ReadableStream<Uint8Array>({
    start(nextController) {
      controller = nextController
    },
    cancel,
  })
  return { stream, controller, cancel }
}

function renderScript(tag: RouterManagedTag) {
  const attrs = tag.attrs ?? {}
  const id = attrs.id ? ` id="${attrs.id}"` : ''
  const nonce = attrs.nonce ? ` nonce="${attrs.nonce}"` : ''
  const streamPart =
    'data-tsr-stream-part' in attrs ? ' data-tsr-stream-part=""' : ''
  return `<script${id}${nonce}${streamPart}>${tag.children ?? ''}</script>`
}

const browser =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

test.each([
  { userAgent: 'Googlebot', streaming: { render: true }, progressive: true },
  { userAgent: 'Googlebot', streaming: undefined, progressive: false },
  {
    userAgent: browser,
    streaming: { render: false },
    progressive: false,
  },
])(
  'render $streaming for $userAgent streams independent hydration after Vue finishes',
  async ({ userAgent, streaming, progressive }) => {
    rendererMocks.renderToWebStream.mockImplementationOnce(
      actualVueServerRenderer.renderToWebStream,
    )
    rendererMocks.renderToString.mockImplementationOnce(
      actualVueServerRenderer.renderToString,
    )
    const content = createControlledPromise<string>()
    const unrelated = createControlledPromise<string>()
    const started = createControlledPromise<void>()
    const Deferred = defineComponent({
      async setup() {
        started.resolve()
        const value = await content
        return () => <span>{value}</span>
      },
    })
    const router = createRouter({
      routeTree: createRootRoute(),
      isServer: true,
      dehydrate: () => ({ content, unrelated }),
    })
    const pending = createRequestHandler({
      createRouter: () => router,
      request: new Request('http://localhost/', {
        headers: { 'User-Agent': userAgent },
        signal: AbortSignal.timeout(5000),
      }),
      ssr: { streaming },
    })((ctx) =>
      renderRouterToStream({
        ...ctx,
        App: {
          inheritAttrs: false,
          render: () => (
            <html>
              <body>
                <p>vue-shell</p>
                <RouterContextProvider router={router}>
                  <Scripts />
                </RouterContextProvider>
                <Deferred />
              </body>
            </html>
          ),
        },
      }),
    )

    try {
      await Promise.race([started, pending])
      const shell = await Promise.race([pending, setImmediate()])
      expect(shell instanceof Response).toBe(progressive)
      if (!progressive) {
        content.resolve('vue-resolved')
      }
      // The held path can finish Vue without first draining unrelated hydration.
      const response = await Promise.race([pending, setImmediate()])
      expect(response).toBeInstanceOf(Response)
      if (!response) {
        throw new Error('Vue did not release the completed document')
      }
      const decoder = new TextDecoder()
      let html = ''
      await response.body!.pipeTo(
        new WritableStream<Uint8Array>({
          write(chunk) {
            html += decoder.decode(chunk, { stream: true })
            if (content.status === 'pending' && html.includes('vue-shell')) {
              expect(html).not.toContain('vue-resolved')
              content.resolve('vue-resolved')
            }
            if (
              unrelated.status === 'pending' &&
              html.includes('<span>vue-resolved</span>')
            ) {
              expect(html).not.toContain('$_TSR.e()')
              unrelated.resolve('late-vue-router-value')
            }
          },
        }),
      )
      html += decoder.decode()
      expect(html.match(/<!DOCTYPE html>/g)).toHaveLength(1)
      expect(html.startsWith('<!DOCTYPE html><html')).toBe(true)
      expect(html).toContain('<p>vue-shell</p>')
      expect(html).toContain('<span>vue-resolved</span>')
      expect(html).toContain('late-vue-router-value')
      expect(html).toContain('$_TSR.e()')
      expect(html.endsWith('</body></html>')).toBe(true)
      expect(router.serverSsr).toBeUndefined()
    } finally {
      content.resolve('vue-resolved')
      unrelated.resolve('late-vue-router-value')
      router.serverSsr?.cleanup()
    }
  },
)

test.each(['abort', 'cancel', 'serialization failure'] as const)(
  'releases a held Vue document on %s after the initial HTML',
  async (outcome) => {
    const data = createControlledPromise<string>()
    const controller = new AbortController()
    const cleanup = vi.fn()
    const router = createRouter({
      routeTree: createRootRoute(),
      isServer: true,
      dehydrate: () => ({ data }),
    })
    const pending = createRequestHandler({
      createRouter: () => router,
      request: new Request('http://localhost/', {
        headers: { 'User-Agent': browser },
        signal: controller.signal,
      }),
      ssr: { streaming: { render: false } },
    })((ctx) => {
      router.serverSsr!.onCleanup(cleanup)
      const scripts = router.serverSsr!.takeInitialHydrationScriptTags()!
      const tags = [...scripts.before, scripts.boundary!]
        .map(renderScript)
        .join('')
      rendererMocks.renderToString.mockResolvedValueOnce(
        `<html><body><main>ready</main>${tags}</body></html>`,
      )
      return renderRouterToStream({ ...ctx, App: { render: () => null } })
    })
    try {
      const response = await Promise.race([pending, setImmediate()])
      if (!response) {
        throw new Error('The handler waited for unrelated hydration')
      }
      const reader = response.body!.getReader()
      const decoder = new TextDecoder()
      let html = ''
      while (!html.includes('<main>ready</main>')) {
        const chunk = await reader.read()
        expect(chunk.done).toBe(false)
        html += decoder.decode(chunk.value, { stream: true })
      }
      expect(cleanup).not.toHaveBeenCalled()
      if (outcome === 'cancel') {
        await reader.cancel('consumer gone')
      } else {
        const error = new Error('request gone')
        if (outcome === 'abort') {
          controller.abort(error)
        } else {
          vi.spyOn(console, 'error').mockImplementation(() => {})
          // @ts-expect-error Simulate an untyped producer returning a non-serializable value.
          data.resolve(() => {})
        }
        await expect(reader.closed).rejects.toEqual(
          outcome === 'abort' ? error : expect.any(Error),
        )
      }
      reader.releaseLock()
      expect(cleanup).toHaveBeenCalledExactlyOnceWith(false)
      expect(router.serverSsr).toBeUndefined()
    } finally {
      data.resolve('late')
      router.serverSsr?.cleanup()
    }
  },
)

describe('renderRouterToStream - sync setup failures', () => {
  test('bot string response preserves hydration scripts and cleans up', async () => {
    const router = await buildRouter()
    await router.serverSsr!.dehydrate()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const initialScripts = router.serverSsr!.takeInitialHydrationScriptTags()!
    expect(initialScripts.boundary).toBeUndefined()
    const renderedScripts = initialScripts.before.map(renderScript).join('')
    rendererMocks.renderToString.mockResolvedValueOnce(
      `<html><body><main>bot</main>${renderedScripts}</body></html>`,
    )

    const response = unwrapResponse(
      await renderRouterToStream({
        request: new Request('http://localhost/', {
          headers: { 'User-Agent': 'Googlebot' },
        }),
        router,
        responseHeaders: new Headers(),
        App: { template: '<div/>' } as any,
      }),
    )

    const html = await response.text()
    expect(html).toContain('$_TSR.e()')
    expect(html).not.toContain('$tsr-stream-boundary')
    expect(html.indexOf('$_TSR.e()')).toBeLessThan(html.indexOf('</body>'))
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  })

  test('request abort stops a bot wait and removes its temporary listener', async () => {
    rendererMocks.renderToString.mockImplementationOnce(
      () => new Promise<string>(() => {}),
    )
    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const abortController = new AbortController()
    const request = new Request('http://localhost/', {
      headers: { 'User-Agent': 'Googlebot' },
      signal: abortController.signal,
    })
    const addEventListener = vi.spyOn(request.signal, 'addEventListener')
    const reason = new Error('bot-request-gone')

    const responsePromise = renderRouterToStream({
      request,
      router,
      responseHeaders: new Headers(),
      App: { template: '<div/>' } as any,
    })
    await Promise.resolve()
    abortController.abort(reason)

    await expect(responsePromise).rejects.toBe(reason)
    // The shared abort waiter registers once; `{ once: true }` retires it.
    expect(
      addEventListener.mock.calls.filter(([type]) => type === 'abort'),
    ).toHaveLength(1)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  })

  test('an already-aborted bot request does not start string rendering', async () => {
    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const abortController = new AbortController()
    const reason = new Error('bot-already-gone')
    abortController.abort(reason)

    await expect(
      renderRouterToStream({
        request: new Request('http://localhost/', {
          headers: { 'User-Agent': 'Googlebot' },
          signal: abortController.signal,
        }),
        router,
        responseHeaders: new Headers(),
        App: { template: '<div/>' } as any,
      }),
    ).rejects.toBe(reason)

    expect(rendererMocks.renderToString).not.toHaveBeenCalled()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  })

  test('prepends one doctype without wrapping the renderer stream', async () => {
    const router = await buildRouter()
    await router.serverSsr!.dehydrate()
    const initialScripts = router.serverSsr!.takeInitialHydrationScriptTags()!
    const renderedScripts = [
      ...initialScripts.before,
      ...(initialScripts.boundary ? [initialScripts.boundary] : []),
    ]
      .map(renderScript)
      .join('')
    const appHtml = `<html><body><main>app</main>${renderedScripts}</body></html>`
    rendererMocks.renderToWebStream.mockReturnValueOnce(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(appHtml))
          controller.close()
        },
      }),
    )

    const response = unwrapResponse(
      await renderRouterToStream({
        request: new Request('http://localhost/'),
        router,
        responseHeaders: new Headers(),
        App: { template: '<div/>' } as any,
      }),
    )
    const html = await response.text()

    expect(html).toBe(`<!DOCTYPE html>${appHtml}`)
    expect(html.match(/<!DOCTYPE html>/g)).toHaveLength(1)
    expect(router.serverSsr).toBeUndefined()
  })

  test('already-aborted requests do not start the Vue producer', async () => {
    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const abortController = new AbortController()
    const reason = new Error('already-gone')
    abortController.abort(reason)

    await expect(
      renderRouterToStream({
        request: new Request('http://localhost/', {
          signal: abortController.signal,
        }),
        router,
        responseHeaders: new Headers(),
        App: { template: '<div/>' } as any,
      }),
    ).rejects.toBe(reason)

    expect(rendererMocks.renderToWebStream).not.toHaveBeenCalled()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  })

  test('an abort during producer setup rejects before a response', async () => {
    const abortController = new AbortController()
    const reason = new Error('reentrant-abort')
    rendererMocks.renderToWebStream.mockImplementationOnce(
      actualVueServerRenderer.renderToWebStream,
    )
    const router = await buildRouter()

    await expect(
      renderRouterToStream({
        request: new Request('http://localhost/', {
          signal: abortController.signal,
        }),
        router,
        responseHeaders: new Headers(),
        App: {
          setup() {
            abortController.abort(reason)
            return () => null
          },
        },
      }),
    ).rejects.toBe(reason)

    expect(router.serverSsr).toBeUndefined()
  })

  test('real synchronous renderer failure rejects before creating a response', async () => {
    const setupError = new Error('real-vue-setup-failure')
    rendererMocks.renderToWebStream.mockImplementationOnce(
      actualVueServerRenderer.renderToWebStream,
    )
    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const originalServerSsr = router.serverSsr!

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(
        renderRouterToStream({
          request: new Request('http://localhost/'),
          router,
          responseHeaders: new Headers(),
          App: {
            setup() {
              throw setupError
            },
          },
        }),
      ).rejects.toBe(setupError)

      expect(routerTransformMocks.readableOptions).not.toHaveBeenCalled()
      expect(cleanup).toHaveBeenCalledOnce()
      expect(router.serverSsr).toBeUndefined()
    } finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
      originalServerSsr.cleanup()
    }
  })

  test('an unhandled render error after setup errors the response body', async () => {
    rendererMocks.renderToWebStream.mockImplementationOnce(
      actualVueServerRenderer.renderToWebStream,
    )
    const router = await buildRouter()
    const gate = createControlledPromise<void>()
    const failure = new Error('late render')
    const Child = defineComponent({
      async setup() {
        await gate
        return () => {
          throw failure
        }
      },
    })
    const response = unwrapResponse(
      await renderRouterToStream({
        request: new Request('http://localhost/'),
        router,
        responseHeaders: new Headers(),
        App: {
          render: () => (
            <html>
              <body>
                <Child />
              </body>
            </html>
          ),
        },
      }),
    )
    const body = response.text()
    gate.resolve()
    await expect(body).rejects.toBe(failure)
    expect(router.serverSsr).toBeUndefined()
  })

  test('request abort drops later Vue writes and terminates the response', async () => {
    const vue = createManualVueStream()
    rendererMocks.renderToWebStream.mockReturnValueOnce(vue.stream)

    const router = await buildRouter()
    const abortController = new AbortController()
    const request = new Request('http://localhost/', {
      signal: abortController.signal,
    })
    const addEventListener = vi.spyOn(request.signal, 'addEventListener')
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const response = unwrapResponse(
        await renderRouterToStream({
          request,
          router,
          responseHeaders: new Headers(),
          App: { template: '<div/>' } as any,
        }),
      )

      expect(
        addEventListener.mock.calls.filter(([type]) => type === 'abort'),
      ).toHaveLength(1)
      const reason = new Error('client-gone')
      abortController.abort(reason)
      expect(response.body).not.toBeNull()

      expect(await drainBody(response)).toBe(true)
      expect(vue.cancel).toHaveBeenCalledWith(reason)
      expect(() =>
        vue.controller.enqueue(new TextEncoder().encode('<div/>')),
      ).toThrow()
    } finally {
      errorSpy.mockRestore()
      router.serverSsr?.cleanup()
    }
  })

  test('downstream cancellation stops Vue writes and cleans up once', async () => {
    const vue = createManualVueStream()
    rendererMocks.renderToWebStream.mockReturnValueOnce(vue.stream)

    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    const response = unwrapResponse(
      await renderRouterToStream({
        request: new Request('http://localhost/'),
        router,
        responseHeaders: new Headers(),
        App: { template: '<div/>' } as any,
      }),
    )

    await response.body!.cancel('consumer-gone')
    expect(vue.cancel).toHaveBeenCalledWith('consumer-gone')
    expect(() =>
      vue.controller.enqueue(new TextEncoder().encode('<div/>')),
    ).toThrow()
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  })

  test('a renderer buffer failure errors the response body', async () => {
    const renderError = new Error('vue-buffer-failed')
    rendererMocks.renderToWebStream.mockImplementationOnce(
      actualVueServerRenderer.renderToWebStream,
    )
    const router = await buildRouter()
    const cleanup = vi.spyOn(router.serverSsr!, 'cleanup')
    router.serverSsr!.disableHydration()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const response = unwrapResponse(
        await renderRouterToStream({
          request: new Request('http://localhost/'),
          router,
          responseHeaders: new Headers(),
          App: {
            ssrRender(_context: unknown, push: (value: unknown) => void) {
              push('<html><body>partial')
              push(Promise.reject(renderError))
            },
          } as any,
        }),
      )

      await expect(response.text()).rejects.toBe(renderError)
      expect(cleanup).toHaveBeenCalledOnce()
      expect(router.serverSsr).toBeUndefined()
    } finally {
      errorSpy.mockRestore()
      warnSpy.mockRestore()
      router.serverSsr?.cleanup()
    }
  })

  test('transferring/detaching the DOCTYPE chunk from one response does not corrupt later responses', async () => {
    const encoder = new TextEncoder()
    const decoder = new TextDecoder()

    const renderResponse = async (bodyHtml: string, hydrate: boolean) => {
      let resolveDeferred: ((value: string) => void) | undefined
      const deferred = hydrate
        ? new Promise<string>((resolve) => {
            resolveDeferred = resolve
          })
        : undefined
      const rootRoute = createRootRoute({
        loader: () => (deferred ? { deferred } : undefined),
        component: { template: '<div/>' } as any,
      })
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: ['/'] }),
        routeTree: rootRoute,
      })
      router.isServer = true
      attachRouterServerSsrUtils({ router, manifest: undefined })
      await router.load()
      let scripts = ''
      if (hydrate) {
        await router.serverSsr!.dehydrate()
        const initialScripts =
          router.serverSsr!.takeInitialHydrationScriptTags()!
        scripts = [
          ...initialScripts.before,
          ...(initialScripts.boundary ? [initialScripts.boundary] : []),
        ]
          .map(renderScript)
          .join('')
      } else {
        router.serverSsr!.disableHydration()
      }
      rendererMocks.renderToWebStream.mockReturnValueOnce(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              encoder.encode(`<html><body>${bodyHtml}${scripts}</body></html>`),
            )
            controller.close()
          },
        }),
      )
      return {
        resolveDeferred,
        scripts,
        response: unwrapResponse(
          await renderRouterToStream({
            request: new Request('http://localhost/'),
            router,
            responseHeaders: new Headers(),
            App: { template: '<div/>' } as any,
          }),
        ),
      }
    }

    // Response 1 (hydrated merge path): detach chunk 1 (`<!DOCTYPE html>`).
    const first = await renderResponse('first', true)
    const firstReader = first.response.body!.getReader()
    const firstChunk = await firstReader.read()
    expect(firstChunk.done).toBe(false)
    const transferred = structuredClone(firstChunk.value!, {
      transfer: [firstChunk.value!.buffer],
    })
    expect(decoder.decode(transferred)).toBe('<!DOCTYPE html>')
    first.resolveDeferred!('late-value')
    const firstRest: Array<string> = []
    for (;;) {
      const { done, value } = await firstReader.read()
      if (done) {
        break
      }
      firstRest.push(decoder.decode(value))
    }
    const firstHtml = firstRest.join('')
    expect(firstHtml).toContain(`<html><body>first${first.scripts}`)
    expect(firstHtml).toContain('late-value')
    expect(firstHtml).toContain('$_TSR.e()')
    expect(firstHtml.endsWith('</body></html>')).toBe(true)

    // Response 2 (pass-through path): must still start with `<!DOCTYPE html>`
    // and remain unaffected by Response 1's transfer/detachment.
    const second = await renderResponse('second', false)
    const secondReader = second.response.body!.getReader()
    const secondFirst = await secondReader.read()
    expect(secondFirst.done).toBe(false)
    const transferredSecond = structuredClone(secondFirst.value!, {
      transfer: [secondFirst.value!.buffer],
    })
    expect(decoder.decode(transferredSecond)).toBe('<!DOCTYPE html>')
    const secondRest: Array<string> = []
    for (;;) {
      const { done, value } = await secondReader.read()
      if (done) {
        break
      }
      secondRest.push(decoder.decode(value))
    }
    expect(secondRest.join('')).toBe('<html><body>second</body></html>')

    // Response 3: verifies Response 2's pass-through detach also kept DOCTYPE intact.
    const third = await renderResponse('third', false)
    expect(await third.response.text()).toBe(
      '<!DOCTYPE html><html><body>third</body></html>',
    )
  })
})
