/**
 * Route HMR of the webpack entry as an app sees it: `webpack-dev-server`
 * (`hot: true`, as `docs/router/installation/with-webpack.md`), a real page
 * with webpack's HMR client, a route file edited on disk. React apps write no
 * JSX (no React Refresh: route HMR alone decides); Solid uses
 * `babel-preset-solid`. An edit settles on its outcome within one bound.
 */
import { utimes } from 'node:fs/promises'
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
import { saveAppFile } from '@tanstack/compiler-test-utils/save-file'
import { tanstackRouter } from '../src/webpack'
import { rootRouteOf } from './build-harness'
import type { AddressInfo } from 'node:net'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { Config } from '../src/webpack'
import type { At } from './test'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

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
  devtool?: string
  pluginOptions?: Partial<Config>
  /** React routes: TypeScript without JSX; Solid: TSX. */
  files: Record<string, string>
  ready: string
}

export interface WebpackEditResult {
  reloaded: boolean
  errors: Array<string>
}

export interface WebpackHmrPage {
  page: BrowserPage
  root: string
  url: string
  /** Writes files until webpack compiled them: the compile's errors. */
  write: (files: Record<string, string>) => Promise<Array<string>>
  /**
   * `write`, then until the page shows `expected` with nothing in flight
   * (one 20 s bound): a `SettleTimeout`, or an assertion for `outcome`.
   */
  edit: (
    files: Record<string, string>,
    expected: string,
    options?: { outcome?: boolean },
  ) => Promise<WebpackEditResult>
  close: () => Promise<void>
}

const editTimeout = 20_000

/** Starts the dev server, opens the page and waits until it shows `ready`. */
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
      'routes/__root.tsx': rootRouteOf(target),
      ...options.files,
    },
  })
  const root = app.root
  let started = 0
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
  try {
    // (webpack's watcher reports a file modified right before it started)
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

    compiler.hooks.watchRun.tap('webpack-hmr-page', () => {
      started++
    })
    compiler.hooks.done.tap('webpack-hmr-page', (stats) => {
      compileErrors = stats.hasErrors()
        ? stats
            .toJson({ all: false, errors: true })
            .errors!.map((error) => error.message)
        : []
    })
    compiler.hooks.failed.tap('webpack-hmr-page', (error) => {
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
  const devServer = server

  const requests = trackRequests(opened)
  const text = async () => {
    try {
      return await opened.text('#app')
    } catch {
      return ''
    }
  }
  // (a compile error is no pinned outcome: a plain Error)
  const throwCompileErrors = () => {
    if (compileErrors.length > 0) {
      throw new Error(`the edit did not compile:\n${compileErrors.join('\n')}`)
    }
  }
  const valid = () => devServer.middleware!.context.state
  const write = async (files: Record<string, string>, deadline: number) => {
    const compiles = started
    for (const [file, code] of Object.entries(files)) {
      await saveAppFile(root, path.join(root, file), code)
    }
    // (twice in a row: a compile can follow a compile at once)
    let quietChecks = 0
    await vi.waitFor(
      () => {
        quietChecks = started > compiles && valid() ? quietChecks + 1 : 0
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
      const observed = async () => ({ shows: await text(), compileErrors })
      if (outcome) {
        // (at the bound, a page with nothing in flight is the outcome)
        let quiet = false
        await vi
          .waitFor(
            async () => {
              quiet = valid() && requests() === 0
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
        const { expect: testExpect = expect } = at
        testExpect(await text(), 'the page after the edit').toContain(expected)
      } else {
        await vi.waitFor(
          async () => {
            const seen = await observed()
            if (!seen.shows.includes(expected) || seen.compileErrors.length) {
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
          quietChecks =
            valid() && requests() === 0 && (await text()).includes(expected)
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
      throwCompileErrors()
      return {
        reloaded: opened.loads() > start.loads,
        errors: opened.errors.slice(start.errors),
      }
    },
    close,
  }
}
