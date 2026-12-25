import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { attachRouterServerSsrUtils } from '../src/ssr/ssr-server'
import { createTestRouter } from './routerTestUtils'
import type { RouterManagedTag, ServerManifest } from '../src/manifest'

const safari =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15'
const bot =
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'

const moduleEntry = {
  type: 'module',
  async: true,
  src: '/assets/index.js',
}

type PageOptions = {
  entry?: Record<string, unknown>
  loader?: () => unknown
  streaming?: { render: boolean }
  userAgent?: string
  inlineEntryImport?: boolean
}

async function renderFinalScript({
  entry = moduleEntry,
  loader,
  streaming,
  userAgent = safari,
  inlineEntryImport = true,
}: PageOptions = {}) {
  const rootRoute = new BaseRootRoute({})
  const indexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    loader,
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: true,
    ssr: { nonce: 'nonce' },
  })
  const manifest: ServerManifest = {
    routes: { __root__: { scripts: [{ attrs: entry }] } },
  }
  const documentSsr = attachRouterServerSsrUtils({
    router,
    manifest,
    streaming,
    inlineEntryImport,
    request: new Request('http://localhost/', {
      headers: { 'user-agent': userAgent },
    }),
  })

  await router.load({ _document: documentSsr })
  await router.serverSsr!.dehydrate()
  const script = router.serverSsr!.takeInitialHydrationScriptTags()!.boundary
  router.serverSsr!.cleanup()
  return script
}

describe('inline import of the client entry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function run(script: RouterManagedTag | undefined) {
    const load = vi.fn(() => Promise.reject(new Error('offline')))
    const remove = vi.fn()
    const frames: Array<() => void> = []
    runInNewContext(script!.children!.replace('import(', 'load('), {
      load,
      setTimeout,
      requestAnimationFrame: (callback: () => void) => frames.push(callback),
      document: {
        currentScript: { remove },
        querySelectorAll: document.querySelectorAll.bind(document),
      },
    })
    return { load, remove, frames }
  }

  test('imports the entry after the first frame was painted', async () => {
    document.body.innerHTML = `
      <script type="module" async src="https://example.com/widget.js"></script>
      <script type="module" async src="https://cdn.example.com/index.js"></script>
      <script type="module" src="https://example.com/deferred.js"></script>
      <script async src="https://example.com/classic.js"></script>
    `
    const { load, remove, frames } = run(await renderFinalScript())
    expect(remove).toHaveBeenCalledOnce()

    // Frame callbacks run before the frame is painted.
    frames.forEach((callback) => callback())
    expect(load).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(load.mock.calls).toEqual([['https://cdn.example.com/index.js']])
  })

  test('imports the entry when no frame comes', async () => {
    document.body.innerHTML =
      '<script type="module" async src="https://example.com/index.js"></script>'
    const { load } = run(await renderFinalScript())

    vi.runAllTimers()
    expect(load.mock.calls).toEqual([['https://example.com/index.js']])
  })

  test('is part of the boundary while data is pending', async () => {
    const complete = await renderFinalScript()
    const pending = { loader: () => ({ late: new Promise(() => {}) }) }

    expect(complete!.attrs).toEqual({ nonce: 'nonce' })
    const withBoundary = {
      ...complete,
      children: complete!.children + ';/*$tsr-stream-boundary*/',
    }
    expect(await renderFinalScript(pending)).toEqual(withBoundary)
    expect(await renderFinalScript({ ...pending, userAgent: bot })).toEqual(
      withBoundary,
    )
  })

  test.each<[string, PageOptions]>([
    ['for a bot', { userAgent: bot }],
    ['when the page is not streamed', { streaming: { render: false } }],
    ['for a classic script', { entry: { async: true, src: '/index.js' } }],
    ['when it is turned off', { inlineEntryImport: false }],
  ])('is left out %s', async (_, options) => {
    expect(await renderFinalScript(options)).toBeUndefined()
  })
})
