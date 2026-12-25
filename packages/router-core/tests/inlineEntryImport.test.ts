import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { attachRouterServerSsrUtils } from '../src/ssr/ssr-server'
import { createTestRouter } from './routerTestUtils'
import type { ServerManifest } from '../src/manifest'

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

async function renderHydrationScripts({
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
  const { before } = router.serverSsr!.takeInitialHydrationScriptTags()!
  router.serverSsr!.cleanup()
  return before.map((script) => script.children!)
}

describe('inline import of the client entry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.head.innerHTML = ''
    document.body.innerHTML = ''
  })

  /** Runs the scripts of a page that contains `html`. */
  async function open(html: string, options?: PageOptions) {
    const load = vi.fn((_url: string) => Promise.reject(new Error('offline')))
    const frames: Array<() => void> = []
    const page: Record<string, unknown> = {
      URL,
      load,
      setTimeout,
      requestAnimationFrame: (callback: () => void) => frames.push(callback),
      document: {
        baseURI: document.baseURI,
        currentScript: document.createElement('script'),
        scripts: document.scripts,
      },
    }
    page.self = page
    for (const source of await renderHydrationScripts(options)) {
      runInNewContext(source.replaceAll('import(', 'load('), page)
    }
    // The parser reaches the entry only after the hydration scripts have run.
    document.body.innerHTML = html
    return { load, frames }
  }

  const entryUrl = new URL(moduleEntry.src, document.baseURI).href
  const entryScript = `<script type="module" async src="${moduleEntry.src}"></script>`

  test('imports the entry after the first frame was painted', async () => {
    const { load, frames } = await open(`
      <script type="module" async src="https://example.com/before.js"></script>
      ${entryScript}
      <script type="module" async src="https://example.com/after.js"></script>
    `)

    // Frame callbacks run before the frame is painted.
    frames.forEach((callback) => callback())
    expect(load).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(load.mock.calls).toEqual([[entryUrl]])
  })

  test('imports the entry when no frame comes', async () => {
    const { load } = await open(entryScript)

    vi.runAllTimers()
    expect(load.mock.calls).toEqual([[entryUrl]])
  })

  test('imports the entry from another origin', async () => {
    const src = 'https://cdn.example.com/index.js?a=1&b=</script>'
    const { load } = await open('', { entry: { ...moduleEntry, src } })
    const script = document.createElement('script')
    script.src = src
    document.body.append(script)

    vi.runAllTimers()
    expect(load.mock.calls).toEqual([[script.src]])
  })

  test('does not start the app twice when a proxy has rewritten the URL', async () => {
    const { load } = await open(
      '<script type="module" async src="/proxy/index.js"></script>',
    )

    vi.runAllTimers()
    expect(load).not.toHaveBeenCalled()
  })

  test('does not get around the integrity check of the entry', async () => {
    const { load } = await open(entryScript)
    // jsdom doesn't reflect the attribute.
    Object.assign(document.scripts[0]!, { integrity: 'sha384-abc' })

    vi.runAllTimers()
    expect(load).not.toHaveBeenCalled()
  })

  test('does not follow a base URL that arrives after the entry', async () => {
    const { load } = await open(
      `${entryScript}<base href="https://attacker.example/">`,
    )

    vi.runAllTimers()
    expect(load).not.toHaveBeenCalled()
  })

  test.each<[string, PageOptions]>([
    ['a page with pending data', { userAgent: safari }],
    ['a bot, when data is pending', { userAgent: bot }],
    [
      'a page that is not streamed, when data is pending',
      { streaming: { render: false } },
    ],
  ])('imports the entry for %s', async (_, options) => {
    const { load } = await open(entryScript, {
      ...options,
      loader: () => ({ late: new Promise(() => {}) }),
    })

    vi.runAllTimers()
    expect(load).toHaveBeenCalled()
  })

  test.each<[string, PageOptions]>([
    ['for a bot', { userAgent: bot }],
    ['when the page is not streamed', { streaming: { render: false } }],
    ['for a classic script', { entry: { async: true, src: moduleEntry.src } }],
    ['when it is turned off', { inlineEntryImport: false }],
  ])('is left out %s', async (_, options) => {
    const { load } = await open(entryScript, options)

    vi.runAllTimers()
    expect(load).not.toHaveBeenCalled()
  })
})
