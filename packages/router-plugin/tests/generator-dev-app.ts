/**
 * The route generator on a running dev server (Vite, Rsbuild or
 * `webpack-dev-server` as `docs/router/installation/with-webpack.md` sets it
 * up) serving a React app with routes in `routes/`, in a real browser page.
 * Tests edit files on disk and read the live router (`window.__APP_ROUTER__`),
 * what the page renders and which scripts it loaded.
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
import { indexHtml } from './route-hmr-page'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { AddressInfo } from 'node:net'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'
import type { WebpackPluginInstance } from 'webpack'
import type { Config } from '../src/vite'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

export type Bundler = 'vite' | 'rsbuild' | 'webpack'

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

export const route = (routePath: string, text: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${routePath}')({
  component: Page,
})
function Page() {
  return <p>${text}</p>
}
`

export const appEntry = (
  routeTree = './routeTree.gen',
) => `import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { routeTree } from '${routeTree}'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
createRoot(document.getElementById('app')!).render(<RouterProvider router={router} />)
`

const main = appEntry()

// (the linked router package would otherwise be discovered late: a reload)
const prebundled = [
  'react',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@tanstack/react-router',
]

export interface LiveRoute {
  id: string
  fullPath: string
  parent: string | undefined
}

export interface GeneratorDevApp {
  root: string
  read: (relative: string) => Promise<string>
  /** Writes app files (`null` deletes) without waiting. */
  write: (files: Record<string, string | null>) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  /** Until the dev server and (Vite) the page have no work in flight. */
  settle: (options?: { timeout?: number }) => Promise<void>
  edit: (files: Record<string, string | null>) => Promise<void>
  /** A new one at each `visit()`. */
  page: BrowserPage
  /** Opens `pathname` in a new page until the app shows `expected`. */
  visit: (pathname: string, expected: string | RegExp) => Promise<void>
  /** Navigates the live router until the app shows `expected`. */
  navigate: (pathname: string, expected: string | RegExp) => Promise<void>
  /**
   * webpack and Rsbuild: stops the dev server, writes `files`, starts a new
   * one (from the cache with `persistentCache`) and opens `/`.
   */
  restart: (files?: Record<string, string | null>) => Promise<void>
  routes: () => Promise<Array<LiveRoute>>
  /** Scripts loaded since the last `visit()`. */
  scripts: () => Promise<Array<{ url: string; code: string }>>
  /** Dev server errors of the state after the last settled edit (SPEC §8). */
  errors: () => Array<string>
  /** Stops the dev server and the page; the app stays on disk. */
  stop: () => Promise<void>
  mark: () => DiagnosticsMark
  /**
   * What the app reported (since `since`) on every channel: what its plugins
   * printed and the dev server's errors and warnings (SPEC G5, §5.7).
   */
  diagnostics: (since?: DiagnosticsMark) => Array<Diagnostic>
}

export interface DiagnosticsMark {
  console: number
  server: number
}

export interface GeneratorDevAppOptions {
  bundler: Bundler
  /** App files; `routes/__root.tsx` defaults to `rootRoute`. */
  files: Record<string, string>
  /** Over the defaults, or a function of the app root. */
  pluginOptions?: Partial<Config> | ((root: string) => Partial<Config>)
  links?: Array<string>
  /** link → target, relative to the app root. */
  symlinks?: Record<string, string>
  /** webpack configuration over the harness's (`plugins` after the router's). */
  webpack?: Record<string, unknown>
  rsbuild?: RsbuildConfig
  /** webpack and Rsbuild: stop at the first error. */
  bail?: boolean
  /** webpack and Rsbuild: the persistent cache `restart()` starts from. */
  persistentCache?: boolean
}

/** Starts the dev server, waits until it settled, and opens `/`. */
export async function generatorDevApp(
  options: GeneratorDevAppOptions,
): Promise<GeneratorDevApp> {
  const { bundler } = options
  // (stderr writes count as warnings)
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
  let inFlight = new Set<unknown>()
  const waitForApp = (expected: string | RegExp) =>
    page.waitForText(expected, { selector: '#app' })
  // (a new page: one the client is reloading takes no navigation reliably)
  const open = async (pathname: string) => {
    const last = page as BrowserPage | undefined
    page = await closeAtEnd(() => openPage('about:blank'))
    await last?.close()
    scripts = []
    const requests = new Set<unknown>()
    inFlight = requests
    page.page.on('request', (request) => {
      // (a reload ends the old document's requests)
      if (
        request.isNavigationRequest() &&
        request.frame() === page.page.mainFrame()
      ) {
        requests.clear()
      }
      requests.add(request)
    })
    page.page.on('response', (response) => requests.delete(response.request()))
    page.page.on('requestfinished', (request) => requests.delete(request))
    page.page.on('requestfailed', (request) => requests.delete(request))
    page.page.on('response', (response) => {
      // (Playwright would refetch an error's body: a request of its own)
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

  // (a module an edit deleted may stay unanswered: the page decides)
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
      // (both captures get what the process printed: once each)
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

interface AppServer {
  root: string
  url: string
  write: (files: Record<string, string | null>) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  settle: (options?: { timeout?: number }) => Promise<void>
  errors: () => Array<string>
  close: () => Promise<void>
  stop: () => Promise<void>
  diagnostics: () => Array<Diagnostic>
  hmr?: {
    idle: () => Promise<void>
  }
  restart?: (files: Record<string, string | null>) => Promise<AppServer>
}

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
        'index.html': indexHtml,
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
  // (the logs since the last edit: its errors)
  let edited = 0
  return {
    root: server.root,
    url: server.url!,
    write: async (written) => {
      edited = server.logs.length
      await server.write(written)
    },
    rename: async (from, to) => {
      edited = server.logs.length
      await server.rename(from, to)
    },
    settle: async () => {
      await server.settle()
    },
    errors: () =>
      server.logs
        .slice(edited)
        .filter((log) => log.startsWith('error:'))
        .map((log) => log.slice('error: '.length)),
    close: server.close,
    stop: server.stop,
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

function rsbuildAppServer(
  server: RsbuildDevServer,
  printedTexts: () => Array<string>,
): AppServer {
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
        // (a file the generator reported is read by no compile)
        accept: (relative) =>
          loggedSince(logsBefore).some((log) => log.includes(relative)),
      }),
    errors: () => [...server.errors],
    close: server.close,
    stop: server.stop,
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
 * `webpack-dev-server` (`hot: true`), the harness's loader compiling TS/JSX;
 * `settle()`: a compile started after the last write (or the generator
 * reported the file) and nothing compiles or is pending.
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
  // (webpack's watcher reports a file modified right before it started)
  const past = new Date(Date.now() - 60_000)
  for (const file of Object.keys(files)) {
    await utimes(path.join(root, file), past, past)
  }
  const { plugins: ownPlugins = [], ...own } = config as {
    plugins?: Array<WebpackPluginInstance>
  }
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
    // (own flags: webpack-dev-middleware stays invalid after a `bail` compile)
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
        await new Promise<void>((resolve, reject) =>
          compiler.close((error) => (error ? reject(error) : resolve())),
        )
      })()
      return stopped
    }
    await closeAtEnd(() => server.start(), stop)
    const port = (server.server!.address() as AddressInfo).port
    let writtenAt = -1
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

const owned = '\u0000'

/**
 * The path a route file's `createFileRoute(path)` names (by binding: alias or
 * namespace member), the code outside import statements without it (`rest`),
 * and the imports' bindings: the generator may rewrite imports (SPEC J1.2).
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
 * The route file at `relative` names `routePath` and is otherwise `expected`
 * (`createFileRouteCall`).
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

const scriptMarkers = new WeakMap<object, Map<string, boolean>>()

/**
 * Whether a loaded script holds the string `text` (`holdsMarker`), wherever
 * it is served from (SPEC §5.3).
 */
export function scriptHolds(
  script: { url: string; code: string },
  text: string,
) {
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
 * No script loaded at `from` holds `text`; one does after navigating to
 * `pathname`.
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
