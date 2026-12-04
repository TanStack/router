/**
 * A route file loaded as an app loads it: the public `tanstackRouter` plugin
 * and the framework's Vite plugin on a real Vite dev server, checks run as
 * scripts in a real browser page. What the compilers emitted is told by
 * provenance (`observeEmitted`), never by id or path (SPEC §5.3, J2.6). Hosts
 * are shared per configuration within a file (`closeRouteHosts`).
 */
import path from 'node:path'
import react from '@vitejs/plugin-react'
import vueJsx from '@vitejs/plugin-vue-jsx'
import solid from 'vite-plugin-solid'
import { parseSync, transformWithOxc } from 'vite'
import { expect } from 'vitest'
import { openPage, runOnPage } from '@tanstack/compiler-test-utils/browser'
import { createPluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import { DanglingNameError } from '@tanstack/compiler-test-utils/build-harness'
import { readNames } from '@tanstack/compiler-test-utils/free-names'
import { clientGlobals } from '@tanstack/compiler-test-utils/known-globals'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { tanstackRouter } from '../src/vite'
import { rootRouteOf } from './build-harness'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type {
  BrowserPage,
  PageRun,
} from '@tanstack/compiler-test-utils/browser'
import type { BuildResult } from '@tanstack/compiler-test-utils/build-harness'
import type { PluginHost } from '@tanstack/compiler-test-utils/plugin-host'
import type { Page } from '@playwright/test'
import type { ESTree, Plugin, PluginOption, ViteDevServer } from 'vite'
import type { Config, DeletableNodes } from '../src'

/** A framework the router plugin targets. */
export type TargetFramework = 'react' | 'solid' | 'vue'

export interface RouteAppOptions {
  /** Default `react`. */
  targetFramework?: TargetFramework
  /** Route file path in the app (default `route.tsx`). */
  filename?: string
  /** Route id (default `/`); a file creating a root route is the root. */
  routeId?: string
  /** Whether the file is the root route (default: whether it creates one). */
  root?: boolean
  /** `codeSplittingOptions.addHmr` (default `false` here). */
  hmr?: boolean
  /** `codeSplittingOptions.deleteNodes`. */
  deleteNodes?: Array<DeletableNodes>
  /** Router plugin options over the harness's. */
  pluginOptions?: Partial<Config>
  /** Other Vite plugins (a host of its own). */
  plugins?: {
    before?: Array<PluginOption>
    after?: Array<PluginOption>
  }
  /** Other app files, by path relative to the app root. */
  files?: Record<string, string>
  /** `compilerOptions` over `verbatimModuleSyntax: true`. */
  tsconfig?: Record<string, unknown>
  /** A host of its own (a fresh dev server), not shared with other tests. */
  fresh?: boolean
  /** Directory the app is created in (inside this package). */
  dir?: string
  /** Other dependencies to pre-bundle. */
  prebundle?: Array<string>
  /** Options of the framework's Vite plugin. */
  frameworkPluginOptions?: Record<string, unknown>
  /** A script every page run runs before the route module loads. */
  pageScript?: string
}

/** Route options the code splitter may split. */
export const splittableOptions = [
  'component',
  'errorComponent',
  'pendingComponent',
  'notFoundComponent',
  'loader',
]

const prebundled: Record<TargetFramework, Array<string>> = {
  react: [
    'react',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    'react-dom',
    'react-dom/client',
    '@tanstack/react-router',
  ],
  solid: [
    'solid-js',
    'solid-js/web',
    'solid-js/store',
    '@tanstack/solid-router',
  ],
  vue: ['vue', '@tanstack/vue-router'],
}

const frameworkPlugins: Record<
  TargetFramework,
  (options?: Record<string, unknown>) => PluginOption
> = {
  react: (options) => react(options),
  solid: (options) => solid(options),
  vue: (options) => vueJsx(options),
}

export const probeFile = 'route-app-probe.ts'

/**
 * The page imports the route module through an app module, as the route tree
 * does: after an edit, chunks import `/route.tsx?t=…`, so a direct import
 * would be a second instance.
 */
export const entryFile = 'route-app-entry.ts'

const entrySource = (filename: string) =>
  `export * as route from ${JSON.stringify(`./${filename.replace(/^\.\//, '')}`)}\n`

const emittedEndpoint = '/__route-app__/emitted'

const stampedEndpoint = '/__route-app__/stamped'

/** By environment and module id: the hooks that gave the module its code. */
export type EmittedModules = Map<string, Set<string>>

export const emittedKey = (environment: string, id: string) =>
  `${environment}\0${id}`

/**
 * Observes the `load` and `transform` hooks of every plugin of `option`
 * (nested, Promise or `applyToEnvironment` plugins included): a module one
 * loaded or changed is emitted. Results pass through unchanged.
 */
export function observeEmitted(
  option: PluginOption,
  emitted: EmittedModules,
): PluginOption {
  const record = (
    environment: string,
    id: string,
    hook: string,
    gave: boolean,
  ) => {
    const key = emittedKey(environment, id)
    const hooks = emitted.get(key) ?? new Set<string>()
    if (gave) {
      hooks.add(hook)
    } else {
      hooks.delete(hook)
    }
    emitted.set(key, hooks)
  }
  const environmentOf = (context: unknown, options: unknown) =>
    (context as { environment?: { name?: string } } | undefined)?.environment
      ?.name ??
    ((options as { ssr?: boolean } | undefined)?.ssr ? 'ssr' : 'client')
  const codeOf = (result: unknown) =>
    typeof result === 'string'
      ? result
      : (result as { code?: unknown } | null | undefined)?.code
  const wrap = (
    hook: unknown,
    after: (context: unknown, args: Array<unknown>, result: unknown) => void,
  ) => {
    if (!hook) {
      return hook
    }
    const handler = (
      typeof hook === 'function' ? hook : (hook as { handler: unknown }).handler
    ) as (...args: Array<unknown>) => unknown
    async function observed(this: unknown, ...args: Array<unknown>) {
      const result = await handler.apply(this, args)
      after(this, args, result)
      return result
    }
    return typeof hook === 'function'
      ? observed
      : { ...(hook as object), handler: observed }
  }
  const observed = new WeakSet<object>()
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        value[index] = visit(item)
      })
      return value
    }
    if (value && typeof (value as { then?: unknown }).then === 'function') {
      return Promise.resolve(value).then(visit)
    }
    if (!value || typeof value !== 'object' || observed.has(value)) {
      return value
    }
    observed.add(value)
    const plugin = value as Plugin
    const name = plugin.name
    const applyToEnvironment = plugin.applyToEnvironment
    if (typeof applyToEnvironment === 'function') {
      plugin.applyToEnvironment = function (this: unknown, ...args) {
        return visit(applyToEnvironment.apply(this, args)) as ReturnType<
          NonNullable<Plugin['applyToEnvironment']>
        >
      }
    }
    plugin.load = wrap(plugin.load, (context, [id, options], result) => {
      record(
        environmentOf(context, options),
        id as string,
        `${name} load`,
        typeof codeOf(result) === 'string',
      )
    }) as Plugin['load']
    plugin.transform = wrap(
      plugin.transform,
      (context, [code, id, options], result) => {
        const output = codeOf(result)
        record(
          environmentOf(context, options),
          id as string,
          `${name} transform`,
          typeof output === 'string' && output !== code,
        )
      },
    ) as Plugin['transform']
    return plugin
  }
  return visit(option) as PluginOption
}

/** The module graph URL of a served URL (`/@id/`, `__x00__` undone). */
function servedId(url: string) {
  const decoded = decodeURI(url).replaceAll('__x00__', '\0')
  return decoded.startsWith('/@id/') ? decoded.slice('/@id/'.length) : decoded
}

/**
 * `emittedEndpoint`: whether each request's client module got its code from
 * the compilers. `stampedEndpoint`: the URL the app's modules import each
 * request by now (with Vite's `t=`), asked at import time since a module
 * pruned during the run gets a new time.
 */
function emittedEndpointPlugin(emitted: EmittedModules): Plugin {
  return {
    name: 'route-app:emitted-modules',
    configureServer(server) {
      const moduleOf = (url: string) =>
        server.environments.client.moduleGraph.getModuleByUrl(servedId(url))
      answerPosts(server, emittedEndpoint, async (url) => {
        const module = await moduleOf(url)
        return (
          module?.id != null &&
          (emitted.get(emittedKey('client', module.id))?.size ?? 0) > 0
        )
      })
      answerPosts(server, stampedEndpoint, async (url) => {
        const module = await moduleOf(url)
        return module && module.lastHMRTimestamp > 0
          ? `${url}${url.includes('?') ? '&' : '?'}t=${module.lastHMRTimestamp}`
          : url
      })
    },
  }
}

/** Answers a posted JSON list item by item (always: an open request holds a connection). */
function answerPosts(
  server: ViteDevServer,
  endpoint: string,
  answer: (item: string) => Promise<unknown>,
) {
  server.middlewares.use(endpoint, (request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      Promise.resolve()
        .then(() =>
          Promise.all((JSON.parse(body) as Array<string>).map(answer)),
        )
        .then(
          (answers) => {
            response.setHeader('content-type', 'application/json')
            response.end(JSON.stringify(answers))
          },
          (error: unknown) => {
            response.statusCode = 500
            response.end(String(error))
          },
        )
    })
  })
}

/**
 * `mount` renders into `el` and resolves once the framework flushed what
 * rendering queued (React's `act`, Vue's `nextTick`), with its errors.
 */
const frameworkProbe: Record<TargetFramework, string> = {
  react: `import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
export { RouterProvider, createMemoryHistory, createRouter }
export async function mount(component: any, props: Record<string, unknown>, el: HTMLElement, caught: boolean) {
  const errors: Array<unknown> = []
  const root = createRoot(el, {
    onUncaughtError: (error) => errors.push(error),
    onRecoverableError: (error) => errors.push(error),
    ...(caught ? {} : { onCaughtError: (error: unknown) => errors.push(error) }),
  })
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  try {
    await act(() => root.render(createElement(component, props)))
  } finally {
    ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false
  }
  return { errors, unmount: () => root.unmount() }
}
`,
  solid: `import { createComponent } from 'solid-js'
import { render } from 'solid-js/web'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/solid-router'
export { RouterProvider, createMemoryHistory, createRouter }
export async function mount(component: any, props: Record<string, unknown>, el: HTMLElement) {
  const errors: Array<unknown> = []
  let unmount = () => {}
  try {
    unmount = render(() => createComponent(component, props), el)
  } catch (error) {
    errors.push(error)
  }
  return { errors, unmount }
}
`,
  vue: `import { createApp, h, nextTick } from 'vue'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/vue-router'
export { RouterProvider, createMemoryHistory, createRouter }
export async function mount(component: any, props: Record<string, unknown>, el: HTMLElement) {
  const errors: Array<unknown> = []
  const app = createApp({ render: () => h(component, props) })
  app.config.errorHandler = (error) => {
    errors.push(error)
  }
  app.config.warnHandler = () => {}
  try {
    app.mount(el)
  } catch (error) {
    errors.push(error)
  }
  await nextTick()
  return { errors, unmount: () => app.unmount() }
}
`,
}

/** The page-side helper module. */
function probeSource(framework: TargetFramework) {
  return `${frameworkProbe[framework]}
performance.setResourceTimingBufferSize(1_000_000)

const emittedAnswers = new Map<string, boolean>()

/** The requests whose modules the compilers emitted (asked once per request). */
async function emitted(requests: Array<string>) {
  const unknown = requests.filter((request) => !emittedAnswers.has(request))
  if (unknown.length > 0) {
    const response = await fetch('${emittedEndpoint}', { method: 'POST', body: JSON.stringify(unknown) })
    if (!response.ok) throw new Error('the dev server could not tell the emitted modules: ' + (await response.text()))
    const answers: Array<boolean> = await response.json()
    unknown.forEach((request, index) => emittedAnswers.set(request, answers[index]!))
  }
  return requests.filter((request) => emittedAnswers.get(request))
}

/** Compiled modules requested so far, in order: the route module and emitted ones not in \`own\`. */
export async function compiledRequests(routeUrl: string, own: Array<string>): Promise<Array<string>> {
  const owned = new Set(own)
  const requests = [...requestUrls().keys()]
  const emittedRequests = new Set(await emitted(requests))
  return requests.filter((request) => request === routeUrl || (!owned.has(request) && emittedRequests.has(request)))
}

/** App-local requests so far: compiled ones and the test's files (\`own\`), whatever their query. */
export async function appRequests(routeUrl: string, own: Array<string>): Promise<Array<string>> {
  const owned = new Set(own)
  const compiled = new Set(await compiledRequests(routeUrl, own))
  return [...requestUrls().keys()].filter((request) => compiled.has(request) || owned.has(request.split('?')[0]!))
}

/** App-local requests so far without Vite's \`t=\`, each with the URL actually requested. */
function requestUrls(): Map<string, string> {
  const seen = new Map<string, string>()
  for (const entry of performance.getEntriesByType('resource')) {
    const url = new URL(entry.name)
    if (url.origin !== location.origin) continue
    const actual = url.pathname + url.search
    url.searchParams.delete('t')
    const request = url.pathname + url.search
    if (url.pathname === '/${probeFile}' || url.pathname === '/${entryFile}' || url.pathname === '${emittedEndpoint}' || url.pathname === '${stampedEndpoint}') continue
    if (!seen.has(request)) seen.set(request, actual)
  }
  return seen
}

/** The URL that imports the instance the page's modules share. */
export async function importUrl(request: string): Promise<string> {
  const requested = requestUrls().get(request)
  if (requested !== undefined) {
    return requested
  }
  const response = await fetch('${stampedEndpoint}', { method: 'POST', body: JSON.stringify([request]) })
  if (!response.ok) {
    throw new Error('the dev server could not tell the URL to import ' + request + ' by: ' + (await response.text()))
  }
  const [url]: Array<string> = await response.json()
  return url
}

/** Starts loading a route option as the router does (errors ignored). */
export async function trigger(route: any, option: string) {
  const value = route?.options?.[option]
  try {
    if (option === 'loader') {
      const loader = typeof value === 'function' ? value : value?.handler
      if (typeof loader === 'function') await loader()
      return
    }
    await value?.preload?.()
  } catch {}
}

/**
 * Throws when a requested app module failed (HTTP error): the router would
 * otherwise reload the page on the failed chunk instead of failing the run.
 */
export function assertNoFailedRequests() {
  const failed = performance
    .getEntriesByType('resource')
    .filter((entry: any) => entry.responseStatus >= 400 && new URL(entry.name).pathname !== '/favicon.ico')
    .map((entry: any) => \`\${new URL(entry.name).pathname}\${new URL(entry.name).search} (HTTP \${entry.responseStatus})\`)
  if (failed.length > 0) throw new Error(\`a module of the app failed to load: \${failed.join(', ')}\`)
}

/** The option as the router uses it, once its module loaded. */
export async function load(route: any, option: string) {
  const value = route.options[option]
  if (option !== 'loader') await value?.preload?.()
  assertNoFailedRequests()
  return value
}

/** Renders a component: its HTML. */
export async function renderComponent(component: any, props: Record<string, unknown> = {}) {
  assertNoFailedRequests()
  const el = document.createElement('div')
  document.body.append(el)
  const { errors, unmount } = await mount(component, props, el, false)
  if (errors.length > 0) throw errors[0]
  const html = el.innerHTML
  unmount()
  el.remove()
  return html
}

/** Renders the app at \`at\` through the route tree and the real router. */
export async function renderRoute(at: string, routerOptions: Record<string, unknown> = {}) {
  // (imported on demand: a rejected route file gets no route tree)
  const routeTreeUrl = '/routeTree.gen.ts'
  const { routeTree } = await import(/* @vite-ignore */ routeTreeUrl)
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [at] }),
    ...routerOptions,
  })
  await router.load()
  assertNoFailedRequests()
  const el = document.createElement('div')
  document.body.append(el)
  const rendered = new Promise((resolve) => router.subscribe('onRendered', resolve))
  const { errors } = await mount(RouterProvider, { router }, el, true)
  if (errors.length > 0) throw errors[0]
  await rendered
  return { html: el.innerHTML, router }
}
`
}

const createsRootRoute = (code: string) =>
  /\bcreateRootRoute(?:WithContext)?\s*[(<]/.test(code)

export const appUrl = (file: string) =>
  `/${file.replace(/^\.\//, '').replaceAll('\\', '/')}`

interface HostState {
  host: PluginHost
  current: Record<string, string>
  owner: object
}

const hosts = new Map<string, Promise<HostState>>()

let filePage: Promise<BrowserPage> | undefined
let pageHeld = false

/** Closes the file's page, then its hosts, newest first (`route-hosts-setup.ts`). */
export async function closeRouteHosts() {
  const page = filePage
  filePage = undefined
  await page?.then(
    (opened) => opened.close(),
    () => {},
  )
  const starting = [...hosts.values()].reverse()
  hosts.clear()
  for (const state of starting) {
    await state.then(
      ({ host }) => host.close(),
      () => {},
    )
  }
}

/** Bound of a page run's script (a run that never settles). */
const pageRunBound = 10_000

export const pageHtml = `<!doctype html>
<html>
  <head><meta charset="utf-8" /></head>
  <body></body>
</html>
`

/** Imports `url` of `host` in a fresh document of `page` and runs `script`. */
export async function runInPage<T = unknown>(
  page: Page,
  host: PluginHost,
  url: string,
  script = '',
): Promise<PageRun<T>> {
  const run = await runOnPage<T>(page, {
    pageUrl: host.dev.url!,
    moduleUrl: new URL(url, host.dev.url).href,
    script,
    timeout: pageRunLimit,
  })
  // (leaves the document: the next route's edit must not reach it)
  await page.goto('about:blank')
  return run
}

const pageRunLimit = 15_000

function hostKey(options: RouteAppOptions, root: boolean) {
  return JSON.stringify(
    {
      target: options.targetFramework ?? 'react',
      filename: options.filename ?? 'route.tsx',
      routeId: options.routeId ?? '/',
      root,
      hmr: options.hmr ?? false,
      deleteNodes: options.deleteNodes,
      pluginOptions: options.pluginOptions,
      tsconfig: options.tsconfig,
      prebundle: options.prebundle,
      dir: options.dir,
      // (Vite does not watch `node_modules`: a host per set of stubs)
      packages: packageFiles(options.files ?? {}),
      frameworkPluginOptions: options.frameworkPluginOptions,
    },
    (_, value: unknown) =>
      typeof value === 'function' ? `function ${String(value)}` : value,
  )
}

function packageFiles(files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).filter(([file]) => isPackageFile(file)),
  )
}

const isPackageFile = (file: string) => /^(?:\.\/)?node_modules\//.test(file)

function routerOptions(
  options: RouteAppOptions,
  root: boolean,
  appRoot: string,
): Partial<Config> {
  const target = options.targetFramework ?? 'react'
  const filename = options.filename ?? 'route.tsx'
  const routeId = options.routeId ?? '/'
  const pluginOptions = options.pluginOptions ?? {}
  return {
    target,
    routesDirectory: '.',
    generatedRouteTree: './routeTree.gen.ts',
    tmpDir: path.join(appRoot, '.tanstack/tmp'),
    disableLogging: true,
    virtualRouteConfig: root
      ? { type: 'root', file: filename, children: [] }
      : {
          type: 'root',
          file: '__root.tsx',
          children: [
            routeId === '/'
              ? { type: 'index', file: filename }
              : { type: 'route', path: routeId, file: filename },
          ],
        },
    autoCodeSplitting: true,
    ...pluginOptions,
    codeSplittingOptions: {
      addHmr: options.hmr ?? false,
      ...(options.deleteNodes && { deleteNodes: options.deleteNodes }),
      ...pluginOptions.codeSplittingOptions,
    },
  } as Partial<Config>
}

async function startHost(
  options: RouteAppOptions,
  root: boolean,
  files: Record<string, string>,
  owner: object,
): Promise<HostState> {
  const target = options.targetFramework ?? 'react'
  const emitted: EmittedModules = new Map()
  const host = await createPluginHost({
    dir: options.dir ?? import.meta.dirname,
    prefix: '.route-app-',
    files: {
      'index.html': pageHtml,
      'tsconfig.json': JSON.stringify({
        compilerOptions: {
          verbatimModuleSyntax: true,
          // (`.js` routes too: Vite watches a tsconfig it reads outside the root)
          allowJs: true,
          ...options.tsconfig,
        },
      }),
      ...(root ? {} : { '__root.tsx': rootRouteOf(target) }),
      [probeFile]: probeSource(target),
      [entryFile]: entrySource(options.filename ?? 'route.tsx'),
      ...files,
    },
    client: true,
    config: {
      optimizeDeps: {
        noDiscovery: true,
        include: [...prebundled[target], ...(options.prebundle ?? [])],
      },
    },
    plugins: ({ root: appRoot }) => [
      emittedEndpointPlugin(emitted),
      ...(options.plugins?.before ?? []),
      observeEmitted(
        tanstackRouter(routerOptions(options, root, appRoot)),
        emitted,
      ),
      frameworkPlugins[target](options.frameworkPluginOptions),
      ...(options.plugins?.after ?? []),
    ],
  })
  return {
    host,
    current: files,
    owner,
  }
}

/** Writes a route's files as an edit, removing the previous route's. */
async function writeRoute(
  state: HostState,
  owner: object,
  files: Record<string, string>,
) {
  if (state.owner === owner) {
    return
  }
  const edit: Record<string, string | null> = {}
  for (const file of Object.keys(state.current)) {
    if (!(file in files) && !isPackageFile(file)) {
      edit[file] = null
    }
  }
  for (const [file, code] of Object.entries(files)) {
    if (state.current[file] !== code && !isPackageFile(file)) {
      edit[file] = code
    }
  }
  if (Object.keys(edit).length > 0) {
    await state.host.edit(edit)
  }
  state.current = files
  state.owner = owner
}

function prelude(
  routeUrl: string,
  own: Array<string>,
  at: string,
  before: string,
) {
  return `const probe = module
const own = new Set(${JSON.stringify(own)})
const routeUrl = ${JSON.stringify(routeUrl)}
const compiled = () => probe.compiledRequests(routeUrl, [...own])
const requested = async () => [...new Set((await probe.appRequests(routeUrl, [...own])).map((request) => request.split('?')[0]))]
const app = async (file) => import(await probe.importUrl('/' + file.replace(/^\\.?\\//, '')))
${before}
const exports = (await import(${JSON.stringify(`/${entryFile}`)})).route
const Route = exports.Route
const options = Route?.options
const trigger = (option) => probe.trigger(Route, option)
const load = (option) => probe.load(Route, option)
const renderComponent = (component, props) => probe.renderComponent(component, props)
const render = async (option, props) => probe.renderComponent(await probe.load(Route, option), props)
const renderRoute = async (input = {}) => (await probe.renderRoute(input.at ?? ${JSON.stringify(at)}, input.router)).html
const served = async (request) => (await fetch(request)).text()
`
}

export interface RouteModules {
  /**
   * Served code by label: `reference` (route module), `shared`, `lazy
   * <option>` (first option, in `splittableOptions` order, loading it);
   * duplicates as `<label> (<request>)`.
   */
  modules: Record<string, string>
  /** The request (path and query) of each label. */
  ids: Record<string, string>
}

export interface RouteApp {
  host: PluginHost
  url: string
  code: string
  /**
   * Runs an async function body in a fresh document and returns its JSON
   * value. In scope: `exports`, `Route`, `options`, `trigger`, `load`,
   * `render`, `renderComponent`, `renderRoute({ at?, router? })`, `app(file)`,
   * `requested()`, `compiled()`, `served(request)`; `before` runs first.
   */
  run: <T = unknown>(body: string, options?: { before?: string }) => Promise<T>
  /** The production client build (the route tree as input). */
  production: () => Promise<BuildResult>
  /** `run`, with the page's errors and console. */
  runPage: <T = unknown>(
    body: string,
    options?: { before?: string },
  ) => Promise<PageRun<T>>
  /** Whether loading the option requests an emitted module the route module did not. */
  isLazy: (option: string) => Promise<boolean>
  /** `isLazy` and `render` of the option in one document. */
  renderLazy: (option: string) => Promise<{ lazy: boolean; html: string }>
  /** Code of the emitted modules loading the option requests (fails if none). */
  loadedBy: (option: string) => Promise<Array<string>>
  /**
   * Lazy options grouped by what loads together: after one loads, the others
   * request no module with user code (forwarding modules allowed, SPEC J2.2).
   */
  groups: () => Promise<Array<Array<string>>>
  /** App-local modules the route module requests, by path. */
  requested: () => Promise<Array<string>>
  eagerModules: () => Promise<Array<string>>
  modules: () => Promise<RouteModules>
  /** A request as served to the client, without a page. */
  transform: (request?: string) => Promise<string>
  /** What the dev server reported since the route's files were written. */
  diagnostics: () => Promise<Array<ChannelDiagnostic>>
}

/** Writes a route file (and `options.files`) into a route app. */
export async function loadRoute(
  code: string,
  options: RouteAppOptions = {},
): Promise<RouteApp> {
  const filename = options.filename ?? 'route.tsx'
  const root = options.root ?? createsRootRoute(code)
  const files = { ...options.files, [filename]: code }
  const own = new Set(Object.keys(options.files ?? {}).map(appUrl))
  own.add(appUrl(probeFile))
  own.add(appUrl(entryFile))
  if (!root) {
    own.add(appUrl('__root.tsx'))
  }
  const url = appUrl(filename)
  const at = root ? '/' : (options.routeId ?? '/')

  const owner = {}
  const custom = options.fresh || options.plugins !== undefined
  const key = hostKey(options, root)
  const shared = custom ? undefined : hosts.get(key)
  const created = shared === undefined
  const starting = custom
    ? closeAtEnd(
        () => startHost(options, root, files, owner),
        ({ host }) => host.close(),
      )
    : (shared ?? startHost(options, root, files, owner))
  if (!custom && created) {
    hosts.set(key, starting)
    starting.catch(() => hosts.delete(key))
  }
  const state = await starting
  const mark = created ? 0 : state.host.diagnostics.length
  await writeRoute(state, owner, files)

  const runPage = async <T>(
    body: string,
    runOptions: { before?: string } = {},
  ) => {
    if (pageHeld) {
      throw new Error(
        `"${expect.getState().currentTestName}" starts a page run while another one runs: await the first run`,
      )
    }
    pageHeld = true
    const hmr = state.host.dev.hmr.length
    const opened = (filePage ??= openPage('about:blank'))
    try {
      await writeRoute(state, owner, files)
      const { page } = await opened
      const run = await runInPage<T>(
        page,
        state.host,
        appUrl(probeFile),
        `${prelude(url, [...own], at, `${options.pageScript ?? ''}\n${runOptions.before ?? ''}`)}
return await Promise.race([
  (async () => {
${body}
  })(),
  new Promise((_, reject) => setTimeout(() => reject(new Error('the page run did not settle within ${pageRunBound} ms')), ${pageRunBound})),
])`,
      )
      return run
    } catch (error) {
      if (filePage === opened) {
        filePage = undefined
        await opened.then((page) => page.close()).catch(() => {})
      }
      const sent = state.host.dev.hmr
        .slice(hmr)
        .map((message) => `${message.type} ${message.paths.join(', ')}`)
      throw new Error(
        `${(error as Error).message}\nHMR messages the dev server sent meanwhile:\n${sent.join('\n') || '(none)'}`,
        { cause: error },
      )
    } finally {
      pageHeld = false
    }
  }
  const run = async <T>(body: string, runOptions?: { before?: string }) =>
    (await runPage<T>(body, runOptions)).result

  const loadOption = (
    option: string,
  ) => `const before = new Set(await compiled())
await trigger(${JSON.stringify(option)})
probe.assertNoFailedRequests()
const newly = (await compiled()).filter((request) => !before.has(request))`
  const newlyCompiled = (option: string) =>
    run<Array<string>>(`${loadOption(option)}
return newly`)

  /**
   * `vite build` of the host with the route tree as input (export kept, as a
   * router reads it), output under the unwatched `node_modules/`.
   */
  const production = async (): Promise<BuildResult> => {
    await writeRoute(state, owner, files)
    const outDir = path.join(state.host.root, 'node_modules/.route-app-build')
    const built = await state.host.build({
      config: {
        build: {
          outDir,
          emptyOutDir: true,
          rollupOptions: {
            input: path.join(state.host.root, 'routeTree.gen.ts'),
            preserveEntrySignatures: 'exports-only',
          },
        },
      },
    })
    return built.describe('client')
  }

  const shipped = async (): Promise<Array<string>> => {
    try {
      await production()
    } catch (error) {
      if (!(error instanceof DanglingNameError)) {
        throw error
      }
      return [...new Set(Object.values(error.names).flat())]
    }
    return []
  }

  const route: RouteApp = {
    host: state.host,
    url,
    code,
    run,
    runPage,
    production,
    isLazy: async (option) => (await newlyCompiled(option)).length > 0,
    renderLazy: (option) =>
      run<{ lazy: boolean; html: string }>(`${loadOption(option)}
return { lazy: newly.length > 0, html: await render(${JSON.stringify(option)}) }`),
    loadedBy: async (option) => {
      const loaded = await run<
        Array<string>
      >(`const before = new Set(await compiled())
await trigger(${JSON.stringify(option)})
probe.assertNoFailedRequests()
const loaded = (await compiled()).filter((request) => !before.has(request))
return Promise.all(loaded.map(served))`)
      if (loaded.length === 0) {
        throw new Error(`\`${option}\` loads no module of the route lazily`)
      }
      return loaded
    },
    groups: async () => {
      const present = await run<Array<string>>(
        `return ${JSON.stringify(splittableOptions)}.filter((option) => options && option in options)`,
      )
      const lazy: Array<string> = []
      for (const option of present) {
        if ((await newlyCompiled(option)).length > 0) {
          lazy.push(option)
        }
      }
      const groups = new Map<string, Array<string>>()
      for (const option of lazy) {
        const group = [option]
        for (const other of lazy) {
          if (other === option) {
            continue
          }
          const added = await run<
            Array<{ request: string; code: string | undefined }>
          >(`await trigger(${JSON.stringify(option)})
const requests = () => probe.appRequests(routeUrl, [...own])
const before = new Set(await requests())
await trigger(${JSON.stringify(other)})
const added = (await requests()).filter((request) => !before.has(request))
return Promise.all(added.map(async (request) => ({ request, code: own.has(request.split('?')[0]) ? undefined : await served(request) })))`)
          const userCode = added.filter(
            ({ code: served }) => served === undefined || !forwardsOnly(served),
          )
          if (userCode.length === 0) {
            group.push(other)
          }
        }
        group.sort()
        groups.set(group.join('\0'), group)
      }
      return [...groups.values()].sort((a, b) =>
        a.join(',').localeCompare(b.join(',')),
      )
    },
    requested: () => run<Array<string>>('return await requested()'),
    eagerModules: () =>
      run<Array<string>>('return Promise.all((await compiled()).map(served))'),
    modules: async () => {
      const found = await run<
        Array<{ request: string; label: string; code: string }>
      >(
        `const found = []
for (const request of await compiled()) {
  found.push({ request, label: request === routeUrl ? 'reference' : 'shared' })
}
for (const option of ${JSON.stringify(splittableOptions)}) {
  if (!options || !(option in options)) continue
  const before = new Set(await compiled())
  await trigger(option)
  for (const request of await compiled()) {
    if (!before.has(request)) found.push({ request, label: 'lazy ' + option })
  }
}
return Promise.all(found.map(async (module) => ({ ...module, code: await served(module.request) })))`,
      )
      const modules: Record<string, string> = {}
      const ids: Record<string, string> = {}
      const counts = new Map<string, number>()
      for (const module of found) {
        counts.set(module.label, (counts.get(module.label) ?? 0) + 1)
      }
      for (const module of found) {
        const label =
          counts.get(module.label)! > 1
            ? `${module.label} (${module.request})`
            : module.label
        modules[label] = module.code
        ids[label] = module.request
      }
      routeSources.set(modules, {
        code,
        filename,
        // (production drops HMR code: such modules are checked alone)
        shipped:
          options.hmr ||
          options.pluginOptions?.codeSplittingOptions?.addHmr === true
            ? undefined
            : shipped,
      })
      return { modules, ids }
    },
    transform: async (request = url) => {
      await writeRoute(state, owner, files)
      return state.host.transform(request, 'client')
    },
    diagnostics: async () => {
      await state.host.dev.idle()
      return state.host.diagnostics.slice(mark)
    },
  }
  return route
}

function isRouteApp(value: unknown): value is RouteApp {
  return typeof (value as RouteApp).run === 'function'
}

/** Route file and production build of each `modules()` result. */
const routeSources = new WeakMap<
  object,
  {
    code: string
    filename: string
    shipped: (() => Promise<Array<string>>) | undefined
  }
>()

/**
 * Every emitted module parses and reads no unbound name but a browser or
 * refresh global or one the route file reads free (SPEC G1, G8). A name the
 * production build may drop is decided by that build's dangling-name check.
 */
export async function expectValidModules(
  route: RouteApp | RouteModules['modules'],
) {
  const modules: Record<string, string> = isRouteApp(route)
    ? (await route.modules()).modules
    : route
  const source = routeSources.get(modules)
  const sourceLang = /\.[cm]?ts$/.test(source?.filename ?? '')
    ? 'ts'
    : /\.tsx$/.test(source?.filename ?? '')
      ? 'tsx'
      : 'jsx'
  const sourceReads = source
    ? readNames(
        (
          await transformWithOxc(source.code, `route.${sourceLang}`, {
            jsx: 'preserve',
            typescript: { onlyRemoveTypeImports: true },
          })
        ).code,
        'route.jsx',
      ).free
    : []
  const allowed = new Set([...clientGlobals, ...refreshGlobals, ...sourceReads])
  const errors: Record<string, Array<string>> = {}
  const free: Record<string, Array<string>> = {}
  for (const [name, code] of Object.entries(modules)) {
    const read = readNames(code)
    errors[name] = read.errors
    free[name] = [...read.free].filter((found) => !allowed.has(found))
  }
  if (source?.shipped && Object.values(free).some((names) => names.length)) {
    const dangling = (await source.shipped()).filter(
      (name) => !allowed.has(name),
    )
    if (dangling.length > 0) {
      errors['production build'] = dangling
    }
  } else {
    for (const name of Object.keys(modules)) {
      errors[name]!.push(...free[name]!)
    }
  }
  expect(errors).toEqual(
    Object.fromEntries(Object.keys(modules).map((name) => [name, []])),
  )
}

const refreshGlobals = ['$RefreshReg$', '$RefreshSig$']

/**
 * The decoded string literal, template and JSX text values of a module, not
 * import/export specifiers; throws on code that does not parse.
 */
function stringValues(code: string): Set<string> {
  const { program, errors } = parseSync('module.js', code, {
    sourceType: 'module',
  })
  if (errors.length > 0) {
    throw new Error(
      `cannot read the string values of a module that does not parse (${errors.map((error) => error.message).join('; ')}):\n${code}`,
    )
  }
  const values = new Set<string>()
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') {
      return
    }
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    const value = node as ESTree.Node & Record<string, unknown>
    if (value.type === 'Literal' && typeof value.value === 'string') {
      values.add(value.value)
    } else if (value.type === 'TemplateElement') {
      const cooked = (value.value as { cooked?: string | null }).cooked
      if (typeof cooked === 'string') {
        values.add(cooked)
      }
    } else if (value.type === 'JSXText') {
      values.add(String(value.value))
    }
    const specifier =
      value.type === 'ImportDeclaration' ||
      value.type === 'ImportExpression' ||
      value.type === 'ExportAllDeclaration' ||
      value.type === 'ExportNamedDeclaration'
    for (const key of Object.keys(value)) {
      if (
        key !== 'type' &&
        key !== 'start' &&
        key !== 'end' &&
        !(specifier && key === 'source')
      ) {
        visit(value[key])
      }
    }
  }
  visit(program)
  return values
}

/** Whether a module only imports and re-exports. */
function forwardsOnly(code: string) {
  const { program } = parseSync('module.js', code, { sourceType: 'module' })
  return (program.body as Array<Record<string, any>>).every(
    (statement) =>
      statement.type === 'ImportDeclaration' ||
      statement.type === 'ExportAllDeclaration' ||
      (statement.type === 'ExportNamedDeclaration' && !statement.declaration),
  )
}

/** A page run's uncaught errors, not what it logged with `console.error` (SPEC §5.11). */
export function uncaughtErrors(run: PageRun) {
  return run.errors.filter((error) => !run.console.includes(`error: ${error}`))
}

/** Whether a module holds the user marker `marker` (a decoded string value). */
export function holdsMarker(code: string, marker: string) {
  for (const value of stringValues(code)) {
    if (value.includes(marker)) {
      return true
    }
  }
  return false
}

export const head = `import { createFileRoute } from '@tanstack/react-router'\n`
