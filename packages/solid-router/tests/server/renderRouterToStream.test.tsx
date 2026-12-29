import { setImmediate } from 'node:timers/promises'
import { Suspense, createResource } from 'solid-js'
import { expect, test, vi } from 'vitest'
import { createControlledPromise } from '@tanstack/router-core'
import {
  attachRouterServerSsrUtils,
  createRequestHandler,
} from '@tanstack/router-core/ssr/server'
import { createMemoryHistory, createRootRoute, createRouter } from '../../src'
import { defaultStreamHandler } from '../../src/ssr/defaultStreamHandler'
import { renderRouterToStream } from '../../src/ssr/renderRouterToStream'

test.each([
  { userAgent: 'Googlebot', render: true },
  {
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    render: false,
  },
])('render: $render overrides bot detection', async ({ userAgent, render }) => {
  const resource = createControlledPromise<string>()
  const routerData = createControlledPromise<string>()
  function Deferred() {
    const [value] = createResource(() => resource)
    return <span>{value()}</span>
  }
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <Suspense fallback={<p>solid-fallback</p>}>
          <Deferred />
        </Suspense>
      ),
    }),
    isServer: true,
    dehydrate: () => ({ routerData }),
  })
  // The default handler's RouterServer supplies the document and <Scripts />.
  const pending = createRequestHandler({
    createRouter: () => router,
    request: new Request('http://localhost/', {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(2000),
    }),
    ssr: { streaming: { render } },
  })(defaultStreamHandler)

  try {
    const shell = await Promise.race([pending, setImmediate()])
    expect(shell instanceof Response).toBe(render)
    if (!render) {
      resource.resolve('solid-resolved')
    }
    const response = await pending
    const decoder = new TextDecoder()
    let html = ''
    await response.body!.pipeTo(
      new WritableStream<Uint8Array>({
        write(chunk) {
          html += decoder.decode(chunk, { stream: true })
          if (
            resource.status === 'pending' &&
            html.includes('solid-fallback')
          ) {
            expect(html).not.toContain('solid-resolved')
            resource.resolve('solid-resolved')
          }
          if (
            routerData.status === 'pending' &&
            html.includes('solid-resolved')
          ) {
            routerData.resolve('late-solid-router-value')
          }
        },
      }),
    )
    html += decoder.decode()
    expect(html).toContain('<html')
    expect(html).toContain('<body')
    expect(html).toContain('data-tsr-stream-part')
    expect(html.includes('solid-fallback')).toBe(render)
    expect(html).toContain('solid-resolved')
    expect(html).toContain('late-solid-router-value')
    expect(html).toContain('$_TSR.e()')
    expect(html.endsWith('</body></html>')).toBe(true)
    expect(router.serverSsr).toBeUndefined()
  } finally {
    resource.resolve('solid-resolved')
    routerData.resolve('late-solid-router-value')
    router.serverSsr?.cleanup()
  }
})

test('the lifetime limit rejects a native Solid bot wait before its resource settles', async () => {
  let resolveResource!: (value: string) => void
  const resource = new Promise<string>((resolve) => {
    resolveResource = resolve
  })
  function Deferred() {
    const [value] = createResource(() => resource)
    return <span>{value()}</span>
  }

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/'] }),
    routeTree: createRootRoute({ component: () => null }),
    isServer: true,
  })
  attachRouterServerSsrUtils({ router, manifest: undefined })
  await router.load()
  await router.serverSsr!.dehydrate()

  const owner = router.serverSsr!
  const cleanup = vi.spyOn(owner, 'cleanup')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const request = new Request('http://localhost/', {
    headers: { 'User-Agent': 'Googlebot' },
  })
  const resolved = vi.fn()
  const rejected = vi.fn()
  vi.useFakeTimers()
  const pending = renderRouterToStream({
    request,
    router,
    responseHeaders: new Headers(),
    children: () => (
      <html>
        <body>
          <Suspense fallback={<p>waiting</p>}>
            <Deferred />
          </Suspense>
        </body>
      </html>
    ),
  }).then(resolved, rejected)

  try {
    await Promise.resolve()
    expect(resolved).not.toHaveBeenCalled()
    expect(rejected).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(120_000)

    expect(rejected).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: 'Stream lifetime exceeded' }),
    )
    expect(resolved).not.toHaveBeenCalled()
    expect(request.signal.aborted).toBe(false)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(router.serverSsr).toBeUndefined()
  } finally {
    // Solid exposes no cancellation handle for this resource. Let its native
    // renderer finish so the test does not retain unresolved component work.
    resolveResource('finished')
    await pending
    router.serverSsr?.cleanup()
    vi.useRealTimers()
    warn.mockRestore()
    cleanup.mockRestore()
  }
})
