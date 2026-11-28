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
const search = new URLSearchParams(location.search)
import(/* @vite-ignore */ search.get('entry'))
  .then(
    (entry) => { window.__ipEntry = entry },
    (error) => { window.__ipLoadError = error.stack ?? String(error) },
  )
  .then(() => dispatchEvent(new Event('ip-entry')))
  .then(async () => {
    // (in the URL's fragment, which a reload keeps and the server never sees)
    if (!location.hash) return
    const script = decodeURIComponent(location.hash.slice(1))
    // (a turn of the event loop: what the load scheduled ran)
    await new Promise((resolve) => setTimeout(resolve))
    const { uncaught, calls } = globalThis.__clientRun
    const outcome = async () => {
      if (uncaught.length > 0) return { uncaught: [...uncaught] }
      if (window.__ipLoadError) return { error: window.__ipLoadError }
      const run = new (async () => {}).constructor('entry', script)
      try {
        return { uncaught: [], calls, result: await run(window.__ipEntry) }
      } catch (error) {
        return { error: error.stack ?? String(error) }
      }
    }
    window.__ipOutcome = JSON.stringify(await outcome())
  })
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
  const url = new URL('/__ip-fixture.html', server.url)
  url.searchParams.set('entry', entry)
  url.hash = encodeURIComponent(script)
  return withRecordedPage(url.href, {}, async ({ page }) => {
    // The page may reload at any time while it loads (Vite sends a
    // `full-reload` for an edit or the dependency optimizer): each document
    // runs the script once its entry loaded, and Playwright's wait reads the
    // outcome of the first that has one, whichever document that is. A
    // dependency the optimizer bundled again while the page loaded leaves
    // the document importing the previous bundle: the page loads again, as
    // a user's browser does.
    for (let reloaded = false; ; reloaded = true) {
      const run = JSON.parse(
        (await (
          await page.waitForFunction(() => (window as any).__ipOutcome)
        ).jsonValue()) as string,
      ) as {
        uncaught: ClientRun['uncaught']
        calls?: ClientRun['calls']
        result?: unknown
        error?: string
      }
      if (!reloaded && /\/node_modules\/\.vite\/deps\//.test(run.error ?? '')) {
        await page.reload()
        continue
      }
      if (run.error !== undefined) {
        throw new Error(run.error)
      }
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
    }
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
