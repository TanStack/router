/**
 * The public Start host of the fast tier: a Start app served by a real Vite
 * dev server with `tanstackStart()` of the built framework package and the
 * framework's own Vite plugin. Tests read only what the app gives a user:
 * client code in a real Chromium page (`client`), server code in the SSR
 * runner and inside a real request (`ssr`, `inRequest`), served code
 * (`served`), what a client import loads (`loads`) and diagnostics.
 *
 * One host serves many cases; a case is a directory `src/cases/c<n>` with
 * new URLs, so module instances never carry over. The watcher ignores case
 * directories, so writing a case never reloads the page; `edit` goes through
 * the watcher.
 */
import { realpathSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import solid from 'vite-plugin-solid'
import { mergeConfig, normalizePath, preview as vitePreview } from 'vite'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { globalTrapSource } from '@tanstack/compiler-test-utils/global-trap'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import {
  workspacePackage,
  workspacePackageLinks,
} from '@tanstack/compiler-test-utils/workspace-packages'
import {
  inProbeRequest,
  probeRoute,
  probeRouteFile,
  rootRouteFile,
  routerFile,
} from './request-probe'
import {
  rscDependency,
  rscPluginFactory,
  startPackages,
  startPluginFactory,
} from './start-plugins'
import type { StartFramework, StartPluginOptions } from './start-plugins'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type {
  HostBuild,
  PluginHost,
} from '@tanstack/compiler-test-utils/plugin-host'
import type { InlineConfig, Plugin, PluginOption, PreviewServer } from 'vite'

export type { StartFramework, StartPluginOptions } from './start-plugins'

export interface StartHostOptions {
  /** Default `react`. */
  framework?: StartFramework
  /** Options of `tanstackStart(options)`. */
  start?: StartPluginOptions
  /** The app's other Vite plugins, after Start's and the framework's. */
  plugins?: Array<PluginOption>
  /** Vite configuration merged over the host's (a `vite.config` of the app). */
  config?: InlineConfig
  /** Other app files by path relative to the app root. */
  files?: Record<string, string>
  /** `false`: no dev server (a host for `build()` only). */
  serve?: boolean
  /** Other built workspace packages linked into the app's `node_modules`. */
  links?: Array<string>
  /** `@vitejs/plugin-react` options. */
  react?: Parameters<typeof react>[0]
  /** Lists Start's plugin after the framework's and the app's others (default: first). */
  startLast?: boolean
  /**
   * React only: an RSC app as `@tanstack/react-start-rsc`'s guide configures
   * it; its `rsc` environment is the server-fn provider (`StartCase.rsc`).
   */
  rsc?: boolean
}

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const routerPackages: Record<StartFramework, string> = {
  react: '@tanstack/react-router',
  solid: '@tanstack/solid-router',
  vue: '@tanstack/vue-router',
}

function frameworkPlugins(
  framework: StartFramework,
  options: StartHostOptions = {},
): Array<PluginOption> {
  if (framework === 'react') {
    return [react(options.react)]
  }
  if (framework === 'solid') {
    return [solid({ ssr: true })]
  }
  // Keeps value imports nothing reads in `.tsx`, as `verbatimModuleSyntax`
  // does for Vite's transform (`appTsconfig`).
  return [vue(), vueJsx({ tsPluginOptions: { onlyRemoveTypeImports: true } })]
}

/** An absolute output directory: Start's preview server resolves it against the working directory. */
function absoluteOutDir(
  root: string,
  name: () => string = () => 'dist',
): Plugin {
  return {
    name: 'start-host:out-dir',
    // before Start's plugin, which derives its environments' outDirs from it
    enforce: 'pre',
    config: () => ({ build: { outDir: path.join(root, name()) } }),
  }
}

/**
 * The app's `tsconfig.json`. `verbatimModuleSyntax` keeps an import the
 * compiler leaves in a module, so a leak loads and is observable.
 *
 * The host also turns import protection off unless the test configures it:
 * its dev mock would hide a compiler leak (J4.12). It is tested on its own
 * (J6).
 */
const appTsconfig = (framework: StartFramework) =>
  `${JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        ...(framework === 'vue'
          ? { jsx: 'preserve', jsxImportSource: 'vue' }
          : { jsx: 'react-jsx' }),
        strict: true,
        verbatimModuleSyntax: true,
      },
    },
    null,
    2,
  )}\n`

/** How long one page run may take before the page is replaced. */
const pageRunTimeout = 10_000

/** Where a case lives: `src/cases/c<n>`. */
export const casesDir = 'src/cases'

/** What the probe route gives a callback of a production build host. */
interface ProbeContext {
  /** A case module of the server build, by `c<n>/<file>`. */
  load: (file: string) => Promise<Record<string, any>>
}

/** The page route of a production build host. */
const pageRoutePath = '/harness-page'

/**
 * Development-only globals a production page must never touch (SPEC G7). Not
 * `__TSR_ROUTER__`: the router's runtime uses it in production.
 */
const devSupportGlobals = [
  '$RefreshReg$',
  '$RefreshSig$',
  '__TSR_REACT_REFRESH__',
  '__vite_plugin_react_preamble_installed__',
]

/** Init script of the production page: records every touch of a `devSupportGlobals` name with its stack. */
const devSupportTrap = `Object.defineProperty(window, '__harnessDevSupportTouches', {
  get: ${globalTrapSource({ names: JSON.stringify(devSupportGlobals), stacks: true })},
})`

/** The case modules a production build includes (`import.meta.glob`). */
const caseGlob = `../cases/*/*.{ts,tsx,js,jsx}`
/** Each environment's glob leaves out what import protection denies there. */
const clientCaseGlob = `['${caseGlob}', '!../cases/*/*.server.*']`
const serverCaseGlob = `['${caseGlob}', '!../cases/*/*.client.*']`

/**
 * The app files of a host: router, root route and probe route. A production
 * host (`serve: false`) also gets a document shell and a page route giving
 * the page every case module through a lazy `import.meta.glob`; its probe
 * route gives callbacks the server build's case modules the same way.
 */
function appFiles(
  framework: StartFramework,
  serve: boolean,
): Record<string, string> {
  const router = routerPackages[framework]
  const files: Record<string, string> = {
    'src/router.tsx': routerFile(router),
    'src/routes/__root.tsx': rootRouteFile(router),
    [probeRouteFile]: serve
      ? probeRoute(router)
      : probeRoute(router, {
          prelude: `const cases = import.meta.glob(${serverCaseGlob})\n`,
          context: `{ load: (file: string) => cases['../cases/' + file]!() }`,
        }),
  }
  if (!serve && framework === 'vue') {
    // its production page runs no cases: the route only takes them into the build
    files['src/routes/harness-page.ts'] =
      `import { createFileRoute } from '${router}'
const cases = import.meta.glob(${clientCaseGlob})
export const Route = createFileRoute('${pageRoutePath}')({
  component: () => {
    Object.assign(window, { __harnessCases: cases, __harnessReady: true })
    return null
  },
})
`
  }
  if (!serve && framework !== 'vue') {
    const solid = framework === 'solid'
    files['src/routes/__root.tsx'] =
      `import { HeadContent, Outlet, Scripts, createRootRoute } from '${router}'
${solid ? `import { HydrationScript } from 'solid-js/web'\n` : ''}export const Route = createRootRoute({
  component: () => <Outlet />,
  shellComponent: ${solid ? '(props)' : '({ children })'} => (
    <html>
      <head>
        ${solid ? '<HydrationScript />\n        ' : ''}<HeadContent />
      </head>
      <body>
        {${solid ? 'props.children' : 'children'}}
        <Scripts />
      </body>
    </html>
  ),
})
`
    files['src/routes/harness-page.tsx'] =
      `import { ${solid ? 'onMount' : 'useEffect'} } from '${solid ? 'solid-js' : 'react'}'
import { createFileRoute } from '${router}'
const cases = import.meta.glob(${clientCaseGlob})
export const Route = createFileRoute('${pageRoutePath}')({
  component: function HarnessPage() {
    ${solid ? 'onMount(() => {' : 'useEffect(() => {'}
      Object.assign(window, { __harnessCases: cases, __harnessReady: true })
    }${solid ? '' : ', []'})
    return <main>harness</main>
  },
})
`
  }
  return files
}

/**
 * The dependencies pre-bundled up front with discovery off, so Vite's
 * optimizer never reruns and reloads the page while a case runs. Start's own
 * packages are not pre-bundled (it would take their server code into the
 * client).
 */
function prebundledModules(framework: StartFramework): Array<string> {
  const router = routerPackages[framework]
  if (framework === 'react') {
    return [
      'react',
      'react-dom',
      'react/jsx-dev-runtime',
      'react/jsx-runtime',
      'react-dom/client',
      router,
    ]
  }
  if (framework === 'solid') {
    return ['solid-js', 'solid-js/web', 'solid-js/store', router]
  }
  return ['vue', 'vue/jsx-runtime', 'vue/jsx-dev-runtime', router]
}

/** Vue, which the app's own modules import: the copy Start's Vue packages use. */
function frameworkLinks(framework: StartFramework): Record<string, string> {
  if (framework !== 'vue') {
    return {}
  }
  return {
    'node_modules/vue': realpathSync(
      path.join(workspacePackage(startPackages.vue), 'node_modules/vue'),
    ),
  }
}

/**
 * Helpers every client script of a case has in scope: `settle(run)` (`{ value }`
 * or `{ thrown }`, read by `fromPage`) and `serverFnUrls(namespace)`.
 */
export const pagePrelude = `const settle = async (run) => {
  if (typeof run !== 'function') {
    return { value: run }
  }
  try {
    return { value: await run() }
  } catch (error) {
    return { thrown: { name: error && error.name, message: String(error && error.message !== undefined ? error.message : error) } }
  }
}
const serverFnUrls = (namespace) => [...new Set(Object.values(namespace ?? {}).filter((value) => typeof value === 'function' && typeof value.url === 'string').map((value) => value.url))]`

/** What a page run of a case gives. */
export interface ClientRun<T = unknown> {
  /** The JSON value the script returned. */
  result: T
  /** Uncaught errors of the page and its `console.error` output. */
  errors: Array<string>
  /** The page's console messages during the run, as `type: text`. */
  console: Array<string>
  /** What the page requested during the run, as app paths (query stripped) or URLs. */
  requests: Array<string>
}

export interface StartCase {
  /** The case directory, relative to the app root (`src/cases/c3`). */
  dir: string
  /** URL of a case file on the dev server (default `module.tsx`). */
  url: (file?: string) => string
  /** Absolute path of a case file. */
  file: (file?: string) => string
  /** The code an environment (default `client`) serves for a case file; a failed transform rejects. */
  served: (
    file?: string,
    environment?: 'client' | 'ssr' | 'rsc',
  ) => Promise<string>
  /** The case file's namespace from the SSR module runner; calling a server fn needs `inRequest`. */
  ssr: (file?: string) => Promise<Record<string, any>>
  /** An RSC host: the case file's namespace from the `rsc` module runner. */
  rsc: (file?: string) => Promise<Record<string, any>>
  /** Runs `run` inside a real request of the app, giving what it returns or throws. */
  inRequest: <T>(run: () => T | Promise<T>) => Promise<T>
  /**
   * Imports the case file in the host's page and runs `script`, an async
   * function body with `module` and `load(file)` in scope; its JSON value is
   * `result`. A failed import or a throw rejects.
   */
  client: <T = unknown>(
    script: string,
    options?: {
      file?: string
      /** On a new page: a fresh document, no module instance kept. */
      fresh?: boolean
    },
  ) => Promise<ClientRun<T>>
  /**
   * What importing the case file in the page loads: case files as `./name`
   * (with and without extension), packages by name, other modules by URL;
   * static imports as requested and in Vite's client graph, dynamic ones by
   * the graph. A module that does not parse, compile or link fails.
   */
  loads: (file?: string) => Promise<Array<string>>
  /** What a page run of the case loaded, read as `loads` reads its own import. */
  loadsOf: (run: ClientRun, file?: string) => Array<string>
  /** What the SSR module graph reaches from an evaluated case file, named as `loads` names them. */
  serverLoads: (file?: string) => Promise<Array<string>>
  /** Everything the app's server (or production build) reported so far; mark a point with `.length`. */
  diagnostics: () => Array<ChannelDiagnostic>
}

export interface StartHost {
  /** The app root. */
  root: string
  framework: StartFramework
  /** The public plugin host (dev server, `build()`). */
  host: PluginHost
  /** Everything the dev server reported, on every channel. */
  diagnostics: Array<ChannelDiagnostic>
  /** Writes a new case (files by path relative to the case directory). */
  case: (files: Record<string, string>) => Promise<StartCase>
  /** Writes app files through the watcher and waits for the dev server to settle. */
  edit: (files: Record<string, string | null>) => Promise<void>
  /** Evaluates a page expression on the host's page as `StartCase.client` does. `fresh`: on a new page. */
  run: <T = unknown>(
    source: string,
    options?: { fresh?: boolean },
  ) => Promise<ClientRun<T>>
  /** `vite build` of the app (`PluginHost.build`). */
  build: PluginHost['build']
  /**
   * Production mode of a `serve: false` host: builds the app with every case
   * written so far and serves it as `vite preview` does. Cases then run
   * against the build (`served`, `loads`, `serverLoads` throw). A Vue host's
   * page runs no cases: open the app's own pages at `url`.
   */
  preview: (options?: {
    /** Build and serve again (closing the previous preview server and page). */
    rebuild?: boolean
  }) => Promise<StartPreview>
  /** The host's page (`StartCase.client` runs on it). */
  page: () => Promise<BrowserPage>
  /** Production mode: every touch of a development-only global the page made, with its stack. */
  devSupportTouches: () => Promise<Array<string>>
  close: () => Promise<void>
}

/** A production build of a host app, served (`StartHost.preview`). */
export interface StartPreview {
  /** The build: each environment's chunks and the merged diagnostics. */
  build: HostBuild
  /** URL of the preview server. */
  url: string
}

/** App path of a requested URL of the dev server, without its query. */
function appPath(url: string, origin: string) {
  if (!url.startsWith(origin)) {
    return url
  }
  return decodeURIComponent(url.slice(origin.length).split('?')[0]!)
}

/** Package name of a resolved file inside `node_modules` or the workspace. */
function packageOf(file: string): string | undefined {
  const normalized = file.split('?')[0]!.replace(/\\/g, '/')
  const nodeModules = normalized.lastIndexOf('/node_modules/')
  if (nodeModules !== -1) {
    const rest = normalized.slice(nodeModules + '/node_modules/'.length)
    if (rest.startsWith('.vite/deps/')) {
      return undefined
    }
    const parts = rest.split('/')
    return parts[0]!.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]
  }
  return undefined
}

/** Package of a bare specifier id (an externalized server dependency). */
function bareSpecifierPackage(id: string): string | undefined {
  if (/^[@a-z0-9][\w.-]*(?:\/[\w.-]+)*$/i.test(id) && !id.startsWith('.')) {
    const parts = id.split('/')
    return id.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]
  }
  return undefined
}

/** Starts a Start app on a dev server and its page. */
export async function createStartHost(
  options: StartHostOptions = {},
): Promise<StartHost> {
  const framework = options.framework ?? 'react'
  if (options.rsc && framework !== 'react') {
    throw new Error('rsc: React Start only')
  }
  const startFactory = await startPluginFactory(framework)
  const rscFactory = options.rsc ? await rscPluginFactory() : undefined
  const startOptions = {
    importProtection: { enabled: false },
    ...options.start,
    ...(options.rsc ? { rsc: { enabled: true } } : {}),
  }
  const userPlugins = options.plugins ?? []
  const appPlugins = (): Array<PluginOption> => {
    const others = [...frameworkPlugins(framework, options), ...userPlugins]
    const start = [
      startFactory(startOptions),
      ...(rscFactory ? [rscFactory()] : []),
    ]
    return options.startLast ? [...others, ...start] : [...start, ...others]
  }
  const serve = options.serve ?? true
  // a rebuild writes elsewhere: the process keeps the server build it imported
  let outDirName = 'dist'
  let builds = 0
  const host = await createPluginHost({
    dir: harnessDir,
    prefix: `.start-host-${framework}-`,
    client: serve,
    serve,
    plugins: (app) => [
      ...(serve ? [] : [absoluteOutDir(app.root, () => outDirName)]),
      ...appPlugins(),
    ],
    config: {
      ...options.config,
      optimizeDeps: {
        noDiscovery: true,
        ...options.config?.optimizeDeps,
        include: [
          ...prebundledModules(framework),
          ...(options.config?.optimizeDeps?.include ?? []),
        ],
      },
      server: {
        ...options.config?.server,
        watch: {
          ...options.config?.server?.watch,
          ignored: [`**/${casesDir}/**`],
        },
      },
    },
    symlinks: {
      ...workspacePackageLinks([
        startPackages[framework],
        ...(framework === 'react' ? [] : [routerPackages[framework]]),
        ...(options.rsc ? ['@tanstack/react-start-rsc'] : []),
        ...(options.links ?? []),
      ]),
      ...frameworkLinks(framework),
      ...(options.rsc
        ? {
            'node_modules/@vitejs/plugin-rsc':
              rscDependency('@vitejs/plugin-rsc'),
          }
        : {}),
    },
    files: {
      'tsconfig.json': appTsconfig(framework),
      ...appFiles(framework, serve),
      ...options.files,
    },
  })
  const root = host.root

  interface HostPage {
    opened: BrowserPage
    requests: Array<string>
    /**
     * Requests that failed in transport (not aborted): Chromium keeps a failed
     * module fetch in the module map, so later imports fail without a request.
     */
    failed: Array<string>
  }
  let previewState:
    | { server: PreviewServer; url: string; build: HostBuild }
    | undefined
  /** Base URL of whatever serves the app now: the dev or preview server. */
  const baseUrl = () => {
    if (previewState) {
      return previewState.url
    }
    if (!serve) {
      throw new Error(
        'this host serves nothing yet: call preview() after writing its cases',
      )
    }
    return host.dev.url!
  }
  const origin = () => new URL(baseUrl()).origin
  /** Opens the preview server's production page (once hydrated) or the dev server's page. */
  const openHostPage = async (): Promise<HostPage> => {
    const requests: Array<string> = []
    const failed: Array<string> = []
    const track = (opened: BrowserPage) => {
      opened.page.on('request', (request) => {
        requests.push(request.url())
      })
      opened.page.on('requestfailed', (request) => {
        const error = request.failure()?.errorText
        if (error !== 'net::ERR_ABORTED') {
          failed.push(`${request.url()}: ${error}`)
        }
      })
    }
    if (previewState && framework === 'vue') {
      throw new Error(
        "a Vue host's production page runs no cases: open preview().url",
      )
    }
    const opened = await openPage(
      'about:blank',
      previewState ? { initScript: devSupportTrap } : {},
    )
    track(opened)
    try {
      if (!previewState) {
        await opened.page.goto(
          new URL('/__plugin-host__/page.html', baseUrl()).href,
        )
        return { opened, requests, failed }
      }
      await opened.page.goto(new URL(pageRoutePath, previewState.url).href)
      try {
        await opened.page.waitForFunction(
          () => (window as unknown as Record<string, unknown>).__harnessReady,
          undefined,
          { timeout: 15_000 },
        )
      } catch (error) {
        throw new Error(
          [
            `the production page did not hydrate: ${(error as Error).message}`,
            `html: ${(await opened.page.content()).slice(0, 2000)}`,
            `errors:\n${opened.errors.join('\n') || '(none)'}`,
            `console:\n${opened.console.join('\n') || '(none)'}`,
          ].join('\n'),
        )
      }
      return { opened, requests, failed }
    } catch (error) {
      await opened.close()
      throw error
    }
  }

  /** The host's page, opened on first use. */
  let current: Promise<HostPage> | undefined
  const page = () =>
    (current ??= openHostPage().catch((error: unknown) => {
      current = undefined
      throw error
    }))
  /** Closes the host's page; the next run opens a new one. */
  const closePage = async () => {
    const closing = current
    current = undefined
    await (await closing?.catch(() => undefined))?.opened.close()
  }

  /** Whether a run holds the page (runs of a host do not overlap). */
  let running = false
  /** Runs page code on the host's page (again on a fresh document if it reloaded); runs never overlap. */
  const runInHostPage = async <T>(
    source: string,
    runOptions: { fresh?: boolean } = {},
  ): Promise<ClientRun<T>> => {
    if (running) {
      throw new Error(
        'a run of this host is still running on its page: await it first, or give the other run its own host',
      )
    }
    running = true
    try {
      return await runOnHostPage<T>(source, runOptions)
    } finally {
      running = false
    }
  }
  const runOnHostPage = async <T>(
    source: string,
    runOptions: { fresh?: boolean },
  ): Promise<ClientRun<T>> => {
    if (runOptions.fresh) {
      // A new page, not a reload: one racing the dev server's debounced
      // full reload could abort or never settle
      await closePage()
    }
    let held = await page()
    /** Whether the run's page was closed (a script that never settled). */
    const run = { dropped: false }
    let lastError: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      const { opened, requests } = held
      const loads = opened.loads()
      const firstRequest = requests.length
      const firstError = opened.errors.length
      const firstConsole = opened.console.length
      try {
        let timer: ReturnType<typeof setTimeout> | undefined
        const result = (await Promise.race([
          opened.page.evaluate(source),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              run.dropped = true
              void closePage()
              reject(
                new Error(
                  `the page run did not settle within ${pageRunTimeout} ms (the page is replaced)`,
                ),
              )
            }, pageRunTimeout)
          }),
        ]).finally(() => clearTimeout(timer))) as T
        return {
          result,
          errors: opened.errors.slice(firstError),
          console: opened.console.slice(firstConsole),
          requests: requests
            .slice(firstRequest)
            .map((url) => appPath(url, origin())),
        }
      } catch (error) {
        lastError = error
        // a failed module fetch stays in the document (`HostPage.failed`)
        if (!run.dropped && held.failed.length > 0 && attempt < 2) {
          await closePage()
          held = await page()
          continue
        }
        const navigated =
          opened.loads() !== loads ||
          /Execution context was destroyed/.test((error as Error).message)
        if (run.dropped || !navigated || previewState) {
          const errors = opened.errors.slice(firstError)
          throw new Error(
            [
              `the page run failed: ${(error as Error).message}`,
              `errors:\n${errors.join('\n') || '(none)'}`,
              `console:\n${opened.console.slice(firstConsole).join('\n') || '(none)'}`,
              `failed requests:\n${held.failed.join('\n') || '(none)'}`,
            ].join('\n'),
            { cause: error },
          )
        }
        // the page reloaded: run again on the new document
        await opened.page.waitForLoadState()
        await host.dev.idle()
      }
    }
    throw lastError
  }

  /** Runs `run` inside a real probe request to the dev or preview server. */
  const inAppRequest = <T>(
    run: (context?: ProbeContext) => T | Promise<T>,
  ): Promise<T> => inProbeRequest((url) => fetch(new URL(url, baseUrl())), run)

  const devOnly = (what: string) => {
    if (previewState || !serve) {
      throw new Error(`${what} reads the dev server: not available on a build`)
    }
  }

  let cases = 0
  const createCase = async (
    files: Record<string, string>,
  ): Promise<StartCase> => {
    const dir = `${casesDir}/c${++cases}`
    for (const [file, code] of Object.entries(files)) {
      const absolute = path.join(root, dir, file)
      await mkdir(path.dirname(absolute), { recursive: true })
      await writeFile(absolute, code)
    }
    const url = (file = 'module.tsx') => `/${dir}/${file}`
    const caseFile = (file = 'module.tsx') => path.join(root, dir, file)
    /** `./name` (and with its extension) of a case file at an app path. */
    const caseNames = (appFile: string): Array<string> => {
      const prefix = `/${dir}/`
      if (!appFile.startsWith(prefix)) {
        return []
      }
      const relative = appFile.slice(prefix.length)
      const bare = relative.replace(/\.[cm]?[jt]sx?$/, '')
      return [...new Set([`./${bare}`, `./${relative}`])]
    }
    /** Case files and packages a module graph reaches from `file`. */
    const graphLoads = (environment: 'client' | 'ssr', file: string) => {
      const devEnvironment = host.dev.vite.environments[environment]
      const graph = devEnvironment.moduleGraph
      /** Packages by their optimized file. */
      const optimized = new Map<string, string>()
      const metadata = devEnvironment.depsOptimizer?.metadata
      for (const deps of [metadata?.optimized, metadata?.discovered]) {
        for (const [name, info] of Object.entries(deps ?? {})) {
          optimized.set(path.resolve(info.file), name)
        }
      }
      const appRoot = normalizePath(root)
      const start = graph.getModulesByFile(normalizePath(caseFile(file)))
      const seen = new Set<unknown>()
      const names = new Set<string>()
      const queue = [...(start ?? [])]
      while (queue.length > 0) {
        const module = queue.shift()!
        if (seen.has(module)) {
          continue
        }
        seen.add(module)
        for (const imported of module.importedModules) {
          const id = imported.id ?? imported.url
          const appFile = imported.file?.startsWith(appRoot)
            ? `/${path.posix.relative(appRoot, imported.file)}`
            : undefined
          if (appFile) {
            for (const name of caseNames(appFile)) {
              names.add(name)
            }
          }
          const optimizedName = imported.file
            ? optimized.get(path.resolve(imported.file))
            : undefined
          const pkg = optimizedName ?? packageOf(id) ?? bareSpecifierPackage(id)
          if (pkg) {
            names.add(pkg)
          } else if (id.startsWith('\0') || !appFile) {
            names.add(id)
          }
          queue.push(imported)
        }
      }
      return names
    }
    /** The case file as a key of the build's case modules. */
    const buildKey = (file = 'module.tsx') =>
      `${dir.slice(casesDir.length + 1)}/${file}`
    const startCase: StartCase = {
      dir,
      url,
      file: caseFile,
      served: async (file, environment = 'client') => {
        devOnly('served()')
        return host.transform(url(file), environment)
      },
      ssr: async (file) => {
        if (previewState) {
          return inAppRequest((context) => context!.load(buildKey(file)))
        }
        return host.importServer(url(file), 'ssr')
      },
      rsc: async (file) => {
        devOnly('rsc()')
        if (!options.rsc) {
          throw new Error('rsc() needs a host created with `rsc: true`')
        }
        return host.importServer(url(file), 'rsc')
      },
      inRequest: (run) => inAppRequest(() => run()),
      client: (script, clientOptions = {}) =>
        runInHostPage(
          `(async () => {
${pagePrelude}
const load = ${
            previewState
              ? `(file) => window.__harnessCases[${JSON.stringify(`../cases/${dir.slice(casesDir.length + 1)}/`)} + file]()`
              : `(file) => import(${JSON.stringify(`/${dir}/`)} + file)`
          }
const module = await load(${JSON.stringify(clientOptions.file ?? 'module.tsx')})
${script}
})()`,
          { fresh: clientOptions.fresh },
        ),
      loads: async (file = 'module.tsx') => {
        devOnly('loads()')
        const run = await runInHostPage<{ error?: string; fatal?: boolean }>(
          `(async () => {
try {
  await import(${JSON.stringify(url(file))})
  return {}
} catch (error) {
  // a throw of the module's own code still counts as loaded
  const fatal = error instanceof SyntaxError || /Failed to fetch dynamically imported module|error loading dynamically imported module/.test(String(error && error.message))
  return { error: String(error && (error.stack || error.message)), fatal }
}
})()`,
        )
        if (run.result.fatal) {
          throw new Error(
            `${url(file)} did not load in the page: ${run.result.error}\n${run.errors.join('\n')}`,
          )
        }
        return startCase.loadsOf(run, file)
      },
      loadsOf: (run, file = 'module.tsx') => {
        devOnly('loadsOf()')
        const names = new Set<string>()
        for (const request of run.requests) {
          for (const name of caseNames(request)) {
            names.add(name)
          }
        }
        for (const name of graphLoads('client', file)) {
          names.add(name)
        }
        names.delete(`./${file.replace(/\.[cm]?[jt]sx?$/, '')}`)
        names.delete(`./${file}`)
        return [...names]
      },
      diagnostics: () =>
        previewState ? previewState.build.diagnostics : host.diagnostics,
      serverLoads: async (file = 'module.tsx') => {
        devOnly('serverLoads()')
        // a module that does not compile fails; a throw of its code counts
        await host.transform(url(file), 'ssr')
        await host.importServer(url(file), 'ssr').catch(() => {})
        const names = graphLoads('ssr', file)
        names.delete(`./${file.replace(/\.[cm]?[jt]sx?$/, '')}`)
        names.delete(`./${file}`)
        return [...names]
      },
    }
    return startCase
  }

  return {
    root,
    framework,
    host,
    get diagnostics() {
      return host.diagnostics
    },
    case: createCase,
    run: (source, runOptions) => runInHostPage(source, runOptions),
    edit: async (files) => {
      if (cases > 0) {
        // the settle waits for watcher events it never gets for case directories
        throw new Error(
          'edit() on a host that has cases: use a host of its own for dev edits (files on disk before it starts, edits outside src/cases)',
        )
      }
      await host.edit(files)
    },
    build: (buildOptions) => host.build(buildOptions),
    preview: async (previewOptions = {}) => {
      if (serve) {
        throw new Error('preview() needs a host created with `serve: false`')
      }
      if (previewState && previewOptions.rebuild) {
        const previous = previewState
        previewState = undefined
        await closePage()
        await previous.server.close()
        outDirName = `dist-${++builds}`
      }
      if (previewState) {
        return { build: previewState.build, url: previewState.url }
      }
      const build = await host.build()
      const server = await vitePreview(
        mergeConfig(
          {
            root,
            configFile: false,
            envDir: false,
            publicDir: false,
            logLevel: 'silent',
            plugins: [absoluteOutDir(root, () => outDirName), ...appPlugins()],
            preview: { port: 0, host: '127.0.0.1' },
          } satisfies InlineConfig,
          options.config ?? {},
        ),
      )
      const url = server.resolvedUrls?.local[0]
      if (!url) {
        await server.close()
        throw new Error('the preview server has no local URL')
      }
      previewState = { server, url, build }
      return { build, url }
    },
    page: async () => (await page()).opened,
    devSupportTouches: async () => {
      if (!previewState) {
        throw new Error(
          'devSupportTouches() reads the production page: call preview() first',
        )
      }
      const { opened } = await page()
      return opened.page.evaluate(
        () =>
          (window as unknown as { __harnessDevSupportTouches: Array<string> })
            .__harnessDevSupportTouches,
      )
    },
    close: async () => {
      try {
        await closePage()
      } finally {
        try {
          await previewState?.server.close()
        } finally {
          await host.close()
        }
      }
    },
  }
}
