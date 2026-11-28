/**
 * Thin page glue for policy fixtures that expose values instead of a UI, on
 * the one client runner of the dev-server tests (`withRecordedPage` of
 * `../../rsbuild-dev-server`: a real Chromium page recording what the page's
 * code logs and the errors it does not catch). Vite serves an actual HTML
 * entry through its own HTML pipeline (`clientFixturePlugin`); Rsbuild's
 * page loads the initial files of the client entry, as an app's HTML does
 * (`runInClient`, `runRsbuildClient`), so the real host loads its runtime,
 * dependencies and initial/async chunks.
 */
import { runOnPage } from '@tanstack/compiler-test-utils/browser'
import { diagnosticsOf } from '@tanstack/compiler-test-utils/diagnostics'
import { startDevServer, startDevServerShared } from '../../dev-server'
import { startProtectedDevServer } from '../../importProtection/start-apps'
import {
  clientPage,
  runInClient,
  startRsbuildDevServer,
  startRsbuildStartDevServer,
  startRsbuildStartDevServerShared,
  throwUncaught,
  withRecordedPage,
} from '../../rsbuild-dev-server'
import type { ClientRun } from '../../rsbuild-dev-server'
import type { Plugin } from 'vite'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

export { runInClient, runRsbuildClient } from '../../rsbuild-dev-server'

/**
 * What `script` returns in the page of an Rsbuild dev server
 * (`runInClient`); fails when it throws, so that a broken reader is never
 * read as a value without the secret.
 */
export async function clientResult(
  server: Parameters<typeof runInClient>[0],
  script: string,
): Promise<unknown> {
  const run = await runInClient(server, script)
  if ('error' in run) {
    throw new Error(`The page's script failed: ${run.error}`)
  }
  return run.result
}

/** Mounted before Start's SSR fallback, using Vite's actual HTML pipeline. */
export const clientFixturePlugin: Plugin = {
  name: 'ip-fixture-page',
  configureServer(server) {
    server.middlewares.use('/__ip-fixture.html', async (req, res, next) => {
      try {
        const html = await server.transformIndexHtml(
          req.originalUrl!,
          `<!doctype html><link rel="icon" href="data:,"><div id="root"></div>
<script type="module">
import(/* @vite-ignore */ new URLSearchParams(location.search).get('entry'))
  .then(
    (entry) => { window.__ipEntry = entry },
    (error) => { window.__ipLoadError = error.stack ?? String(error) },
  )
  .then(() => dispatchEvent(new Event('ip-entry')))
</script>`,
        )
        res.setHeader('Content-Type', 'text/html')
        res.end(html)
      } catch (error) {
        next(error)
      }
    })
  },
}

export function startBrowserStartDevServer(
  options: Parameters<typeof startDevServer>[0],
) {
  return startDevServer(browserOptions(options))
}

/** `startBrowserStartDevServer` for a server several tests share: the caller closes it. */
export function startBrowserStartDevServerShared(
  options: Parameters<typeof startDevServer>[0],
) {
  return startDevServerShared(browserOptions(options))
}

/** A Vite dev server's options with the fixture page (`clientFixturePlugin`). */
const browserOptions = (
  options: Parameters<typeof startDevServer>[0],
): Parameters<typeof startDevServer>[0] => ({
  ...options,
  browser: true,
  plugins: (app) => [
    clientFixturePlugin,
    ...(typeof options.plugins === 'function'
      ? options.plugins(app)
      : (options.plugins ?? [])),
  ],
})

/**
 * Loads `entry` in the fixture page of a Vite dev server started with
 * `clientFixturePlugin` and `browser: true`, then runs `script` (the body
 * of an async function, with the module as `entry`). Returns what it
 * returns (`result`), and what the page's code logged meanwhile
 * (`messages`, `level: text`, and as `diagnostics`). Fails when the entry
 * does not load, the page's code throws an error it does not catch, or the
 * script throws.
 */
export async function runViteClient(
  server: Pick<DevServer, 'url'>,
  entry: string,
  script: string,
) {
  if (!server.url) {
    throw new Error('The client policy fixture needs browser: true')
  }
  if (!script.trim()) {
    throw new Error('runViteClient needs a script that returns what it reads')
  }
  const url = new URL('/__ip-fixture.html', server.url)
  url.searchParams.set('entry', entry)
  return withRecordedPage('about:blank', {}, async ({ page }) => {
    // One evaluation in the document (`runOnPage`: a reload of the page
    // during it runs it again in the reloaded document, once): it waits for
    // the document's entry, a turn of its event loop (what its load
    // scheduled ran), and runs `script`. Load errors, the errors the page's
    // code did not catch while it loaded and the script's own errors fail
    // the run.
    const { result: run } = await runOnPage<{
      uncaught: ClientRun['uncaught']
      calls?: ClientRun['calls']
      result?: unknown
    }>(page, {
      pageUrl: url.href,
      script: `if (window.__ipEntry === undefined && window.__ipLoadError === undefined) {
  await new Promise((resolve) => addEventListener('ip-entry', resolve, { once: true }))
}
// A dependency the optimizer bundled again while the page loaded: the
// document imports the previous bundle, and Vite reloads it
if (/\\/node_modules\\/\\.vite\\/deps\\//.test(window.__ipLoadError ?? '')) {
  await new Promise(() => {})
}
await new Promise((resolve) => setTimeout(resolve))
const { uncaught, calls } = globalThis.__clientRun
if (uncaught.length > 0) {
  return { uncaught: [...uncaught] }
}
if (window.__ipLoadError) { throw new Error(window.__ipLoadError) }
const entry = window.__ipEntry
const result = await (async () => {
${script}
})()
return { uncaught: [], calls, result }`,
    })
    throwUncaught(run)
    const { result, calls = [] } = run
    const messages = calls.map(({ level, text }) => `${level}: ${text}`)
    const diagnostics = calls.flatMap(({ level, text }) =>
      diagnosticsOf(
        text,
        level === 'error' ? 'error' : level === 'warn' ? 'warning' : 'info',
      ),
    )
    return { result, diagnostics, messages }
  })
}

export async function startBrowserProtectedDevServer(
  ...args: Parameters<typeof startProtectedDevServer>
) {
  return startProtectedDevServer(args[0], args[1], {
    ...args[2],
    browser: true,
    plugins: [clientFixturePlugin, ...(args[2]?.plugins ?? [])],
  })
}

export async function startBrowserRsbuildDevServer(
  ...args: Parameters<typeof startRsbuildDevServer>
) {
  return startRsbuildDevServer({ ...args[0], ...clientPage })
}

export function startBrowserRsbuildStartDevServer(
  options: Parameters<typeof startRsbuildStartDevServer>[0],
) {
  return startRsbuildStartDevServer({ ...options, ...clientPage })
}

/** `startBrowserRsbuildStartDevServer` for a server several tests share: the caller closes it. */
export function startBrowserRsbuildStartDevServerShared(
  options: Parameters<typeof startRsbuildStartDevServer>[0],
) {
  return startRsbuildStartDevServerShared({ ...options, ...clientPage })
}
