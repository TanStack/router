/**
 * Route HMR as an app sees it: a real Vite or Rsbuild dev server with the
 * router plugin and the framework's plugin, a real browser page with the dev
 * server's HMR client, route files edited on disk. An edit settles on its
 * outcome (the page shows it, nothing in flight) within one bound, never on
 * counts of updates or events.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pluginBabel } from '@rsbuild/plugin-babel'
import { pluginReact } from '@rsbuild/plugin-react'
import { pluginSolid } from '@rsbuild/plugin-solid'
import { pluginVue } from '@rsbuild/plugin-vue'
import { pluginVueJsx } from '@rsbuild/plugin-vue-jsx'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import solid from 'vite-plugin-solid'
import { expect, vi } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import {
  diagnosticsOf,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { trackRequests } from '@tanstack/compiler-test-utils/hmr-sync'
import { createRsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import { SettleTimeout } from '@tanstack/compiler-test-utils/run-node'
import { tanstackRouter as tanstackRouterRspack } from '../src/rspack'
import { createRouterPluginContext } from '../src/context'
import {
  getConfig,
  tanStackRouterCodeSplitter,
  tanstackRouter,
  tanstackRouterGenerator,
} from '../src/vite'
import { emittedKey, observeEmitted } from './route-app'
import { rootRouteOf } from './build-harness'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { PluginOption } from 'vite'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type { Config } from '../src/vite'
import type { EmittedModules, TargetFramework } from './route-app'
import type { At } from './test'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

/** The app's page, loading `main.tsx`. */
export const indexHtml = `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`

/** The app's entry; the router is `window.__APP_ROUTER__`. */
export const mains: Record<TargetFramework, string> = {
  react: `import { createRoot } from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
createRoot(document.getElementById('app')!).render(<RouterProvider router={router} />)
`,
  solid: `import { render } from 'solid-js/web'
import { RouterProvider, createRouter } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
render(() => <RouterProvider router={router} />, document.getElementById('app')!)
`,
  vue: `import { createApp } from 'vue'
import { RouterProvider, createRouter } from '@tanstack/vue-router'
import { routeTree } from './routeTree.gen'
const router = createRouter({ routeTree })
;(window as any).__APP_ROUTER__ = router
createApp({ setup: () => () => <RouterProvider router={router} /> }).mount('#app')
`,
}

/** How a component reads a loader's data (`useLoaderData()` gives a value, an accessor or a ref). */
export const read: Record<TargetFramework, string> = {
  react: '',
  solid: '()',
  vue: '.value',
}

/** Route `/` showing `page <version> data <version>`, the second part from its loader. */
export const loaderPage = (target: TargetFramework, version: string) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p>page ${version} {data${read[target]}}</p>
}
`

const frameworkVitePlugins: Record<TargetFramework, () => PluginOption> = {
  react: () => react(),
  solid: () => solid(),
  vue: () => [vue(), vueJsx()],
}

// (Solid and Vue JSX compile with Babel on Rsbuild)
const frameworkRsbuildPlugins: Record<
  TargetFramework,
  (options: RouteHmrPageOptions) => Array<RsbuildPlugin>
> = {
  react: (options) => [
    pluginReact({ fastRefresh: options.reactRefresh ?? true }),
  ],
  solid: () => [pluginBabel({ include: /\.(?:jsx|tsx)$/ }), pluginSolid()],
  vue: () => [
    pluginBabel({ include: /\.(?:jsx|tsx)$/ }),
    pluginVue(),
    pluginVueJsx(),
  ],
}

// (the linked router package would otherwise be discovered late: a reload)
const prebundled: Record<TargetFramework, Array<string>> = {
  react: [
    'react',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
    '@tanstack/react-router',
  ],
  solid: [],
  vue: ['vue', '@tanstack/vue-router'],
}

export interface RouteHmrPageOptions {
  /** Default `vite`. */
  bundler?: 'vite' | 'rsbuild'
  /** Default `react`. */
  target?: TargetFramework
  /** Over the defaults; `null`: no options (Vite: `tsr.config.json`). */
  pluginOptions?: Partial<Config> | null
  /** Vite: options as `tanstackRouter(() => config)`. */
  pluginOptionsAsFunction?: boolean
  /** Whether the app adds its framework's plugin (default `true`). */
  frameworkPlugin?: boolean
  /** Vite: the framework's plugin before the router plugin. */
  frameworkPluginFirst?: boolean
  /** Rsbuild: `@rsbuild/plugin-react`'s `fastRefresh` (default `true`). */
  reactRefresh?: boolean
  /** Rsbuild: Rspack `output` options over Rsbuild's. */
  rspackOutput?: Record<string, unknown>
  /**
   * App files: routes in `routes/` (`__root.tsx` defaults to an empty root
   * route), `main.tsx` defaults to mounting the router into `#app`.
   */
  files: Record<string, string>
  /** Text the app shows once it rendered. */
  ready: string | RegExp
  /** More route trees, each with a plugin instance of its own (#7174). */
  moreRouteTrees?: Array<{
    routesDirectory: string
    generatedRouteTree: string
  }>
  /** Vite: generator and splitter paired by `createRouterPluginContext()` (#7313). */
  explicitContext?: boolean
}

export interface EditResult {
  reloaded: boolean
  /** The page's uncaught errors and `console.error`s since the edit began. */
  errors: Array<string>
}

export interface RouteHmrPage {
  page: BrowserPage
  root: string
  /** How many times the page loaded (its first load included). */
  loads: () => number
  click: (selector: string) => Promise<void>
  /**
   * Writes app files (`null` deletes), then waits until the app shows
   * `expected` with nothing in flight (one 15 s bound). Not showing it is a
   * `SettleTimeout`, or a failed assertion for the test's `outcome`.
   */
  edit: (
    files: Record<string, string | null>,
    expected: string | RegExp,
    options?: { outcome?: boolean },
  ) => Promise<EditResult>
  /** Runs `script` in the page: its JSON value. */
  evaluate: <T>(script: string) => Promise<T>
  /** Warnings so far: the dev server's channels and the page's console. */
  warnings: () => Array<Diagnostic>
  /** Errors the dev server reported so far. */
  serverErrors: () => Array<string>
  /** Vite: client modules the router plugin's `load` gave code (by provenance). */
  splitOutputs: () => number
  close: () => Promise<void>
}

function appWarnings(server: Array<ChannelDiagnostic>) {
  return server
    .filter((diagnostic) => diagnostic.severity === 'warning')
    .map((diagnostic) => diagnostic.text)
}

interface AppServer {
  url: string
  root: string
  diagnostics: () => Array<ChannelDiagnostic>
  /** Writes files and waits until the server handled them (`settle()`). */
  write: (files: Record<string, string | null>) => Promise<void>
  idle: () => Promise<void>
  fullReloads: () => number
  splitOutputs?: () => number
  close: () => Promise<void>
}

const defaultEditTimeout = 15_000

/** Starts the dev server, opens the page and waits until it shows `ready`. */
export async function openRouteHmrPageAt(
  at: At,
  options: RouteHmrPageOptions,
): Promise<RouteHmrPage> {
  const target = options.target ?? 'react'
  const bundler = options.bundler ?? 'vite'
  const files = {
    'main.tsx': mains[target],
    'routes/__root.tsx': rootRouteOf(target),
    ...options.files,
  }
  let serving: AppServer | undefined
  let opened: BrowserPage | undefined
  const close = async () => {
    try {
      await opened?.close()
    } finally {
      await serving?.close()
    }
  }
  try {
    serving = await (bundler === 'vite'
      ? viteServer(at, target, files, options)
      : rsbuildServer(at, target, files, options))
    opened = await openPage(serving.url)
    await opened.waitForText(options.ready, { selector: '#app' })
    await serving.idle()
  } catch (error) {
    await close()
    throw error
  }
  const page = opened
  const server = serving

  const text = async () => {
    try {
      return await page.text('#app')
    } catch {
      return ''
    }
  }
  const pageRequests = trackRequests(page)
  const serverErrors = () =>
    server
      .diagnostics()
      .filter((diagnostic) => diagnostic.severity === 'error')
      .map((diagnostic) => diagnostic.text)

  return {
    page,
    root: server.root,
    loads: () => page.loads(),
    click: async (selector) => {
      await page.page.locator(selector).first().click()
    },
    edit: async (edited, expected, { outcome = false } = {}) => {
      const start = {
        loads: page.loads(),
        errors: page.errors.length,
        fullReloads: server.fullReloads(),
        serverErrors: serverErrors().length,
      }
      const deadline = Date.now() + defaultEditTimeout
      await server.write(edited)
      // Then shown with nothing in flight twice in a row: a page that showed
      // a hot update can still reload right after (plugin-react's
      // `invalidate()`).
      const files = Object.keys(edited).join(', ')
      const { expect: testExpect = expect } = at
      const shows = async () => {
        const shown = await text()
        return typeof expected === 'string'
          ? shown.includes(expected)
          : expected.test(shown)
      }
      if (outcome) {
        // A recorded server error is no outcome (a plain Error); a page with
        // nothing in flight at the bound is: the assertion.
        const recorded = () => serverErrors().slice(start.serverErrors)
        let quiet = false
        await vi
          .waitFor(
            async () => {
              await server.idle()
              quiet = pageRequests() === 0
              if (recorded().length > 0 || (quiet && (await shows()))) {
                return
              }
              throw new SettleTimeout(
                `the page after the edit of ${files} did not settle: ${pageRequests()} request(s) in flight`,
              )
            },
            { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
          )
          .catch((error: unknown) => {
            if (!quiet) {
              throw error
            }
          })
        if (recorded().length > 0) {
          throw new Error(
            `the dev server reported errors for the edit of ${files}:\n${recorded().join('\n')}`,
          )
        }
        testExpect(await text(), `the page after the edit of ${files}`).toMatch(
          expected,
        )
      } else {
        await vi.waitFor(
          async () => {
            if (!(await shows())) {
              throw new SettleTimeout(
                `the page after the edit of ${files} shows ${JSON.stringify(await text())}, not ${String(expected)}`,
              )
            }
          },
          { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
        )
      }
      let quietChecks = 0
      await vi.waitFor(
        async () => {
          await server.idle()
          quietChecks =
            pageRequests() === 0 && (await shows()) ? quietChecks + 1 : 0
          if (quietChecks < 2) {
            throw new SettleTimeout(
              `the page after the edit of ${files} did not settle: ${pageRequests()} request(s) in flight, it shows ${JSON.stringify(await text())}`,
            )
          }
        },
        { timeout: Math.max(1, deadline - Date.now()), interval: 25 },
      )
      return {
        get reloaded() {
          return (
            page.loads() > start.loads ||
            server.fullReloads() > start.fullReloads
          )
        },
        get errors() {
          return page.errors.slice(start.errors)
        },
      }
    },
    evaluate: (script) => page.page.evaluate(script),
    splitOutputs: () => {
      if (!server.splitOutputs) {
        throw new Error('splitOutputs: a Vite page only')
      }
      return server.splitOutputs()
    },
    serverErrors,
    warnings: () => [
      ...diagnosticsOf(appWarnings(server.diagnostics()), 'warning'),
      ...diagnosticsOf(
        page.console
          .filter((message) => message.startsWith('warning: '))
          .map((message) => message.slice('warning: '.length)),
        'warning',
      ),
    ],
    close,
  }
}

function routerPluginOptions(
  target: TargetFramework,
  root: string,
  options: RouteHmrPageOptions,
): Array<Partial<Config>> {
  const app: Partial<Config> = {
    target,
    routesDirectory: path.join(root, 'routes'),
    generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
    autoCodeSplitting: true,
    ...options.pluginOptions,
  }
  return [
    app,
    ...(options.moreRouteTrees ?? []).map((tree) => ({
      ...app,
      routesDirectory: path.join(root, tree.routesDirectory),
      generatedRouteTree: path.join(root, tree.generatedRouteTree),
    })),
  ]
}

async function viteServer(
  at: At,
  target: TargetFramework,
  files: Record<string, string>,
  options: RouteHmrPageOptions,
): Promise<AppServer> {
  const emitted: EmittedModules = new Map()
  const server = await createDevServer({
    dir: harnessDir,
    ...at,
    prefix: '.route-hmr-page-',
    browser: true,
    files: {
      'index.html': indexHtml,
      ...files,
    },
    config: { optimizeDeps: { include: prebundled[target] } },
    plugins: ({ root }) => {
      if (options.pluginOptions === null && options.moreRouteTrees) {
        throw new Error('moreRouteTrees: the plugins take options')
      }
      const routers = routerPluginOptions(target, root, options).map((config) =>
        observeEmitted(
          options.pluginOptions === null
            ? tanstackRouter()
            : options.pluginOptionsAsFunction
              ? tanstackRouter(() => getConfig(config, root))
              : options.explicitContext
                ? (() => {
                    const context = createRouterPluginContext()
                    return [
                      tanstackRouterGenerator(config, context),
                      tanStackRouterCodeSplitter(config, context),
                    ]
                  })()
                : tanstackRouter(config),
          emitted,
        ),
      )
      const framework =
        options.frameworkPlugin === false
          ? []
          : [frameworkVitePlugins[target]()]
      return options.frameworkPluginFirst
        ? [...framework, ...routers]
        : [...routers, ...framework]
    },
  })
  const fullReloads = () =>
    server.hmr.filter(
      (message) =>
        message.environment === 'client' && message.type === 'full-reload',
    ).length
  return {
    url: server.url!,
    write: async (edited) => {
      await server.edit(edited)
    },
    idle: () => server.idle(),
    fullReloads,
    root: server.root,
    diagnostics: () => server.diagnostics,
    close: () => server.close(),
    splitOutputs: () =>
      [...emitted].filter(
        ([key, hooks]) =>
          key.startsWith(emittedKey('client', '')) &&
          [...hooks].some((hook) => hook.endsWith(' load')),
      ).length,
  }
}

async function rsbuildServer(
  at: At,
  target: TargetFramework,
  files: Record<string, string>,
  options: RouteHmrPageOptions,
): Promise<AppServer> {
  if (
    options.pluginOptions === null ||
    options.pluginOptionsAsFunction ||
    options.explicitContext
  ) {
    throw new Error(
      'the Rsbuild page gives the router plugin its options as an object',
    )
  }
  const server = await createRsbuildDevServer({
    dir: harnessDir,
    ...at,
    prefix: '.route-hmr-page-rsbuild-',
    browser: true,
    entry: 'main.tsx',
    files,
    config: { html: { mountId: 'app' } },
    plugins: ({ root }) => [
      ...(options.frameworkPlugin === false
        ? []
        : frameworkRsbuildPlugins[target](options)),
      {
        name: 'route-hmr-page',
        setup(api) {
          api.modifyRspackConfig((rspackConfig) => {
            Object.assign(rspackConfig.output, options.rspackOutput)
            for (const config of routerPluginOptions(target, root, options)) {
              rspackConfig.plugins.push(tanstackRouterRspack(config))
            }
          })
        },
      } satisfies RsbuildPlugin,
    ],
  })
  return {
    url: server.url!,
    write: async (edited) => {
      await server.write(edited)
      await server.settle()
    },
    idle: () => Promise.resolve(),
    // Rsbuild's client reloads the page itself: the page's loads tell
    fullReloads: () => 0,
    root: server.root,
    diagnostics: () => server.diagnostics,
    close: () => server.close(),
  }
}

/**
 * Whether a page error is the app's own `throw new Error(message)`, not a
 * code frame quoting it (an error of the edit).
 */
export function isAppError(error: string, message: string) {
  return (
    error.includes(`Error: ${message}`) &&
    !['"', "'", '`'].some((quote) =>
      error.includes(`Error(${quote}${message}${quote}`),
    )
  )
}

/**
 * A React component body statement counting its mounts under `name` (a state
 * initializer: React Refresh keeps state when it patches in place).
 */
export const countMounts = (name: string) =>
  `useState(() => { const mounts = (window.__mounts ??= {}); mounts[${JSON.stringify(name)}] = (mounts[${JSON.stringify(name)}] ?? 0) + 1 })`

export function mountsOf(app: RouteHmrPage): Promise<Record<string, number>> {
  return app.evaluate('window.__mounts ?? {}')
}

/**
 * The edit shows without errors (SPEC J2.10, J2.8); without a warning naming
 * `file` it applies in place, with one a reload is allowed (SPEC G10).
 */
export async function expectEditShownOrReportedFallback(
  app: RouteHmrPage,
  edited: Record<string, string | null>,
  expected: string | RegExp,
  file: string,
): Promise<'in place' | 'reported fallback'> {
  const result = await app.edit(edited, expected)
  expect(result.errors, 'errors of the page during the edit').toEqual([])
  const reported =
    findDiagnostics(app.warnings(), {
      severity: 'warning',
      file,
      root: app.root,
    }).length > 0
  if (!reported) {
    expect(
      result.reloaded,
      `without a warning naming ${file}, the edit applies in place`,
    ).toBe(false)
    return 'in place'
  }
  return 'reported fallback'
}
