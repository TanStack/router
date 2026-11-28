/**
 * Route HMR of the router plugin's webpack entry as an app sees it: a real
 * webpack dev server (`webpack-dev-server` with `hot: true`, the setup of the
 * webpack quickstart example and `docs/router/installation/with-webpack.md`)
 * serves a small file-based React app with the real router package, a real
 * browser page (headless Chromium, `openPage`) runs it with webpack's own HMR
 * client, and the test edits a route file on disk, which webpack's own
 * watcher reports. The test reads the page: what it shows, whether it
 * reloaded, and what it reported as an error.
 *
 * Nothing of the HMR path is modelled: webpack decides which modules accept
 * the update, and its client (`webpack/hot/dev-server`) reloads the page when
 * none does. The app's TypeScript compiles with `babel-loader` and
 * `@babel/preset-typescript` (webpack has no TypeScript transform of its
 * own); a React app writes no JSX (`createElement`), so no JSX transform or
 * React Refresh takes part: route HMR alone decides whether an edit applies
 * in place. A Solid app compiles its JSX with `babel-preset-solid`, as
 * `docs/router/installation/with-webpack.md` sets it up (no solid-refresh).
 *
 * An edit settles on its outcome: first webpack compiled the written file (a
 * compile started after the write, and webpack-dev-middleware's own state is
 * valid: nothing compiles or is pending), then the
 * page shows the expected text, then no request is in flight, within one
 * bound; never on how many compiles, hot updates or client messages it
 * takes.
 */
import { utimes, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, vi } from 'vitest'
import webpack from 'webpack'
import WebpackDevServer from 'webpack-dev-server'
import { createApp } from '@tanstack/compiler-test-utils/build-harness'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { trackRequests } from '@tanstack/compiler-test-utils/hmr-sync'
import { SettleTimeout } from '@tanstack/compiler-test-utils/run-node'
import { tanstackRouter } from '../src/webpack'
import type { AddressInfo } from 'node:net'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { Config } from '../src/webpack'
import type { At } from './test'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

/** The app's entry: its router in `#app`, also `window.__APP_ROUTER__` (as `route-hmr-page.ts`'s). */
const mains = {
  react: `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
createRoot(document.getElementById('app')!).render(
  createElement(RouterProvider, { router }),
)
`,
  solid: `import { render } from 'solid-js/web'
import { RouterProvider, createRouter } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
render(() => <RouterProvider router={router} />, document.getElementById('app')!)
`,
}

const indexHtml = `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script src="/main.js"></script>
  </body>
</html>
`

export interface WebpackHmrPageOptions {
  /** Default `react`. */
  target?: 'react' | 'solid'
  /** webpack's `devtool` (default: webpack's own, `eval` in development). */
  devtool?: string
  /**
   * Router plugin options over the defaults (`target: 'react'`,
   * `autoCodeSplitting: true`, the app's `routes/` directory and route tree).
   */
  pluginOptions?: Partial<Config>
  /**
   * App files relative to its root: route files in `routes/` (React:
   * TypeScript without JSX, Solid: TSX; `routes/__root.tsx` defaults to an
   * empty root route).
   */
  files: Record<string, string>
  /** Text the app shows once it rendered. */
  ready: string
}

export interface WebpackEditResult {
  /** Whether the page loaded again since the edit began. */
  reloaded: boolean
  /** Uncaught errors and `console.error` messages of the page since the edit. */
  errors: Array<string>
}

export interface WebpackHmrPage {
  page: BrowserPage
  /** The app's directory. */
  root: string
  /** The dev server's URL. */
  url: string
  /** Writes app files and waits until webpack compiled them; returns the compile's errors. */
  write: (files: Record<string, string>) => Promise<Array<string>>
  /**
   * Writes app files, waits until webpack compiled them, then until the page
   * shows `expected` with no request in flight (one overall bound, 20 s). An
   * edit that does not show fails with a `SettleTimeout`, not an assertion,
   * unless it is the test's `outcome` (a pin's pinned edit).
   */
  edit: (
    files: Record<string, string>,
    expected: string,
    options?: { outcome?: boolean },
  ) => Promise<WebpackEditResult>
  /** Closes the page, then the dev server. */
  close: () => Promise<void>
}

const editTimeout = 20_000

/**
 * Starts a webpack dev server on an app of `files` (in a new directory of
 * `at.parent`, or the shared one), opens it in a browser page and waits
 * until it shows `ready`. `close()` closes the page and the server and
 * removes the app; a start that fails does so itself.
 */
export async function openWebpackHmrPageAt(
  at: At,
  options: WebpackHmrPageOptions,
): Promise<WebpackHmrPage> {
  const target = options.target ?? 'react'
  const entry = target === 'react' ? 'main.ts' : 'main.tsx'
  const app = await createApp({
    dir: harnessDir,
    ...at,
    prefix: '.webpack-hmr-page-',
    files: {
      'public/index.html': indexHtml,
      [entry]: mains[target],
      'routes/__root.tsx': `import { createRootRoute } from '@tanstack/${target}-router'
export const Route = createRootRoute({})
`,
      ...options.files,
    },
  })
  const root = app.root
  /**
   * Compiles started and failed, whether one runs or is pending, and the
   * last one's errors (webpack's own hooks: webpack-dev-middleware's state
   * stays invalid after a failed compile).
   */
  let started = 0
  let failures = 0
  let busy = false
  let compileErrors: Array<string> = []
  let server: WebpackDevServer | undefined
  let listening = false
  let page: BrowserPage | undefined
  const close = async () => {
    try {
      await page?.close()
      if (listening) {
        await server!.stop()
      }
    } finally {
      await app.dispose()
    }
  }
  let port: number
  // (from here on, whatever throws closes what started and removes the app)
  try {
    // Files older than the watcher's start: webpack's watcher reports a file
    // modified right before it started as changed
    const past = new Date(Date.now() - 60_000)
    for (const file of [entry, ...Object.keys(options.files)]) {
      await utimes(path.join(root, file), past, past)
    }

    const compiler = webpack({
      mode: 'development',
      ...(options.devtool ? { devtool: options.devtool } : {}),
      context: root,
      entry: { main: `./${entry}` },
      output: { path: path.join(root, 'dist'), publicPath: '/' },
      resolve: { extensions: ['.ts', '.tsx', '.js'] },
      module: {
        rules: [
          {
            test: /\.tsx?$/,
            include: root,
            loader: require.resolve('babel-loader'),
            options: {
              babelrc: false,
              configFile: false,
              presets:
                target === 'react'
                  ? [require.resolve('@babel/preset-typescript')]
                  : [
                      [
                        require.resolve('@babel/preset-typescript'),
                        { isTSX: true, allExtensions: true },
                      ],
                      [
                        require.resolve('babel-preset-solid'),
                        { generate: 'dom' },
                      ],
                    ],
            },
          },
        ],
      },
      plugins: [
        tanstackRouter({
          target,
          routesDirectory: path.join(root, 'routes'),
          generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
          ...options.pluginOptions,
        }),
      ],
      infrastructureLogging: { level: 'none' },
      stats: 'none',
    })

    compiler.hooks.invalid.tap('webpack-hmr-page', () => {
      busy = true
    })
    compiler.hooks.watchRun.tap('webpack-hmr-page', () => {
      started++
      busy = true
    })
    compiler.hooks.done.tap('webpack-hmr-page', (stats) => {
      busy = false
      compileErrors = stats.hasErrors()
        ? stats
            .toJson({ all: false, errors: true })
            .errors!.map((error) => error.message)
        : []
    })
    // (also when a plugin's `watchRun` threw: no compile started then)
    compiler.hooks.failed.tap('webpack-hmr-page', (error) => {
      busy = false
      failures++
      compileErrors = [error.stack ?? error.message]
    })

    server = new WebpackDevServer(
      {
        host: '127.0.0.1',
        port: 0,
        hot: true,
        static: { directory: path.join(root, 'public'), watch: false },
        historyApiFallback: true,
        setupExitSignals: false,
        client: { overlay: false, logging: 'warn' },
      },
      compiler,
    )
    await server.start()
    listening = true
    port = (server.server!.address() as AddressInfo).port
    page = await openPage(`http://127.0.0.1:${port}/`)
    await page.waitForText(options.ready, { selector: '#app' })
  } catch (error) {
    await close()
    throw error
  }
  const opened = page

  /** The page's requests in flight (hot-update fetches, a reload). */
  const requests = trackRequests(opened)
  /** What `#app` shows now, without waiting for it (an edit may remove it). */
  const text = async () => {
    try {
      return await opened.page.evaluate(
        () => document.querySelector('#app')?.textContent ?? '',
      )
    } catch {
      // The page is reloading
      return ''
    }
  }
  /** A compile error is no pinned outcome: a plain Error (pins-setup.ts). */
  const throwCompileErrors = () => {
    if (compileErrors.length > 0) {
      throw new Error(`the edit did not compile:\n${compileErrors.join('\n')}`)
    }
  }
  /** Writes `files`, then waits until webpack compiled them: a compile started after the write and nothing compiles or is pending. */
  const write = async (files: Record<string, string>, deadline: number) => {
    const compiles = started
    const failed = failures
    for (const [file, code] of Object.entries(files)) {
      await writeFile(path.join(root, file), code)
    }
    // (twice in a row: a compile can follow a compile at once)
    let quietChecks = 0
    await vi.waitFor(
      () => {
        quietChecks =
          (started > compiles || failures > failed) && !busy
            ? quietChecks + 1
            : 0
        if (quietChecks < 2) {
          throw new SettleTimeout(
            `webpack did not compile the edit of ${Object.keys(files).join(', ')}`,
          )
        }
      },
      { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
    )
  }

  return {
    page: opened,
    root,
    url: `http://127.0.0.1:${port}/`,
    write: async (files) => {
      await write(files, Date.now() + editTimeout)
      return compileErrors
    },
    edit: async (files, expected, { outcome = false } = {}) => {
      const start = {
        loads: opened.loads(),
        errors: opened.errors.length,
      }
      const deadline = Date.now() + editTimeout
      await write(files, deadline)
      // The edit's outcome: the page shows the edit with no compile error
      // (an assertion only for the test's `outcome`: in a pin, every step
      // before the pinned one fails as no assertion, pins-setup.ts), then it
      // shows it with nothing in flight
      const observed = async () => ({ shows: await text(), compileErrors })
      if (outcome) {
        // Until the page shows the edit with nothing in flight, within the
        // edit's whole bound: no assertion while it waits. A compile error
        // is no pinned outcome (a plain Error); at the bound, a page with
        // nothing in flight reached its final state: the assertion.
        let quiet = false
        await vi
          .waitFor(
            async () => {
              quiet = !busy && requests() === 0
              if (
                compileErrors.length > 0 ||
                (quiet && (await text()).includes(expected))
              ) {
                return
              }
              throw new SettleTimeout(
                `the page after the edit did not settle: ${requests()} request(s) in flight`,
              )
            },
            { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
          )
          .catch((error: unknown) => {
            if (!quiet) {
              throw error
            }
          })
        throwCompileErrors()
        // (the test's own `expect`: a concurrent test's polls are its own)
        const { expect: testExpect = expect } = at
        testExpect(await text(), 'the page after the edit').toContain(expected)
      } else {
        await vi.waitFor(
          async () => {
            const seen = await observed()
            if (seen.compileErrors.length > 0) {
              return
            }
            if (!seen.shows.includes(expected)) {
              throw new SettleTimeout(
                `the page after the edit does not show ${expected}: ${JSON.stringify(seen)}`,
              )
            }
          },
          { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
        )
      }
      // (twice in a row: a page that showed a hot update can still reload)
      let quietChecks = 0
      await vi.waitFor(
        async () => {
          if (compileErrors.length > 0) {
            return
          }
          quietChecks =
            !busy && requests() === 0 && (await text()).includes(expected)
              ? quietChecks + 1
              : 0
          if (quietChecks < 2) {
            throw new SettleTimeout(
              `the page did not settle: ${requests()} request(s) in flight`,
            )
          }
        },
        { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
      )
      // (a compile that ended meanwhile, too: it ends the waits above)
      throwCompileErrors()
      return {
        reloaded: opened.loads() > start.loads,
        errors: opened.errors.slice(start.errors),
      }
    },
    close,
  }
}
