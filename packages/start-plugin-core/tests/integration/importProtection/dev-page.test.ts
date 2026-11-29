// Import protection on a Vite dev server with Start's whole plugin, seen through a real page and
// HTTP requests: every entry of an environment counts (SPEC J6.9).
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import { reactApp, reactOptimizeDeps } from '../hydrate-dev-edits'
import { openTestPage } from '../../test-page'
import { startDevServer, startServerEntryFiles } from '../../dev-server'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  expectViolationsAt,
  locationIn,
  violationRecorder,
} from '../../importProtection/start-apps'
import { pageApp as hostsPageApp, secretServerModule } from './hosts'

/** A Start app a browser opens, with the denied file and `index` as `src/routes/index.tsx`. */
const pageApp = (index: string) => ({
  ...startServerEntryFiles,
  'harness/client-entry.ts': hostsPageApp['harness/client-entry.ts'],
  'src/router.ts': hostsPageApp['src/router.ts'],
  'src/routes/__root.tsx': reactApp['src/routes/__root.tsx'],
  'src/routes/index.tsx': index,
  'src/secret.server.ts': secretServerModule,
})

const plainIndex = `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => 'MARK_PAGE' })
`

/** Opens the page `/` of `files` once it hydrated; the server records `violations`. */
async function openApp(files: Record<string, string>) {
  const recorder = violationRecorder()
  const started = await startDevServer({
    start: { importProtection: { onViolation: recorder.onViolation } },
    browser: true,
    config: { optimizeDeps: reactOptimizeDeps },
    plugins: [react()],
    files,
  })
  const server = Object.assign(started, { violations: recorder.violations })
  const browser = await openTestPage(new URL('/', server.url).href)
  await browser.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  return { server, browser }
}

describe("an app's client entry", () => {
  const leak = `import { secret } from './secret.server'
export const leak = () => secret()
`
  /** The app's own client entry keeps what `src/leak.ts` gives, which uses the denied file. */
  const clientEntryApp = {
    ...pageApp(plainIndex),
    'src/leak.ts': leak,
    'src/client.tsx': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
import { leak } from './leak'
;(window as unknown as Record<string, unknown>).leaked = leak
hydrateRoot(document, createElement(StartClient))
`,
  }

  test("the page runs the app's client entry; its denied import is a safe mock, and logged", async () => {
    const { browser, server } = await openApp(clientEntryApp)
    expect(
      await browser.page.evaluate(`(() => {
${describeValuePrelude}
return describeValue(window.leaked(), 'MARK_SECRET')
})()`),
    ).toBe('a safe mock')
    expectViolationsAt(server, [
      {
        environment: 'client',
        use: locationIn('src/leak.ts', leak, 2, 'secret()'),
        also: ['src/leak.ts:1'],
      },
    ])
  })
})

describe("an app's server entry", () => {
  const handler = `import { widget } from './widget.client'
export const handler = () => widget()
`
  /** The app's own server entry answers every request with what `src/handler.ts` gives. */
  const serverEntryApp = {
    'src/widget.client.ts': `export const widget = () => 'MARK_CLIENT'\n`,
    'src/handler.ts': handler,
    'src/server.ts': `import { handler } from './handler'
export default { fetch: () => new Response(String(handler())) }
`,
    'src/router.ts': `export const getRouter = () => undefined\n`,
  }

  const request = async (files: Record<string, string>) => {
    const recorder = violationRecorder()
    const started = await startDevServer({
      start: { importProtection: { onViolation: recorder.onViolation } },
      listen: true,
      files,
    })
    const server = Object.assign(started, { violations: recorder.violations })
    return { server, response: await server.fetch('/') }
  }

  // Main bug: a client-only import reached from the server entry is mocked without a warning (KNOWN-BUGS.md).
  test('a client-only import of a module the server entry imports is mocked on the server and logged', async () => {
    const { server, response } = await request(serverEntryApp)
    expect(response.body).not.toContain('MARK_CLIENT')
    expectViolationsAt(server, [
      {
        environment: 'server',
        use: locationIn('src/handler.ts', handler, 2, 'widget()'),
        also: ['src/handler.ts:1'],
      },
    ])
  })
})

describe('a split route component', () => {
  const widget = `import { secret } from './secret.server'
export const widget = () => String(secret())
`
  // `ssr: false`: the server renders no component, which may use the denied file there.
  const route = `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../secret.server'
import { widget } from '../widget'
export const Route = createFileRoute('/')({
  ssr: false,
  component: () => 'MARK_RENDERED ' + String(secret()) + widget(),
})
`

  test('using a denied file, directly or through a module, renders with the mock, and the dev server logs a warning at each use or import', async () => {
    const { server, browser } = await openApp({
      ...pageApp(route),
      'src/widget.ts': widget,
    })
    await browser.waitForText('MARK_RENDERED', { selector: '#app' })
    expect(await browser.text('#app')).not.toContain('MARK_SECRET')
    expectViolationsAt(server, [
      {
        environment: 'client',
        use: locationIn('src/routes/index.tsx', route, 6, 'secret()'),
        also: ['src/routes/index.tsx:2'],
      },
      {
        environment: 'client',
        use: locationIn('src/widget.ts', widget, 2, 'secret()'),
        also: ['src/widget.ts:1'],
      },
    ])
  })
})
