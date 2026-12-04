/** Real Chromium pages for fixtures that expose values instead of a UI, on Vite and Rsbuild dev servers. */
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

/** What `script` returns in an Rsbuild dev server's page; fails when it throws. */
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
 * Loads `entry` in the fixture page, then runs `script` (an async function body,
 * the module as `entry`): its `result` and what the page logged. Fails on a load
 * error, an uncaught page error, or a throwing script.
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
    // `runOnPage` waits for a reload Vite sent before (the optimizer's).
    const { result: run } = await runOnPage<{
      uncaught: ClientRun['uncaught']
      calls?: ClientRun['calls']
      result?: unknown
    }>(page, {
      pageUrl: url.href,
      script: `if (window.__ipEntry === undefined && window.__ipLoadError === undefined) {
  await new Promise((resolve) => addEventListener('ip-entry', resolve, { once: true }))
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
