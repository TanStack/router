/**
 * Loads a generated route tree with the app's real router in a Vite SSR
 * runner; a transform hook observes requests for fixture-owned files only.
 */
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  createLogger,
  createServer,
  createServerModuleRunner,
  parseSync,
} from 'vite'
import { linkDirectory } from '@tanstack/compiler-test-utils/app-directory'
import { setNodeEnv } from '@tanstack/compiler-test-utils/build-harness'
import { forgetApp, inputsOf, recordInputs } from './consumer-inputs'
import type { PluginOption, ViteDevServer } from 'vite'
import type {
  ClientPages,
  createClientConsumer as CreateClientConsumer,
} from './consumer-client'

const nodeModules = path.resolve(import.meta.dirname, '../node_modules')

function frameworkOf(files: Record<string, string>) {
  const sources = Object.values(files).join('\n')
  if (sources.includes('@tanstack/solid-router')) {
    return 'solid'
  }
  if (
    sources.includes('@tanstack/vue-router') ||
    Object.keys(files).some((file) => file.endsWith('.vue'))
  ) {
    return 'vue'
  }
  return 'react'
}

function consumerSource(framework: string) {
  const render =
    framework === 'react'
      ? `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
export const render = (Component, props = {}) => renderToString(createElement(Component, props))`
      : framework === 'vue'
        ? `import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
export const render = (Component, props = {}) => renderToString(createSSRApp({ render: () => h(Component, props) }))`
        : `import { renderToStringAsync, createComponent } from 'solid-js/web'
export const render = (Component, props = {}) => renderToStringAsync(() => createComponent(Component, props))`
  return `export * as runtime from '@tanstack/${framework}-router'\n${render}`
}

interface Load {
  posixRoot: string
  inputOf: (id: string) => string | undefined
  requested: Set<string>
  printedRequests: Map<string, Set<string>>
  imports: Array<{ file: string; specifier: string; importer: string }>
}

/**
 * The Vite server of a framework shared by one test file's loads; each load
 * forgets its app's modules and evaluates them in a runner of its own.
 */
export interface Host {
  server: ViteDevServer
  loads: Set<Load>
}

export type RouteTreeHost = (framework: string) => Promise<Host>

function observerPlugin(loads: Set<Load>): PluginOption {
  const loadsOf = (file: string) =>
    [...loads].filter((load) => file.startsWith(load.posixRoot + '/'))
  return {
    name: 'generator-consumer:fixture-requests',
    enforce: 'pre',
    async resolveId(specifier, importer) {
      if (
        !importer ||
        (!specifier.startsWith('.') && !path.isAbsolute(specifier))
      ) {
        return
      }
      const resolved = await this.resolve(specifier, importer, {
        skipSelf: true,
      })
      if (resolved) {
        const from = importer.split('?')[0]!
        for (const load of loadsOf(from)) {
          const file = load.inputOf(resolved.id)
          if (file && load.printedRequests.get(from)?.has(specifier)) {
            load.imports.push({ file, specifier, importer: from })
          }
        }
      }
      return resolved
    },
    transform(code, id) {
      const file = id.split('?')[0]!
      for (const load of loadsOf(file)) {
        const input = load.inputOf(id)
        if (input) {
          load.requested.add(input)
        } else if (
          !file.includes('/node_modules/') &&
          /\.[cm]?[jt]sx?$/.test(file)
        ) {
          // (the specifiers the module prints, not Vite's canonical ids)
          const specifiers = new Set<string>()
          const visit = (node: any): void => {
            if (!node || typeof node !== 'object') {
              return
            }
            if (
              [
                'ImportDeclaration',
                'ExportNamedDeclaration',
                'ExportAllDeclaration',
                'ImportExpression',
              ].includes(node.type) &&
              typeof node.source?.value === 'string'
            ) {
              specifiers.add(node.source.value)
            }
            for (const child of Object.values(node)) {
              if (Array.isArray(child)) {
                child.forEach(visit)
              } else if (child && typeof child === 'object') {
                visit(child)
              }
            }
          }
          visit(parseSync(file, code).program)
          load.printedRequests.set(file, specifiers)
        }
      }
    },
  }
}

export async function createHost(
  dir: string,
  framework: string,
): Promise<Host> {
  const loads = new Set<Load>()
  const plugins: Array<PluginOption> = [observerPlugin(loads)]
  if (framework === 'vue') {
    const { default: vue } = await import('@vitejs/plugin-vue')
    plugins.push(vue())
  }
  if (framework === 'solid') {
    const { default: solid } = await import('vite-plugin-solid')
    plugins.push(solid({ ssr: true }))
  }
  const root = await mkdtemp(path.join(dir, 'tsr-consumer-'))
  await linkDirectory(nodeModules, path.join(root, 'node_modules'))
  setNodeEnv('development')
  const server = await createServer({
    root,
    configFile: false,
    cacheDir: path.join(root, '.vite'),
    envDir: false,
    appType: 'custom',
    customLogger: createLogger('silent'),
    clearScreen: false,
    plugins,
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    ssr: framework === 'solid' ? {} : { external: true },
  })
  return { server, loads }
}

async function withModule<T>(
  routeTreeHost: RouteTreeHost,
  file: string,
  use: (loaded: {
    exports: Record<string, any>
    runtime: Record<string, any>
    framework: string
    sources: Map<string, Record<string, any>>
    loadedFiles: () => Array<string>
    import: (file: string) => Promise<Record<string, any>>
    render: (Component: any, props?: object) => Promise<string>
    imports: Array<{ file: string; specifier: string; importer: string }>
  }) => Promise<T> | T,
): Promise<T> {
  const realFile = await realpath(file)
  const { root, files, target: framework } = inputsOf(realFile)
  const fromPackage = path.relative(path.dirname(nodeModules), root)
  if (fromPackage.startsWith('..') || path.isAbsolute(fromPackage)) {
    await linkDirectory(nodeModules, path.join(root, 'node_modules')).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') {
          throw error
        }
      },
    )
  }
  const posix = (file: string) => file.replaceAll(path.sep, '/')
  const inputByPosix = new Map(
    Object.keys(files).map((file) => [posix(file), file] as const),
  )
  const load: Load = {
    posixRoot: posix(root),
    inputOf: (id) => inputByPosix.get(id.split('?')[0]!),
    requested: new Set(),
    printedRequests: new Map(),
    imports: [],
  }
  const host = await routeTreeHost(framework)
  if ([...host.loads].some(({ posixRoot }) => posixRoot === load.posixRoot)) {
    throw new Error(`${root} is being loaded already`)
  }
  setNodeEnv('development')
  const environment = host.server.environments.ssr
  forgetApp(environment, root)
  const entry = path.join(path.dirname(file), `.consumer-${randomUUID()}.ts`)
  await writeFile(entry, consumerSource(framework))
  host.loads.add(load)
  const runner = createServerModuleRunner(environment, { hmr: false })
  try {
    const consumer = await runner.import(entry)
    const exports = await runner.import(realFile)
    const sources = new Map<string, Record<string, any>>()
    // (only files the app requested: no lazy source is pulled in)
    for (const source of [...load.requested]) {
      sources.set(source, await runner.import(source))
    }
    return await use({
      exports,
      runtime: consumer.runtime,
      framework,
      sources,
      imports: load.imports,
      loadedFiles: () => [...load.requested].sort(),
      import: (source) => runner.import(source),
      render: consumer.render,
    })
  } finally {
    host.loads.delete(load)
    await runner.close()
    await rm(entry, { force: true })
  }
}

export async function evaluateModule(
  routeTreeHost: RouteTreeHost,
  dir: string,
  code: string,
  fileName = 'route.tsx',
) {
  const root = await mkdtemp(path.join(dir, 'tsr-module-'))
  const file = path.join(root, fileName)
  await writeFile(file, code)
  recordInputs(root, { [fileName]: code }, frameworkOf({ [fileName]: code }))
  return withModule(routeTreeHost, file, ({ exports, runtime }) => ({
    exports,
    router: runtime,
  }))
}

export interface RouterRoute {
  id: string
  fullPath: string
  path?: string
  parentRoute?: RouterRoute
  options: Record<string, any>
}

export interface LoadedRouteTree {
  router: {
    routeTree: RouterRoute
    routesById: Record<string, RouterRoute>
    matchRoutes: (pathname: string) => Array<{ routeId: string }>
    [key: string]: any
  }
  routerPackage: Record<string, any>
  framework: string
  fileOf: (routeId: string) => string | null
  routeFiles: () => Record<string, string | null>
  loadedFiles: () => Array<string>
  import: (file: string) => Promise<Record<string, any>>
  render: (component: unknown) => Promise<string>
  renderClientAt: (
    url: string,
    expectedParagraphs: Array<string>,
  ) => Promise<string>
  renderAt: (url: string) => Promise<string>
  imports: Array<{ file: string; specifier: string; importer: string }>
}

export function withRouteTree<T>(
  routeTreeHost: RouteTreeHost,
  treeFile: string,
  use: (tree: LoadedRouteTree) => Promise<T> | T,
  client?: ClientPages,
): Promise<T> {
  return withModule(
    routeTreeHost,
    treeFile,
    async ({
      exports,
      runtime,
      framework,
      sources,
      loadedFiles,
      import: importFile,
      render,
      imports,
    }) => {
      const { routeTree } = exports
      const router: LoadedRouteTree['router'] = runtime.createRouter({
        routeTree,
        history: runtime.createMemoryHistory(),
      })
      const treeDir = path.dirname(await realpath(treeFile))
      const relative = (file: string) =>
        path.relative(treeDir, file).replaceAll(path.sep, '/')
      const fileOf = (id: string) => {
        const route = router.routesById[id]
        if (!route) {
          throw new Error(`The router has no route ${id}`)
        }
        const owners = [...sources].filter(
          ([, module]) => module.Route === route,
        )
        if (owners.length > 1) {
          throw new Error(
            `Ambiguous fixture Route identity: ${owners.map(([file]) => relative(file)).join(', ')}`,
          )
        }
        return owners.length ? relative(owners[0]![0]) : null
      }
      let consumer: Awaited<ReturnType<typeof CreateClientConsumer>> | undefined
      try {
        return await use({
          router,
          routerPackage: runtime,
          framework,
          fileOf,
          routeFiles: () =>
            Object.fromEntries(
              Object.keys(router.routesById).map((id) => [id, fileOf(id)]),
            ),
          imports,
          loadedFiles: () => loadedFiles().map(relative).sort(),
          import: importFile,
          render: async (component) => {
            for (const route of Object.values(router.routesById)) {
              for (const option of [
                'component',
                'errorComponent',
                'pendingComponent',
                'notFoundComponent',
              ]) {
                if (route.options[option] === component) {
                  await router.loadRouteChunk(
                    route,
                    option === 'errorComponent' ||
                      option === 'notFoundComponent'
                      ? option
                      : undefined,
                  )
                }
              }
            }
            return render(component)
          },
          renderClientAt: async (url, expectedParagraphs) => {
            if (!client) {
              throw new Error(
                'renderClientAt needs the browser page (`client`)',
              )
            }
            const { createClientConsumer } = await import('./consumer-client')
            consumer ??= await createClientConsumer(client, treeFile, framework)
            return consumer.renderAt(url, expectedParagraphs)
          },
          renderAt: async (url) => {
            const pageRouter = runtime.createRouter({
              routeTree,
              history: runtime.createMemoryHistory({ initialEntries: [url] }),
            })
            await pageRouter.load()
            return render(runtime.RouterProvider, { router: pageRouter })
          },
        })
      } finally {
        await consumer?.close()
      }
    },
  )
}

/** Route id to the file whose `Route` it is (null for a route the tree creates). */
export function routesOf(
  routeTreeHost: RouteTreeHost,
  treeFile: string,
): Promise<Record<string, string | null>> {
  return withRouteTree(routeTreeHost, treeFile, ({ routeFiles }) =>
    routeFiles(),
  )
}

export function urlsOf(
  routeTreeHost: RouteTreeHost,
  treeFile: string,
): Promise<Record<string, string>> {
  return withRouteTree(routeTreeHost, treeFile, ({ router }) =>
    Object.fromEntries(
      Object.values(router.routesById).map((route) => [
        route.id,
        route.fullPath,
      ]),
    ),
  )
}

export function matchesOf(
  routeTreeHost: RouteTreeHost,
  treeFile: string,
  pathname: string,
): Promise<Array<string>> {
  return withRouteTree(routeTreeHost, treeFile, ({ router }) =>
    router.matchRoutes(pathname).map((match) => match.routeId),
  )
}

export interface ObservedRoute {
  fullPath: string
  parent: string | null
  file: string | null
  /** The app files that load only once the router loads the route. */
  lazy: Array<string>
}

/** Each route by id; routes load in id order, so `lazy` holds what no earlier route loaded. */
export function observeRouteTree(
  routeTreeHost: RouteTreeHost,
  treeFile: string,
): Promise<Record<string, ObservedRoute>> {
  return withRouteTree(
    routeTreeHost,
    treeFile,
    async ({ router, fileOf, loadedFiles }) => {
      const observed: Record<string, ObservedRoute> = {}
      for (const id of Object.keys(router.routesById).sort()) {
        const route = router.routesById[id]!
        const before = new Set(loadedFiles())
        await router.loadRouteChunk(route)
        observed[id] = {
          fullPath: route.fullPath,
          parent: route.parentRoute?.id ?? null,
          file: fileOf(id),
          lazy: loadedFiles().filter((file) => !before.has(file)),
        }
      }
      return observed
    },
  )
}
