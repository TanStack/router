/**
 * Real builds of apps with the router plugin, per bundler, through the shared
 * build harness. An app has its own package.json without `sideEffects` (its
 * modules count as side-effectful) unless the test sets one; each framework
 * builds with the JSX compiler its apps use (Vite plugins; on webpack and
 * Rspack the bundler's transform for React, `babel-loader` for Solid and Vue).
 */
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BuildError,
  bundleApp,
  chunksOfStats,
  createApp,
  describeBuild,
  parsedModules,
  pluginNames,
  recordParsedModules,
  statsDiagnostics,
  statsMessages,
  statsOptions,
  withBuildEnvironment,
} from '@tanstack/compiler-test-utils/build-harness'
import { mergeRsbuildConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import type {
  App,
  AppInfo,
  AppOptions,
  BuildEnv,
  BuildResult,
  BundleOptions,
  Bundler,
  EmittedChunk,
  StatsJson,
} from '@tanstack/compiler-test-utils/build-harness'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'
import type { CodeSplittingOptions, Config } from '../src/vite'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)

export type RouterPluginOptions = Partial<Config>

export type Framework = 'react' | 'solid' | 'vue'

export const frameworks: ReadonlyArray<Framework> = ['react', 'solid', 'vue']

export function routeHead(framework: Framework = 'react') {
  return `import { createFileRoute } from '@tanstack/${framework}-router'\n`
}

export function rootRouteOf(framework: Framework = 'react') {
  return `import { createRootRoute } from '@tanstack/${framework}-router'
export const Route = createRootRoute({})
`
}

export const rootRoute = rootRouteOf('react')

/**
 * SSR entry: the index route's `Route` (only it ships, as from a route tree)
 * and `render(component)`, preloading and rendering it to a string.
 */
export const ssrRenderEntry = `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
export { Route } from './routes/index'
export async function render(component: any) {
  await component.preload?.()
  return renderToString(createElement(component))
}
`

/** Client entry: `Route` and `mount(component)` into `#root`, synchronously. */
export const clientMountEntry = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
export { Route } from './routes/index'
export async function mount(component: any) {
  await component.preload?.()
  const root = createRoot(document.getElementById('root')!)
  flushSync(() => root.render(createElement(component)))
}
`

/** Client entry: `renderAt(path, text)` renders the route tree at `path`, waiting for `text`. */
export const renderAtEntry = `import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export async function renderAt(path: string, text: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  flushSync(() => root.render(createElement(RouterProvider, { router })))
  for (let tries = 0; tries < 200 && !container.innerHTML.includes(text); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const html = container.innerHTML
  root.unmount()
  container.remove()
  return html
}
`

const entries: Record<Framework, Record<BuildEnv, string>> = {
  react: { ssr: ssrRenderEntry, client: clientMountEntry },
  solid: {
    ssr: `import { createComponent } from 'solid-js'
import { renderToString } from 'solid-js/web'
export { Route } from './routes/index'
export async function render(component: any) {
  await component.preload?.()
  return renderToString(() => createComponent(component, {}))
}
`,
    client: `import { createComponent } from 'solid-js'
import { render } from 'solid-js/web'
export { Route } from './routes/index'
export async function mount(component: any) {
  await component.preload?.()
  render(() => createComponent(component, {}), document.getElementById('root')!)
}
`,
  },
  vue: {
    ssr: `import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
export { Route } from './routes/index'
export async function render(component: any) {
  await component.preload?.()
  return renderToString(createSSRApp({ render: () => h(component) }))
}
`,
    client: `import { createApp, h } from 'vue'
export { Route } from './routes/index'
export async function mount(component: any) {
  await component.preload?.()
  createApp({ render: () => h(component) }).mount('#root')
}
`,
  },
}

/**
 * A one-route app: root route, `route` as `routes/index.tsx` and the `ssr`
 * or `client` entry; `files` adds or replaces files.
 */
export function routeApp(
  route: string,
  options: {
    env?: BuildEnv
    files?: Record<string, string>
    framework?: Framework
  } = {},
): Record<string, string> {
  const framework = options.framework ?? 'react'
  return {
    'routes/__root.tsx': rootRouteOf(framework),
    'routes/index.tsx': route,
    'entry.ts': entries[framework][options.env ?? 'ssr'],
    ...options.files,
  }
}

/**
 * Builds `files` with the bundler's router plugin (code splitting on, HMR
 * off) and the framework's plugin, unless `routerPlugins` gives one of that
 * name. The app is removed when the test ends.
 */
export function build(options: BuildOptions): Promise<BuildResult> {
  return closeAtEnd(() => buildShared(options), disposeApp)
}

const disposeApp = (app: BuildResult) => app.dispose()

type BuildOptions = Omit<BundleOptions, 'dir'> & {
  pluginOptions?: RouterPluginOptions
  framework?: Framework
  routerPlugins?: (config: RouterPluginOptions) => Array<unknown>
}

/** `build` whose caller disposes of the app. */
export async function buildShared(options: BuildOptions): Promise<BuildResult> {
  const {
    pluginOptions = {},
    framework = 'react',
    routerPlugins: createRouterPlugins,
    ...bundleOptions
  } = options
  const tanstackRouter = (await routerPlugins[options.bundler]()) as (
    config: RouterPluginOptions,
  ) => unknown
  const frameworkBuild = await frameworkBuilds[framework](options)
  return bundleApp({
    dir: harnessDir,
    ...frameworkBuild.target,
    ...bundleOptions,
    plugins: {
      [options.bundler]: (app: AppInfo) => {
        const config: RouterPluginOptions = {
          target: framework,
          autoCodeSplitting: true,
          ...pluginOptions,
          // (resolved against the working directory by other adapters)
          routesDirectory: path.resolve(
            app.root,
            pluginOptions.routesDirectory ?? 'routes',
          ),
          generatedRouteTree: path.resolve(
            app.root,
            pluginOptions.generatedRouteTree ?? 'routeTree.gen.ts',
          ),
          codeSplittingOptions: {
            addHmr: false,
            ...pluginOptions.codeSplittingOptions,
          },
        }
        const router = createRouterPlugins?.(config) ?? [tanstackRouter(config)]
        const given = pluginNames(router)
        const all = [
          ...router,
          ...frameworkBuild
            .plugins(app)
            .filter(
              (plugin) =>
                !pluginNames([plugin]).some((name) => given.includes(name)),
            ),
        ]
        if (all.length === 1) {
          return all[0]
        }
        if (options.bundler === 'vite') {
          return all
        }
        if (options.bundler === 'esbuild') {
          throw new Error('esbuild: one plugin per build')
        }
        type WebpackPlugin = { apply: (compiler: unknown) => void }
        return {
          apply(compiler: unknown) {
            for (const plugin of all) {
              ;(plugin as WebpackPlugin).apply(compiler)
            }
          },
        }
      },
    },
  })
}

const routerPlugins: Record<Bundler, () => Promise<unknown>> = {
  vite: async () => (await import('../src/vite')).tanstackRouter,
  rspack: async () => (await import('../src/rspack')).tanstackRouter,
  webpack: async () => (await import('../src/webpack')).tanstackRouter,
  esbuild: async () => (await import('../src/esbuild')).tanstackRouter,
}

/** A `babel-loader` rule: the TypeScript preset, then the framework's JSX. */
function babelRule(babel: {
  presets?: Array<unknown>
  plugins?: Array<unknown>
}) {
  return {
    test: /\.(?:[cm]?tsx?|jsx)$/,
    exclude: /node_modules/,
    loader: require.resolve('babel-loader'),
    options: {
      babelrc: false,
      configFile: false,
      presets: [
        [
          require.resolve('@babel/preset-typescript'),
          { isTSX: true, allExtensions: true },
        ],
        ...(babel.presets ?? []),
      ],
      plugins: babel.plugins ?? [],
    },
  }
}

interface FrameworkBuild {
  target: Pick<BundleOptions, 'sourceRules' | 'conditions'>
  plugins: (app: AppInfo) => Array<unknown>
}

const frameworkBuilds: Record<
  Framework,
  (options: { bundler: Bundler; env?: BuildEnv }) => Promise<FrameworkBuild>
> = {
  react: async ({ bundler }) => {
    if (bundler === 'vite') {
      const { default: react } = await import('@vitejs/plugin-react')
      return { target: {}, plugins: () => [react()] }
    }
    return { target: {}, plugins: () => [] }
  },
  vue: async ({ bundler }) => {
    if (bundler === 'vite') {
      const { default: vueJsx } = await import('@vitejs/plugin-vue-jsx')
      return { target: {}, plugins: () => [vueJsx()] }
    }
    if (bundler === 'esbuild') {
      throw new Error('The build harness has no Vue JSX for esbuild')
    }
    // (the Babel JSX plugin `@vitejs/plugin-vue-jsx` runs)
    return {
      target: {
        sourceRules: [
          babelRule({
            plugins: [
              createRequire(require.resolve('@vitejs/plugin-vue-jsx')).resolve(
                '@vue/babel-plugin-jsx',
              ),
            ],
          }),
        ],
      },
      plugins: () => [],
    }
  },
  solid: async ({ bundler, env = 'ssr' }) => {
    if (bundler === 'vite') {
      const { default: solid } = await import('vite-plugin-solid')
      return { target: {}, plugins: () => [solid({ ssr: true })] }
    }
    if (bundler === 'esbuild') {
      throw new Error('The build harness has no Solid JSX for esbuild')
    }
    // (as `@rsbuild/plugin-solid`: Solid packages' JSX source)
    return {
      target: {
        conditions: ['solid'],
        sourceRules: [
          babelRule({
            presets: [
              [
                require.resolve('babel-preset-solid'),
                { generate: env === 'ssr' ? 'ssr' : 'dom', hydratable: true },
              ],
            ],
          }),
        ],
      },
      plugins: () => [],
    }
  },
}

const rsbuildEntryGlobal = '__routerBuildHarnessEntry'

/**
 * A production client build of a React app with Rsbuild's defaults, the
 * router plugin in `tools.rspack.plugins`; ES module output (`run()` loads it
 * in Node), no HTML. Removed when the test ends.
 */
export function buildWithRsbuild(
  options: RsbuildBuildOptions,
): Promise<BuildResult> {
  return closeAtEnd(() => buildSharedWithRsbuild(options), disposeApp)
}

type RsbuildBuildOptions = Pick<
  AppOptions,
  'files' | 'packageJson' | 'sideEffects'
> & {
  pluginOptions?: RouterPluginOptions
  /** Default `production`; `null` unsets it. */
  nodeEnv?: string | null
  /** An existing app to build as it is (`files` ignored; the caller owns it). */
  root?: string
  rsbuildConfig?: RsbuildConfig
}

export async function buildSharedWithRsbuild(
  options: RsbuildBuildOptions,
): Promise<BuildResult> {
  const { pluginOptions = {}, nodeEnv = 'production' } = options
  const harnessEntry = `import * as entry from './entry'
;(globalThis as any).${rsbuildEntryGlobal} = entry
`
  let app: App
  if (options.root === undefined) {
    app = await createApp({
      dir: harnessDir,
      prefix: '.build-harness-rsbuild-',
      packageJson: options.packageJson,
      sideEffects: options.sideEffects,
      files: { ...options.files, 'harness-entry.ts': harnessEntry },
    })
  } else {
    await writeFile(path.join(options.root, 'harness-entry.ts'), harnessEntry)
    app = {
      root: options.root,
      bundle: () => Promise.reject(new Error('not an app of the harness')),
      dispose: () => Promise.resolve(),
    }
  }
  try {
    const { createRsbuild } = await import('@rsbuild/core')
    const { tanstackRouter } = await import('../src/rspack')
    const warnings: Array<ChannelDiagnostic> = []
    const errors: Array<string> = []
    const consoleMessages: Array<ChannelDiagnostic> = []
    let output: { outDir: string; chunks: Array<EmittedChunk> } | undefined
    const parsed = parsedModules()
    const outputPlugin: RsbuildPlugin = {
      name: 'router-build-harness:outputs',
      setup(api) {
        api.onAfterEnvironmentCompile(({ stats, environment }) => {
          if (!stats) {
            errors.push('no compilation stats')
            return
          }
          const json = stats.toJson(statsOptions) as StatsJson
          warnings.push(...statsDiagnostics(json.warnings, 'warning'))
          errors.push(...statsMessages(json.errors))
          output = {
            outDir: environment.distPath,
            chunks: chunksOfStats(json, { entry: 'index', extension: '.js' }),
          }
        })
      },
    }
    await withBuildEnvironment(nodeEnv, consoleMessages, async () => {
      try {
        const rsbuild = await createRsbuild({
          cwd: app.root,
          loadEnv: false,
          rsbuildConfig: mergeRsbuildConfig(
            {
              root: app.root,
              mode: 'production',
              logLevel: 'silent',
              source: { entry: { index: './harness-entry.ts' } },
              output: { module: true },
              tools: {
                htmlPlugin: false,
                rspack: {
                  plugins: [
                    recordParsedModules(parsed),
                    tanstackRouter({
                      target: 'react',
                      autoCodeSplitting: true,
                      ...pluginOptions,
                      routesDirectory: path.resolve(
                        app.root,
                        pluginOptions.routesDirectory ?? 'routes',
                      ),
                      generatedRouteTree: path.resolve(
                        app.root,
                        pluginOptions.generatedRouteTree ?? 'routeTree.gen.ts',
                      ),
                    }),
                  ],
                },
              },
              plugins: [
                ...(pluginNames(options.rsbuildConfig?.plugins).includes(
                  'rsbuild:react',
                )
                  ? []
                  : [pluginReact()]),
                outputPlugin,
              ],
            },
            options.rsbuildConfig ?? {},
          ),
        })
        await rsbuild.build()
      } catch (error) {
        throw new BuildError(
          'rspack',
          errors.length
            ? errors
            : [error instanceof Error ? error.message : String(error)],
          warnings,
        )
      }
    })
    if (errors.length || !output) {
      throw new BuildError(
        'rspack',
        errors.length ? errors : ['no output'],
        warnings,
      )
    }
    return await describeBuild({
      bundler: 'rspack',
      env: 'client',
      mode: 'production',
      root: app.root,
      outDir: output.outDir,
      chunks: output.chunks,
      parsedModules: parsed,
      warnings,
      consoleMessages,
      dispose: app.dispose,
      entryGlobal: rsbuildEntryGlobal,
    })
  } catch (error) {
    await app.dispose()
    throw error
  }
}

export type CodeSplitGroupings = NonNullable<
  CodeSplittingOptions['defaultBehavior']
>

/**
 * A production Vite SSR build (unminified) of `routeApp(route)`, then
 * `script` run on its entry (`entry`) in a separate Node process: its JSON
 * value.
 */
export async function buildAndRun(
  route: string,
  script: string,
  options: {
    files?: Record<string, string>
    groupings?: CodeSplitGroupings
    deleteNodes?: Array<string>
    prefix?: string
  } = {},
) {
  const app = await build({
    bundler: 'vite',
    env: 'ssr',
    minify: false,
    prefix: options.prefix ?? '.regression-build-',
    files: routeApp(route, { files: options.files }),
    pluginOptions: (options.groupings || options.deleteNodes) && {
      codeSplittingOptions: {
        defaultBehavior: options.groupings,
        deleteNodes: options.deleteNodes,
      },
    },
  })
  return (await app.run(script)).result
}

export const head = routeHead('react')
