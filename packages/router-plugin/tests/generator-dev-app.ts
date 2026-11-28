/**
 * The route generator on a running dev server, as an app sees it: a real
 * dev server (Vite with the router plugin and `@vitejs/plugin-react`,
 * Rsbuild with the router plugin's Rspack entry and `@rsbuild/plugin-react`,
 * or `webpack-dev-server` with the router plugin's webpack entry, the setup
 * of `docs/router/installation/with-webpack.md`) serves a React app with
 * file-based routes in `routes/` and the real `@tanstack/react-router`, a
 * real browser page (headless Chromium) runs it,
 * and the test creates, edits, renames and deletes files on disk, which the
 * dev server's own watchers report (and the generator's, on Rspack and
 * webpack).
 *
 * The test reads what an app shows: the live router's routes (the app's
 * own router, which its entry publishes as `window.__APP_ROUTER__`), what a
 * page renders at a path, and which scripts the page loaded before and
 * after a navigation (code splitting: a route's component loads when the
 * app navigates to it). `settle()` waits for the dev server by its events
 * (the harnesses' own `settle()`), then for the page's outcome: neither the
 * dev server nor the page has work in flight, never on how many hot updates
 * or invalidations an edit takes.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import {
  mkdir,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { mergeRsbuildConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import react from '@vitejs/plugin-react'
import { parseSync } from 'vite'
import webpack from 'webpack'
import WebpackDevServer from 'webpack-dev-server'
import { expect, vi } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import {
  capturePrinted,
  openDiagnosticChannel,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  createApp,
  oxcLoader,
} from '@tanstack/compiler-test-utils/build-harness'
import { SettleTimeout } from '@tanstack/compiler-test-utils/run-node'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { tanstackRouter as tanstackRouterRspack } from '../src/rspack'
import { tanstackRouter } from '../src/vite'
import { tanstackRouter as tanstackRouterWebpack } from '../src/webpack'
import { holdsMarker } from './route-app'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { AddressInfo } from 'node:net'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'
import type { WebpackPluginInstance } from 'webpack'
import type { Config } from '../src/vite'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

export type Bundler = 'vite' | 'rsbuild' | 'webpack'

/** A root route that renders `MARK_ROOT` around its child routes. */
export const rootRoute = `import { Outlet, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: () => (
    <main>
      MARK_ROOT
      <Outlet />
    </main>
  ),
})
`

/** A route file whose component renders `text`. */
export const route = (routePath: string, text: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${routePath}')({
  component: Page,
})
function Page() {
  return <p>${text}</p>
}
`

/** The app's entry, importing the route tree from `routeTree` (relative to the app root). */
export const appEntry = (
  routeTree = './routeTree.gen',
) => `import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { routeTree } from '${routeTree}'
const router = createRouter({ routeTree })
// The app's own reference to its router, for the test to read
;(window as any).__APP_ROUTER__ = router
createRoot(document.getElementById('app')!).render(<RouterProvider router={router} />)
`

const main = appEntry()

/**
 * Dependencies the app imports, pre-bundled up front as Vite does for an app
 * that installed them (the router package is a linked workspace package
 * here, which Vite would otherwise serve as source and discover the
 * dependencies of late, reloading the page).
 */
const prebundled = [
  'react',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@tanstack/react-router',
]

/** A route of the live router. */
export interface LiveRoute {
  id: string
  fullPath: string
  /** Id of the parent route (none for the root route). */
  parent: string | undefined
}

export interface GeneratorDevApp {
  root: string
  /** Content of an app file (relative to the app root). */
  read: (relative: string) => Promise<string>
  /**
   * Writes app files (relative to the app root; `null` deletes a file)
   * without waiting for the dev server.
   */
  write: (files: Record<string, string | null>) => Promise<void>
  /** Moves an app file without waiting for the dev server. */
  rename: (from: string, to: string) => Promise<void>
  /**
   * Waits until the dev server is done with every write so far, and (Vite)
   * the page with what the server sent it meanwhile: neither the dev server
   * (transforms) nor the page (module and hot-update fetches, the document
   * of a reload) has work in flight. A
   * report of an edit therefore comes before the next write. `timeout`
   * bounds the wait in all.
   */
  settle: (options?: { timeout?: number }) => Promise<void>
  /** `write(files)`, then `settle()`. */
  edit: (files: Record<string, string | null>) => Promise<void>
  /** The browser page running the app (a new one at each `visit()`). */
  page: BrowserPage
  /**
   * Loads `pathname` in a new page (which starts the record of loaded
   * scripts anew) and waits until the app shows `expected`.
   */
  visit: (pathname: string, expected: string | RegExp) => Promise<void>
  /**
   * Navigates the running app to `pathname` (the live router, no page load)
   * and waits until it shows `expected`.
   */
  navigate: (pathname: string, expected: string | RegExp) => Promise<void>
  /**
   * webpack and Rsbuild: stops the dev server (the bundler's cache is
   * written), writes `files` while no dev server runs, starts a new one on
   * the app, with new plugin instances, and opens the app at `/` once it
   * settled (`persistentCache`: a start from the cache).
   */
  restart: (files?: Record<string, string | null>) => Promise<void>
  /** The routes of the live router in the page, sorted by id. */
  routes: () => Promise<Array<LiveRoute>>
  /** Each script the page loaded since the last `visit()`. */
  scripts: () => Promise<Array<{ url: string; code: string }>>
  /**
   * Errors of the dev server in the state after the last edit settled
   * (SPEC §8: the state after the last write; not the states an edit passes
   * through): Vite's errors logged since the last `settle()` ended, the
   * last compile's errors on Rsbuild.
   */
  errors: () => Array<string>
  /**
   * Stops the dev server (and closes the page), like stopping `vite`/
   * `rsbuild dev`, but keeps the app on disk, to edit it afterwards and
   * observe that nothing reacts; the app is removed when the test ends.
   */
  stop: () => Promise<void>
  /** A point in the app's diagnostics, to read those after it. */
  mark: () => DiagnosticsMark
  /**
   * What the app reported through every real channel (since `since`, by
   * default since it started), as diagnostics (`@tanstack/compiler-test-
   * utils/diagnostics`): what its plugins printed (every `console` method,
   * `log`/`info`/`debug` and stdout writes as `info`, stderr writes as
   * `warning`; e.g. the generator), and the dev server's own errors
   * and warnings (Vite's logger, Rsbuild's compile errors and warnings). A
   * report may come through any of them (SPEC G5, §5.7).
   */
  diagnostics: (since?: DiagnosticsMark) => Array<Diagnostic>
}

/** How many diagnostics each channel had at a point (`mark()`). */
export interface DiagnosticsMark {
  console: number
  server: number
}

export interface GeneratorDevAppOptions {
  bundler: Bundler
  /**
   * App files relative to its root: route files in `routes/`
   * (`routes/__root.tsx` defaults to `rootRoute`) and other modules.
   */
  files: Record<string, string>
  /**
   * Router plugin options over the defaults (`autoCodeSplitting: true`), or
   * a function of the app root returning them (the Rspack plugin resolves
   * relative paths from the working directory).
   */
  pluginOptions?: Partial<Config> | ((root: string) => Partial<Config>)
  /** Workspace packages linked into the app's `node_modules`. */
  links?: Array<string>
  /** Symbolic links in the app (link → target, both relative to its root). */
  symlinks?: Record<string, string>
  /** webpack: the app's own configuration over the harness's (e.g. `snapshot`; its `plugins` come after the router's). */
  webpack?: Record<string, unknown>
  /** Rsbuild: the app's own configuration over the harness's. */
  rsbuild?: RsbuildConfig
  /**
   * webpack and Rsbuild: a compilation stops at its first error (`bail`;
   * Rsbuild's through `tools.rspack`).
   */
  bail?: boolean
  /**
   * webpack and Rsbuild: the bundler's persistent cache, in the app's
   * directory (webpack's `filesystem` cache, Rsbuild's `buildCache`): a
   * `restart()` starts from it.
   */
  persistentCache?: boolean
}

/**
 * Starts a dev server on an app of `files`, waits until it settled, and
 * opens the app in a browser page at `/`.
 */
export async function generatorDevApp(
  options: GeneratorDevAppOptions,
): Promise<GeneratorDevApp> {
  const { bundler } = options
  /**
   * Every channel a plugin of the test process can print through: the
   * console's methods and direct writes to stdout and stderr (a write to
   * stderr carries no severity: it counts as a warning, a report, not as an
   * error), merged (`openDiagnosticChannel`).
   */
  const channel = await closeAtEnd(
    () => {
      const opened = openDiagnosticChannel()
      return Promise.resolve({ ...opened, stop: capturePrinted(opened) })
    },
    (opened) => {
      opened.stop()
      opened.close()
    },
  )
  const printed = () => channel.diagnostics

  const files = {
    'main.tsx': main,
    'routes/__root.tsx': rootRoute,
    ...options.files,
  }
  const symlinks = {
    ...workspacePackageLinks(options.links ?? []),
    ...options.symlinks,
  }
  let app =
    bundler === 'vite'
      ? await viteApp(files, symlinks, options.pluginOptions)
      : bundler === 'webpack'
        ? await webpackApp(
            files,
            symlinks,
            options.pluginOptions,
            { ...(options.bail && { bail: true }), ...options.webpack },
            options.persistentCache ?? false,
            () => printed().map((diagnostic) => diagnostic.text),
          )
        : await rsbuildApp(
            files,
            symlinks,
            options.pluginOptions,
            options.persistentCache ?? false,
            mergeRsbuildConfig(
              options.bail ? { tools: { rspack: { bail: true } } } : {},
              options.rsbuild ?? {},
            ),
            () => printed().map((diagnostic) => diagnostic.text),
          )
  await app.settle()

  let page: BrowserPage
  let scripts: Array<Promise<{ url: string; code: string }>> = []
  /** The page's requests in flight (module fetches, a reload's document). */
  let inFlight = new Set<unknown>()
  const waitForApp = (expected: string | RegExp) =>
    page.waitForText(expected, { selector: '#app' })
  /**
   * Opens `pathname` in a new page (and closes the last one): a page the
   * dev server's client is reloading meanwhile (e.g. after a route tree
   * update) cannot take another navigation reliably.
   */
  const open = async (pathname: string) => {
    const last = page as BrowserPage | undefined
    page = await closeAtEnd(() => openPage('about:blank'))
    await last?.close()
    scripts = []
    const requests = new Set<unknown>()
    inFlight = requests
    page.page.on('request', (request) => {
      // A navigation of the page (a reload) ends the old document: its
      // requests in flight end with it, whether or not the browser reports
      // them as finished or failed
      if (
        request.isNavigationRequest() &&
        request.frame() === page.page.mainFrame()
      ) {
        requests.clear()
      }
      requests.add(request)
    })
    // Answered: the server's work for it is done (its body, which the
    // browser may stop reading when it drops the module, is not awaited)
    page.page.on('response', (response) => requests.delete(response.request()))
    page.page.on('requestfinished', (request) => requests.delete(request))
    page.page.on('requestfailed', (request) => requests.delete(request))
    page.page.on('response', (response) => {
      // A script the server answered with an error ran no code; and
      // Playwright fetches the body of such a response again (the browser
      // kept none): a request of the harness's own, which the dev server
      // would transform and report on, late
      if (
        response.request().resourceType() === 'script' &&
        response.status() < 400
      ) {
        scripts.push(
          response.text().then(
            (code) => ({ url: response.url(), code }),
            () => ({ url: response.url(), code: '' }),
          ),
        )
      }
    })
    await page.page.goto(new URL(pathname, app.url).href)
  }
  await open('/')

  /**
   * Vite: until the page handled what the server sent it: neither the dev
   * server nor the page has work in flight (a hot update's fetches, whose
   * transforms may report errors; a reload), within one bound.
   */
  /**
   * The page's requests in flight, but for a module whose file an edit
   * deleted or renamed away: the page's hot import of it (a module it had
   * loaded) can stay unanswered, as nothing serves the file any more; what
   * the page shows decides the edit's outcome, not that request.
   */
  const pending = () =>
    [...inFlight]
      .map((request) => (request as { url: () => string }).url())
      .filter((url) => {
        const { pathname, origin } = new URL(url)
        if (
          origin !== new URL(app.url).origin ||
          !/\.[cm]?[jt]sx?$/.test(pathname)
        ) {
          return true
        }
        return existsSync(path.join(app.root, decodeURIComponent(pathname)))
      })
  const pageSettled = async (timeout = 15_000) => {
    const { hmr } = app
    if (!hmr) {
      return
    }
    // (twice in a row: a page that took in an update can still reload)
    let quietChecks = 0
    await vi.waitFor(
      async () => {
        await hmr.idle()
        quietChecks = pending().length === 0 ? quietChecks + 1 : 0
        if (quietChecks < 2) {
          throw new SettleTimeout(
            `the page still has ${pending().length} request(s) in flight: ${pending().join(', ')}`,
          )
        }
      },
      { timeout, interval: 25 },
    )
  }
  const settle = async (settleOptions?: { timeout?: number }) => {
    await app.settle(settleOptions)
    await pageSettled(settleOptions?.timeout)
  }
  const write = async (written: Record<string, string | null>) => {
    await app.write(written)
  }

  return {
    root: app.root,
    read: (relative) => readFile(path.join(app.root, relative), 'utf8'),
    write,
    rename: async (from, to) => {
      await app.rename(from, to)
    },
    settle,
    edit: async (edited) => {
      await write(edited)
      await settle()
    },
    get page() {
      return page
    },
    visit: async (pathname, expected) => {
      await open(pathname)
      await waitForApp(expected)
    },
    navigate: async (pathname, expected) => {
      await page.page.evaluate(
        (to) => (window as any).__APP_ROUTER__.navigate({ to }),
        pathname,
      )
      await waitForApp(expected)
    },
    restart: async (files = {}) => {
      if (!app.restart) {
        throw new Error(`restart: not supported on ${bundler}`)
      }
      await page.close()
      app = await app.restart(files)
      await app.settle()
      await open('/')
    },
    routes: async () => {
      const live: Array<LiveRoute> = await page.page.evaluate(() =>
        Object.values((window as any).__APP_ROUTER__.routesById).map(
          (liveRoute: any) => ({
            id: liveRoute.id,
            fullPath: liveRoute.fullPath,
            parent: liveRoute.parentRoute?.id,
          }),
        ),
      )
      return live.sort((a, b) => a.id.localeCompare(b.id))
    },
    scripts: () => Promise.all(scripts),
    errors: () => app.errors(),
    stop: async () => {
      await page.close()
      await app.stop()
    },
    mark: () => ({
      console: printed().length,
      server: app.diagnostics().length,
    }),
    diagnostics: (since = { console: 0, server: 0 }) => {
      const server = app.diagnostics().slice(since.server)
      // What the process printed outside the dev server's work reaches both
      // captures: count each entry once
      const unmatched = server.map(
        (diagnostic) => `${diagnostic.severity}\0${diagnostic.text}`,
      )
      const own = printed()
        .slice(since.console)
        .filter((diagnostic) => {
          const at = unmatched.indexOf(
            `${diagnostic.severity}\0${diagnostic.text}`,
          )
          if (at === -1) {
            return true
          }
          unmatched.splice(at, 1)
          return false
        })
      return [...own, ...server]
    },
  }
}

/** The part of a dev server the app needs. */
interface AppServer {
  root: string
  url: string
  write: (files: Record<string, string | null>) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  settle: (options?: { timeout?: number }) => Promise<void>
  errors: () => Array<string>
  close: () => Promise<void>
  stop: () => Promise<void>
  /**
   * The server's own errors and warnings so far, in order: its logger's and
   * its compilations' (what the process prints is the app's channel).
   */
  diagnostics: () => Array<Diagnostic>
  /** Vite: a wait until no transform is in flight. */
  hmr?: {
    idle: () => Promise<void>
  }
  /** Stops the server, writes `files`, and starts a new one on the app (webpack, Rsbuild). */
  restart?: (files: Record<string, string | null>) => Promise<AppServer>
}

/** Writes app files (relative to `root`; `null` deletes one). */
async function writeAppFiles(
  root: string,
  files: Record<string, string | null>,
): Promise<void> {
  for (const [file, code] of Object.entries(files)) {
    const absolute = path.join(root, file)
    if (code === null) {
      await rm(absolute, { force: true })
    } else {
      await mkdir(path.dirname(absolute), { recursive: true })
      await writeFile(absolute, code)
    }
  }
}

async function viteApp(
  files: Record<string, string>,
  symlinks: Record<string, string>,
  pluginOptions: GeneratorDevAppOptions['pluginOptions'] = {},
): Promise<AppServer> {
  const server = await closeAtEnd(() =>
    createDevServer({
      dir: harnessDir,
      prefix: '.generator-dev-vite-',
      browser: true,
      symlinks,
      files: {
        'index.html': `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`,
        ...files,
      },
      config: { optimizeDeps: { include: prebundled } },
      plugins: ({ root }) => [
        tanstackRouter({
          target: 'react',
          routesDirectory: './routes',
          generatedRouteTree: './routeTree.gen.ts',
          autoCodeSplitting: true,
          ...(typeof pluginOptions === 'function'
            ? pluginOptions(root)
            : pluginOptions),
        }),
        react(),
      ],
    }),
  )
  // Where the state after the last settled edit begins in Vite's log
  let settled = 0
  return {
    root: server.root,
    url: server.url!,
    write: server.write,
    rename: server.rename,
    settle: async () => {
      await server.settle()
      settled = server.logs.length
    },
    errors: () =>
      server.logs
        .slice(settled)
        .filter((log) => log.startsWith('error:'))
        .map((log) => log.slice('error: '.length)),
    close: server.close,
    stop: server.stop,
    // The dev server's merged channel: its logger and what the plugins it
    // runs print (console, streams), which reaches the server's capture
    diagnostics: () =>
      server.diagnostics.filter((diagnostic) => diagnostic.severity !== 'info'),
    hmr: {
      idle: () => server.idle(),
    },
  }
}

async function rsbuildApp(
  files: Record<string, string>,
  symlinks: Record<string, string>,
  pluginOptions: GeneratorDevAppOptions['pluginOptions'] = {},
  persistentCache: boolean,
  config: RsbuildConfig,
  printedTexts: () => Array<string>,
): Promise<AppServer> {
  const first = await closeAtEnd(() =>
    createRsbuildDevServer({
      dir: harnessDir,
      prefix: '.generator-dev-rsbuild-',
      browser: true,
      entry: 'main.tsx',
      symlinks,
      files,
      config: mergeRsbuildConfig(
        {
          html: { mountId: 'app' },
          ...(persistentCache && { performance: { buildCache: true } }),
        },
        config,
      ),
      plugins: ({ root }) => [
        pluginReact(),
        {
          name: 'generator-dev-app',
          setup(api) {
            api.modifyRspackConfig((config) => {
              config.plugins.push(
                tanstackRouterRspack({
                  target: 'react',
                  // The Rspack plugin resolves relative paths from the working
                  // directory
                  routesDirectory: path.join(root, 'routes'),
                  generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
                  autoCodeSplitting: true,
                  ...(typeof pluginOptions === 'function'
                    ? pluginOptions(root)
                    : pluginOptions),
                }),
              )
            })
          },
        } satisfies RsbuildPlugin,
      ],
    }),
  )
  return rsbuildAppServer(first, printedTexts)
}

/** The `AppServer` of an Rsbuild dev server (`rsbuildApp`, and again after `restart`). */
function rsbuildAppServer(
  server: RsbuildDevServer,
  printedTexts: () => Array<string>,
): AppServer {
  // What the test process printed and what the dev server's own capture
  // received (the generator prints in the server's scope), since a mark
  const mark = () => ({
    printed: printedTexts().length,
    server: server.diagnostics.length,
  })
  let logsBefore = mark()
  const loggedSince = (since: ReturnType<typeof mark>) => [
    ...printedTexts().slice(since.printed),
    ...server.diagnostics
      .slice(since.server)
      .map((diagnostic) => diagnostic.text),
  ]
  return {
    root: server.root,
    url: server.url!,
    write: async (written) => {
      logsBefore = mark()
      await server.write(written)
    },
    rename: async (from, to) => {
      logsBefore = mark()
      await server.rename(from, to)
    },
    settle: (settleOptions = {}) =>
      server.settle({
        ...settleOptions,
        // The generator reports a route file it cannot handle, which no
        // compile then reads
        accept: (relative) =>
          loggedSince(logsBefore).some((log) => log.includes(relative)),
      }),
    errors: () => [...server.errors],
    close: server.close,
    stop: server.stop,
    // The dev server's merged channel: its compilations, Rsbuild's logger and what the plugins it
    // runs print (console, streams), which reaches the server's capture
    diagnostics: () =>
      server.diagnostics.filter((diagnostic) => diagnostic.severity !== 'info'),
    restart: async (written) => {
      await server.stop()
      await writeAppFiles(server.root, written)
      const restarted = await closeAtEnd(() => server.restart())
      return rsbuildAppServer(restarted, printedTexts)
    },
  }
}

/**
 * `webpack-dev-server` (`hot: true`) on the app, its TypeScript and JSX
 * compiled by the harness's loader (webpack has no transform of its own).
 * `settle()` waits until a compile started after the last write (or the
 * generator reported a written file, which no compile then reads) and webpack
 * has nothing compiling or pending.
 */
async function webpackApp(
  files: Record<string, string>,
  symlinks: Record<string, string>,
  pluginOptions: GeneratorDevAppOptions['pluginOptions'] = {},
  config: GeneratorDevAppOptions['webpack'] = {},
  persistentCache: boolean,
  printedTexts: () => Array<string>,
): Promise<AppServer> {
  const app = await closeAtEnd(
    () =>
      createApp({
        dir: harnessDir,
        prefix: '.generator-dev-webpack-',
        symlinks,
        files: {
          'public/index.html': `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script src="/main.js"></script>
  </body>
</html>
`,
          ...files,
        },
      }),
    (opened) => opened.dispose(),
  )
  const root = app.root
  // Files older than the watcher's start: webpack's watcher reports a file
  // modified right before it started as changed
  const past = new Date(Date.now() - 60_000)
  for (const file of Object.keys(files)) {
    await utimes(path.join(root, file), past, past)
  }
  const { plugins: ownPlugins = [], ...own } = config as {
    plugins?: Array<WebpackPluginInstance>
  }
  /** A dev server on the app (again, after `restart`). */
  const serve = async (): Promise<AppServer> => {
    const compiler = webpack({
      mode: 'development',
      context: root,
      entry: { main: './main.tsx' },
      output: { path: path.join(root, 'dist'), publicPath: '/' },
      resolve: { extensions: ['.ts', '.tsx', '.js'] },
      module: {
        rules: [
          {
            test: /\.tsx?$/,
            include: root,
            loader: oxcLoader,
            options: { development: true },
          },
        ],
      },
      plugins: [
        tanstackRouterWebpack({
          target: 'react',
          routesDirectory: path.join(root, 'routes'),
          generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
          ...(typeof pluginOptions === 'function'
            ? pluginOptions(root)
            : pluginOptions),
        }),
        ...ownPlugins,
      ],
      infrastructureLogging: { level: 'none' },
      stats: 'none',
      ...(persistentCache && {
        cache: {
          type: 'filesystem',
          cacheDirectory: path.join(root, 'node_modules/.cache/webpack'),
        },
      }),
      ...own,
    })
    /**
     * Compiles started, whether one runs or is pending, and the last one's
     * errors. Its own flags, not webpack-dev-middleware's valid state (as
     * `webpack-hmr-page.ts`): that stays invalid after a failed (`bail`) compile.
     */
    let started = 0
    let compiling = false
    let invalidated = false
    let errors: Array<string> = []
    const diagnostics: Array<Diagnostic> = []
    const name = 'generator-dev-app'
    compiler.hooks.invalid.tap(name, () => {
      invalidated = true
    })
    compiler.hooks.watchRun.tap(name, () => {
      started++
      compiling = true
      invalidated = false
    })
    compiler.hooks.done.tap(name, (stats) => {
      compiling = false
      const json = stats.toJson({ all: false, errors: true, warnings: true })
      errors = (json.errors ?? []).map((error) => error.message)
      for (const [severity, list] of [
        ['error', json.errors ?? []],
        ['warning', json.warnings ?? []],
      ] as const) {
        for (const entry of list) {
          diagnostics.push({ severity, text: entry.message, raw: entry })
        }
      }
    })
    compiler.hooks.failed.tap(name, (error) => {
      compiling = false
      errors = [error.stack ?? error.message]
      // (a compilation that stopped at its first error: `bail`)
      diagnostics.push({ severity: 'error', text: error.message, raw: error })
    })
    const server = new WebpackDevServer(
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
    let stopped: Promise<void> | undefined
    const stop = () => {
      stopped ??= (async () => {
        await server.stop()
        // (the cache is written when the compiler closes)
        await new Promise<void>((resolve, reject) =>
          compiler.close((error) => (error ? reject(error) : resolve())),
        )
      })()
      return stopped
    }
    await closeAtEnd(() => server.start(), stop)
    const port = (server.server!.address() as AddressInfo).port
    /** `started` at the last write; `-1`: the first compile is owed. */
    let writtenAt = -1
    /** The files of the last write (relative), and what the process had printed before it. */
    let lastWrite: { files: Array<string>; printed: number } = {
      files: [],
      printed: 0,
    }
    const reportedByGenerator = () =>
      printedTexts()
        .slice(lastWrite.printed)
        .some((text) => lastWrite.files.some((file) => text.includes(file)))
    const write = async (written: Record<string, string | null>) => {
      writtenAt = started
      lastWrite = {
        files: Object.keys(written),
        printed: printedTexts().length,
      }
      await writeAppFiles(root, written)
    }
    return {
      root,
      url: `http://127.0.0.1:${port}/`,
      write,
      rename: async (from, to) => {
        writtenAt = started
        lastWrite = { files: [from, to], printed: printedTexts().length }
        await mkdir(path.dirname(path.join(root, to)), { recursive: true })
        await rename(path.join(root, from), path.join(root, to))
      },
      settle: (settleOptions = {}) => {
        let quietChecks = 0
        return vi.waitFor(
          () => {
            // (twice in a row: a compile can follow a compile at once)
            quietChecks =
              (started > writtenAt || reportedByGenerator()) &&
              !compiling &&
              !invalidated
                ? quietChecks + 1
                : 0
            if (quietChecks < 2) {
              throw new SettleTimeout(
                `webpack did not compile the app after the last write (${started} compiles started)`,
              )
            }
          },
          { timeout: settleOptions.timeout ?? 20_000, interval: 25 },
        )
      },
      errors: () => [...errors],
      close: stop,
      stop,
      diagnostics: () => [...diagnostics],
      restart: async (written) => {
        await stop()
        await writeAppFiles(root, written)
        return serve()
      },
    }
  }
  return serve()
}

/** A marker that occurs in no source (where an import statement was). */
const owned = '\u0000'

/**
 * The path a route file's `createFileRoute(path)` call names (parsed), the
 * file's code outside its import statements with that string literal left
 * out (`rest`), and what the import statements bind (`imports`): the
 * generator may write, edit, merge, reorder or reprint import statements
 * (SPEC J1.2), so they are compared by their bindings, and the lines
 * holding only import statements go, with the blank lines next to them or
 * at the start of the file (where a removed import leaves its line break
 * and blanks). The call is found by
 * its binding, not its spelling: a local the file imports as
 * `createFileRoute` (an alias included) or a member of a namespace import
 * (`router.createFileRoute`); in a file that imports no such binding, a
 * call of `createFileRoute` by that name.
 */
export function createFileRouteCall(code: string): {
  path: string | undefined
  rest: string
  imports: Array<string>
} {
  const { program } = parseSync('route.tsx', code, { sourceType: 'module' })
  const locals = new Set<string>()
  const namespaces = new Set<string>()
  const imports = new Set<string>()
  const spans: Array<[number, number, string]> = []
  for (const statement of program.body as Array<any>) {
    if (statement.type !== 'ImportDeclaration') {
      continue
    }
    spans.push([statement.start, statement.end, owned])
    const source = statement.source.value
    if ((statement.specifiers ?? []).length === 0) {
      imports.add(`import ${source}`)
    }
    for (const specifier of statement.specifiers ?? []) {
      const type =
        statement.importKind === 'type' || specifier.importKind === 'type'
          ? 'type '
          : ''
      const imported =
        specifier.type === 'ImportNamespaceSpecifier'
          ? '*'
          : specifier.type === 'ImportDefaultSpecifier'
            ? 'default'
            : (specifier.imported?.name ?? specifier.imported?.value)
      imports.add(
        `${type}${imported} as ${specifier.local.name} from ${source}`,
      )
      if (
        specifier.type === 'ImportSpecifier' &&
        (specifier.imported?.name ?? specifier.imported?.value) ===
          'createFileRoute'
      ) {
        locals.add(specifier.local.name)
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        namespaces.add(specifier.local.name)
      }
    }
  }
  if (locals.size === 0 && namespaces.size === 0) {
    locals.add('createFileRoute')
  }
  const isFactory = (callee: any) =>
    (callee?.type === 'Identifier' && locals.has(callee.name)) ||
    (callee?.type === 'MemberExpression' &&
      !callee.computed &&
      callee.object?.type === 'Identifier' &&
      namespaces.has(callee.object.name) &&
      callee.property?.name === 'createFileRoute')
  let found: { value: string; start: number; end: number } | undefined
  const visit = (node: unknown) => {
    if (found || !node || typeof node !== 'object') {
      return
    }
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    const candidate = node as Record<string, any>
    if (
      candidate.type === 'CallExpression' &&
      isFactory(candidate.callee) &&
      candidate.arguments?.[0]?.type === 'Literal' &&
      typeof candidate.arguments[0].value === 'string'
    ) {
      const literal = candidate.arguments[0]
      found = { value: literal.value, start: literal.start, end: literal.end }
      return
    }
    for (const value of Object.values(candidate)) {
      visit(value)
    }
  }
  visit(program)
  if (found) {
    spans.push([found.start, found.end, ''])
  }
  spans.sort((a, b) => a[0] - b[0])
  let text = ''
  let last = 0
  for (const [start, end, marker] of spans) {
    text += code.slice(last, start) + marker
    last = end
  }
  text += code.slice(last)
  const lines = text.split(/(?<=\n|\r(?!\n))/)
  const blank = (line: string) => line.replaceAll(owned, '').trim() === ''
  let rest = ''
  for (let index = 0; index < lines.length; ) {
    if (!blank(lines[index]!)) {
      rest += lines[index++]
      continue
    }
    // A run of blank lines and lines holding import statements only
    const start = index
    while (index < lines.length && blank(lines[index]!)) {
      index++
    }
    const run = lines.slice(start, index)
    if (start > 0 && !run.some((line) => line.includes(owned))) {
      rest += run.join('')
    }
  }
  return { path: found?.value, rest, imports: [...imports].sort() }
}

/**
 * Asserts that the route file at `relative` names `routePath` in its
 * `createFileRoute()` call and is otherwise `expected` (the route file as
 * written, whatever path it named): the same code outside the import
 * statements, and imports binding the same names (`createFileRouteCall`).
 */
export async function expectRouteFile(
  app: GeneratorDevApp,
  relative: string,
  routePath: string,
  expected: string,
) {
  const actual = createFileRouteCall(await app.read(relative))
  expect(actual.path, `the path ${relative} names`).toBe(routePath)
  const written = createFileRouteCall(expected)
  expect(actual.rest).toBe(written.rest)
  expect(actual.imports).toEqual(written.imports)
}

/** Whether each loaded script holds each text `scriptHolds` was asked for. */
const scriptMarkers = new WeakMap<object, Map<string, boolean>>()

/**
 * Whether a script the page loaded holds the user's string `text`: a
 * decoded string value of its code (`holdsMarker`), whatever its quoting,
 * escaping or JSX compilation. Every script counts, wherever it is served
 * from: a compiler's module may be served under `/node_modules/` or `/@fs/`
 * too (SPEC §5.3), and the tools' own modules hold no user marker.
 */
export function scriptHolds(
  script: { url: string; code: string },
  text: string,
) {
  // (a loaded script, as `scripts()` returns it again, is read once per text)
  let found = scriptMarkers.get(script)
  if (!found) {
    found = new Map()
    scriptMarkers.set(script, found)
  }
  let holds = found.get(text)
  if (holds === undefined) {
    holds = holdsMarker(script.code, text)
    found.set(text, holds)
  }
  return holds
}

/**
 * Asserts that the app loads the code rendering `text` (a route component's)
 * only when it navigates to `pathname`: no script the page loaded at `from`
 * holds it (`scriptHolds`), and the app shows it after navigating.
 */
export async function expectLoadedOnNavigation(
  app: GeneratorDevApp,
  from: { pathname: string; shows: string },
  pathname: string,
  text: string,
) {
  await app.visit(from.pathname, from.shows)
  expect(
    (await app.scripts())
      .filter((script) => scriptHolds(script, text))
      .map((script) => script.url),
    `scripts loaded at ${from.pathname} containing ${text}`,
  ).toEqual([])
  await app.navigate(pathname, text)
  expect(
    (await app.scripts()).some((script) => scriptHolds(script, text)),
    `a script loaded on navigating to ${pathname} contains ${text}`,
  ).toBe(true)
}
