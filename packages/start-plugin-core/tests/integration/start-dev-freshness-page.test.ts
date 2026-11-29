/**
 * Freshness of a Start app on Vite's dev server, seen by a page: a dependent
 * whose compile now fails shows its error, and a nested `package.json` removed
 * updates the page at once.
 */
import { describe, expect, test } from 'vitest'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { startBrowserStartDevServer } from './importProtection/client-pages'

const builder = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`

describe('Vite dev: a dependent that stops compiling', () => {
  test('its error shows without a request of it', async () => {
    const server = await startBrowserStartDevServer({
      files: {
        'src/b.ts': `export const base = { handler: () => 'MARK_PLAIN' }\n`,
        'src/x.ts': `export { base } from './b'
if (import.meta.hot) {
  import.meta.hot.accept()
}
`,
        'src/d.ts': `import { base } from './x'
export const fn = base.handler()
`,
        'src/main.ts': `import { fn } from './d'
import { base } from './x'
export { fn, base }
`,
      },
    })
    const url = new URL('/__ip-fixture.html', server.url)
    url.searchParams.set('entry', '/src/main.ts')
    const page = await openTestPage(url.href)
    const loaded = await page.page.waitForFunction(() => {
      const w = window as { __ipEntry?: unknown; __ipLoadError?: string }
      return w.__ipEntry ? 'loaded' : (w.__ipLoadError ?? false)
    })
    expect(await loaded.jsonValue()).toBe('loaded')
    const errorAtD = () =>
      findDiagnostics(server.diagnostics, {
        severity: 'error',
        file: 'src/d.ts',
        root: server.root,
      })
    expectNoDiagnostic(server.diagnostics, {
      severity: 'error',
      file: 'src/d.ts',
      root: server.root,
    })
    await server.edit({ 'src/b.ts': builder })
    await expect
      .poll(() => errorAtD().length, {
        timeout: 15_000,
        message: 'an error reported at src/d.ts',
      })
      .toBeGreaterThan(0)
  })
})

describe('Vite dev: a nested package.json removed', () => {
  test('an import only a server fn handler reads finds a fallback: the removal updates the page, an unrelated save keeps its draft', async () => {
    const server = await startBrowserStartDevServer({
      files: {
        'package.json': JSON.stringify({
          private: true,
          type: 'module',
          imports: { '#tool': './src/fallback.ts' },
        }),
        'src/section/package.json': JSON.stringify({
          private: true,
          type: 'module',
          imports: { '#tool': './unbuilt.ts' },
        }),
        'src/fallback.ts': `export const tag = () => 'MARK_FALLBACK'\n`,
        'src/section/kit.ts': `export { tag } from '#tool'\n`,
        'src/page.ts': `import { createServerFn } from '@tanstack/react-start'
import { tag } from './section/kit'
export const read = createServerFn().handler(async () => tag())
`,
        'src/hmr-sync.ts': hmrSyncModule,
        'src/probe.ts': `import './hmr-sync'
import { read } from './page'
const input = document.createElement('input')
input.dataset.read = typeof read
document.getElementById('root')!.append(input)
`,
        'src/unrelated.txt': '0',
      },
    })
    const url = new URL('/__ip-fixture.html', server.url)
    url.searchParams.set('entry', '/src/probe.ts')
    const browser = await openTestPage(url.href)
    const inFlight = trackRequests(browser)
    const input = browser.page.locator('#root input')
    await input.waitFor()
    await settlePage(server, browser, inFlight)
    const clientSent = (from: number) =>
      server.hmr
        .slice(from)
        .filter((m) => m.environment === 'client' && m.type !== 'custom')
        .map((m) => `${m.type} ${m.paths.join(' ')}`)
    const removal = server.hmr.length
    await server.write({ 'src/section/package.json': null })
    await expect
      .poll(() => clientSent(removal), { timeout: 10_000 })
      .not.toEqual([])
    await server.settle()
    await settlePage(server, browser, inFlight)
    await input.fill('draft')
    const save = server.hmr.length
    await server.edit({ 'src/unrelated.txt': '1' })
    await settlePage(server, browser, inFlight)
    expect(clientSent(save)).toEqual([])
    expect(await input.inputValue()).toBe('draft')
    expect(await input.getAttribute('data-read')).toBe('function')
  })
})
