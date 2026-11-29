/**
 * The fast tier's public Start host: a real Vite dev server with `tanstackStart()`; tests read only what a user gets
 * (a Chromium page, the SSR runner inside a real request, served code, loads, diagnostics). A case is a new directory
 * `src/cases/c<n>` the watcher ignores, so module instances never carry over and writing one never reloads the page.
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
  framework?: StartFramework
  start?: StartPluginOptions
  plugins?: Array<PluginOption>
  config?: InlineConfig
  files?: Record<string, string>
  /** `false`: no dev server (a host for `build()` only). */
  serve?: boolean
  links?: Array<string>
  react?: Parameters<typeof react>[0]
  /** Lists Start's plugin after the framework's and the app's others (default: first). */
  startLast?: boolean
  /** Listed before every other plugin, the framework's and Start's included. */
  first?: Array<PluginOption>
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
 * `verbatimModuleSyntax` keeps an import the compiler leaves, so a leak loads. The host turns import protection off
 * unless the test configures it: its dev mock would hide a compiler leak (J4.12).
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

const pageRunTimeout = 10_000

export const casesDir = 'src/cases'

interface ProbeContext {
  load: (file: string) => Promise<Record<string, any>>
}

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

const devSupportTrap = `Object.defineProperty(window, '__harnessDevSupportTouches', {
  get: ${globalTrapSource({ names: JSON.stringify(devSupportGlobals), stacks: true })},
})`

const caseGlob = `../cases/*/*.{ts,tsx,js,jsx}`
const clientCaseGlob = `['${caseGlob}', '!../cases/*/*.server.*']`
const serverCaseGlob = `['${caseGlob}', '!../cases/*/*.client.*']`

/** Router, root and probe routes; a `serve: false` host also gets a document shell and a page route with every case. */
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

/** Pre-bundled up front with discovery off, so the optimizer never reloads the page mid-case; not Start's packages. */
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

export interface ClientRun<T = unknown> {
  result: T
  errors: Array<string>
  console: Array<string>
  requests: Array<string>
}

export interface StartCase {
  dir: string
  url: (file?: string) => string
  file: (file?: string) => string
  /** The code an environment (default `client`) serves for a case file; a failed transform rejects. */
  served: (
    file?: string,
    environment?: 'client' | 'ssr' | 'rsc',
  ) => Promise<string>
  ssr: (file?: string) => Promise<Record<string, any>>
  rsc: (file?: string) => Promise<Record<string, any>>
  inRequest: <T>(run: () => T | Promise<T>) => Promise<T>
  /** Imports the case file in the page and runs `script` (`module`, `load(file)` in scope); a failure rejects. */
  client: <T = unknown>(
    script: string,
    options?: {
      file?: string
      fresh?: boolean
    },
  ) => Promise<ClientRun<T>>
  /** What importing the case file loads: case files as `./name`, packages by name, other modules by URL. */
  loads: (file?: string) => Promise<Array<string>>
  loadsOf: (run: ClientRun, file?: string) => Array<string>
  serverLoads: (file?: string) => Promise<Array<string>>
  /** Everything the app's server (or production build) reported so far; mark a point with `.length`. */
  diagnostics: () => Array<ChannelDiagnostic>
}

export interface StartHost {
  root: string
  framework: StartFramework
  host: PluginHost
  diagnostics: Array<ChannelDiagnostic>
  case: (files: Record<string, string>) => Promise<StartCase>
  edit: (files: Record<string, string | null>) => Promise<void>
  run: <T = unknown>(
    source: string,
    options?: { fresh?: boolean },
  ) => Promise<ClientRun<T>>
  build: PluginHost['build']
  /** `serve: false` host: builds every case so far and serves it as `vite preview` does (`served`, `loads` throw). */
  preview: (options?: { rebuild?: boolean }) => Promise<StartPreview>
  page: () => Promise<BrowserPage>
  devSupportTouches: () => Promise<Array<string>>
  close: () => Promise<void>
}

export interface StartPreview {
  build: HostBuild
  url: string
}

function appPath(url: string, origin: string) {
  if (!url.startsWith(origin)) {
    return url
  }
  return decodeURIComponent(url.slice(origin.length).split('?')[0]!)
}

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

function bareSpecifierPackage(id: string): string | undefined {
  if (/^[@a-z0-9][\w.-]*(?:\/[\w.-]+)*$/i.test(id) && !id.startsWith('.')) {
    const parts = id.split('/')
    return id.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]
  }
  return undefined
}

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
    return [
      ...(options.first ?? []),
      ...(options.startLast ? [...others, ...start] : [...start, ...others]),
    ]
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

  let current: Promise<HostPage> | undefined
  const page = () =>
    (current ??= openHostPage().catch((error: unknown) => {
      current = undefined
      throw error
    }))
  const closePage = async () => {
    const closing = current
    current = undefined
    await (await closing?.catch(() => undefined))?.opened.close()
  }

  let running = false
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
    const caseNames = (appFile: string): Array<string> => {
      const prefix = `/${dir}/`
      if (!appFile.startsWith(prefix)) {
        return []
      }
      const relative = appFile.slice(prefix.length)
      const bare = relative.replace(/\.[cm]?[jt]sx?$/, '')
      return [...new Set([`./${bare}`, `./${relative}`])]
    }
    const graphLoads = (environment: 'client' | 'ssr', file: string) => {
      const devEnvironment = host.dev.vite.environments[environment]
      const graph = devEnvironment.moduleGraph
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
