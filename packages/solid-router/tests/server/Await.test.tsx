import { ErrorBoundary, Suspense } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import {
  Hydration,
  NoHydration,
  renderToStream,
  renderToStringAsync,
} from 'solid-js/web'
import { createControlledPromise } from '@tanstack/router-core'
import { createRequestHandler } from '@tanstack/router-core/ssr/server'
import { createRootRoute, createRouter } from '../../src'
import { Await } from '../../src/awaited'
import { defaultStreamHandler } from '../../src/ssr/defaultStreamHandler'

describe('Await (server)', () => {
  it('flushes blank content while an Await without a fallback is pending', async () => {
    let resolvePromise!: (value: string) => void
    const promise = new Promise<string>((resolve) => {
      resolvePromise = resolve
    })
    const records: Array<string> = []
    const completed = renderToStream(() => (
      <html>
        <body>
          <Await promise={promise}>{(value) => <span>{value}</span>}</Await>
        </body>
      </html>
    )).pipeTo(
      new WritableStream<Uint8Array>({
        write(chunk) {
          records.push(new TextDecoder().decode(chunk))
        },
      }),
    )

    await vi.waitFor(() => expect(records.length).toBeGreaterThan(0))
    expect(records.join('')).not.toContain('resolved')

    resolvePromise('resolved')
    await completed
    expect(records.join('')).toContain('resolved')
  })

  it('renders an error boundary when an Await without a fallback rejects', async () => {
    const html = await renderToStringAsync(() => (
      <Suspense fallback={<span>outer pending</span>}>
        <ErrorBoundary fallback={(error) => <span>{error.message}</span>}>
          <Suspense fallback={<span>inner pending</span>}>
            <Await promise={Promise.reject(new Error('rejected'))}>
              {(value) => <span>{value}</span>}
            </Await>
          </Suspense>
        </ErrorBoundary>
      </Suspense>
    ))

    expect(html).toContain('rejected')
    expect(html).not.toContain('pending')
  })

  it.each([
    ['zero', 0],
    ['false', false],
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
  ])('renders a resolved %s value', async (_name, value) => {
    const children = vi.fn(() => <span>resolved</span>)

    const html = await renderToStringAsync(() => (
      <Await promise={Promise.resolve(value)} fallback={<span>pending</span>}>
        {children}
      </Await>
    ))

    expect(children).toHaveBeenCalledOnce()
    expect(children).toHaveBeenCalledWith(value)
    expect(html).toContain('resolved')
    expect(html).not.toContain('pending')
  })
})

describe('Await with a promise from a loader (server)', () => {
  type Price = { cents: number }

  async function render(
    settle: (price: ReturnType<typeof createControlledPromise<Price>>) => void,
    content = (price: Promise<Price>) => (
      <Await promise={price}>{({ cents }) => <p>{cents} cents</p>}</Await>
    ),
  ) {
    const price = createControlledPromise<Price>()
    const rootRoute = createRootRoute({
      loader: () => ({ price }),
      component: () => {
        const data = rootRoute.useLoaderData()
        return (
          <Suspense fallback={<p>pending</p>}>
            <ErrorBoundary fallback={(error) => <p>{error.message}</p>}>
              {content(data().price)}
            </ErrorBoundary>
          </Suspense>
        )
      },
    })
    const response = await createRequestHandler({
      request: new Request('http://localhost/'),
      createRouter: () =>
        createRouter({ routeTree: rootRoute, isServer: true }),
    })(defaultStreamHandler)

    let html = ''
    for await (const chunk of response.body!.pipeThrough(
      new TextDecoderStream(),
    )) {
      html += chunk
      if (price.status === 'pending' && html.includes('pending')) {
        settle(price)
      }
    }
    return {
      html,
      scripts: Array.from(
        html.matchAll(/<script[^>]*>(.*?)<\/script>/gs),
        (match) => match[1]!,
      ),
    }
  }

  it('sends the value once, before the script that reveals the content', async () => {
    const { html, scripts } = await render((price) =>
      price.resolve({ cents: 4711 }),
    )

    expect(html).toMatch(/<p[^>]*>.*4711.* cents/)
    const data = scripts.filter((script) => script.includes('4711'))
    expect(data).toHaveLength(1)
    expect(scripts.indexOf(data[0]!)).toBeLessThan(
      scripts.findIndex((script) => script.includes('$df("')),
    )
  })

  it('leaves other promises to Solid', async () => {
    const { scripts } = await render(
      (price) => price.resolve({ cents: 4711 }),
      // Components in `NoHydration` share a Solid context.
      (price) => (
        <NoHydration>
          <Await promise={price}>{({ cents }) => <p>{cents} cents</p>}</Await>
          <Hydration>
            <Await promise={price.then(({ cents }) => cents + 1)}>
              {(cents) => <p>{cents} cents</p>}
            </Await>
          </Hydration>
        </NoHydration>
      ),
    )

    expect(scripts.filter((script) => script.includes('4712'))).toHaveLength(1)
  })

  it('renders an error boundary for a rejection', async () => {
    const { html } = await render((price) =>
      price.reject(new Error('sold out')),
    )

    expect(html).toMatch(/<p[^>]*>sold out/)
  })
})
