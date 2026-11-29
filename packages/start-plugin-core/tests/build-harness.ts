/**
 * Real-build harness: builds an app as `vite build` / `rsbuild build` do, with `tanstackStart()` over the built
 * Start runtime; an SSR script runs inside a real request (`inAppRequest`). Everything a build reports (SPEC §5.7)
 * is in `StartBuild.diagnostics`; a failed build rejects with a `StartBuildError`.
 */
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  linkWorkspacePackages,
  workspacePackage,
  workspacePackageLinks,
} from '@tanstack/compiler-test-utils/workspace-packages'
import {
  SettleTimeout,
  runNodeStep,
  settleTimeoutIn,
} from '@tanstack/compiler-test-utils/run-node'
import {
  BuildError,
  bundlerReports,
  chunksOfBundle,
  chunksOfStats,
  createApp,
  describeBuild,
  parsedModules,
  pluginNames,
  recordParsedModules,
  recordViteModules,
  statsDiagnostics,
  statsMessages,
  statsOptions,
  stripAnsi,
  withBuildEnvironment,
} from '@tanstack/compiler-test-utils/build-harness'
import {
  rsbuildLogger,
  trackCompiles,
} from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import react from '@vitejs/plugin-react'
import { pluginReact } from '@rsbuild/plugin-react'
import { inProbeRequest, requestFiles } from './request-probe'
import { startPlugins, startRsbuildPlugin } from './start-plugins'
import type { StartFramework } from './start-plugins'
import type {
  BuildMode,
  BuildResult,
  EmittedChunk,
  ParsedModules,
  StatsJson,
} from '@tanstack/compiler-test-utils/build-harness'
import type {
  ChannelDiagnostic,
  DiagnosticChannel,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import type { TanStackStartInputConfig } from '../src'
import type { ViolationInfo } from './importProtection/public-types'
import type {
  EnvironmentContext,
  RsbuildConfig,
  RsbuildInstance,
  RsbuildPlugin,
  Rspack,
} from '@rsbuild/core'
import type { InlineConfig, Plugin, Rolldown, ViteBuilder } from 'vite'

export function startRuntimeLinks(
  framework: StartFramework = 'react',
): Record<string, string> {
  return {
    ...workspacePackageLinks([
      '@tanstack/react-start',
      ...(framework === 'solid'
        ? ['@tanstack/solid-start', '@tanstack/solid-router']
        : []),
      ...(framework === 'vue'
        ? ['@tanstack/vue-start', '@tanstack/vue-router']
        : []),
    ]),
    ...(framework === 'vue'
      ? {
          'node_modules/vue': realpathSync(
            path.join(
              workspacePackage('@tanstack/vue-start'),
              'node_modules/vue',
            ),
          ),
        }
      : {}),
  }
}

export function linkStartRuntime(root: string) {
  return linkWorkspacePackages(root, ['@tanstack/react-start'])
}

export const inAppRequest = (serverEntryFile: string, script: string) =>
  `const inProbeRequest = ${inProbeRequest.toString()}
${runNodeStep('importing the server entry')}const serverModule = await import(${JSON.stringify(pathToFileURL(serverEntryFile).href)})
const serverEntry = typeof serverModule.default?.fetch === 'function' ? serverModule.default : serverModule.default?.default
if (typeof serverEntry?.fetch !== 'function') {
  throw new Error(${JSON.stringify(`${serverEntryFile} does not export a server entry`)})
}
${runNodeStep('sending the probe request')}return await inProbeRequest(
  (path) => serverEntry.fetch(new Request(new URL(path, 'http://localhost'))),
  async () => {
${runNodeStep('running the script in the request')}${script}
  },
)`

export const callByIdExports = `export { default as startServerEntry } from '@tanstack/react-start/server-entry'
export { createClientRpc } from '@tanstack/react-start/client-rpc'
`

/**
 * SSR script prelude (entry with `callByIdExports`): `callById(id, data, method)` calls server fn `id` as a
 * same-origin page does; `serverFnId(fn)` is the id its public `url` carries (SPEC J4.1).
 */
export const callByIdPrelude = `const serverFnBase = entry.createClientRpc('').url
const serverFnId = (fnOrUrl) => {
  const url = typeof fnOrUrl === 'string' ? fnOrUrl : fnOrUrl?.url
  if (
    typeof url !== 'string' ||
    !url.startsWith(serverFnBase) ||
    url.length === serverFnBase.length
  ) {
    throw new Error('not a server fn URL: ' + String(url))
  }
  return url.slice(serverFnBase.length)
}
const callById = async (id, data, method = 'GET') => {
  const fetch = (url, init) => {
    const headers = new Headers(init.headers)
    headers.set('sec-fetch-site', 'same-origin')
    return entry.startServerEntry.fetch(
      new Request(new URL(url, 'http://localhost'), { ...init, headers }),
    )
  }
  const reply = await entry.createClientRpc(id)({ data, method, fetch })
  if ('error' in reply) {
    throw reply.error
  }
  return reply.result
}
`

/** Calls client server fn `fn` with a `fetch` that records and fails each request; gives the requests. */
export async function requestsOf(
  fn: (options: Record<string, unknown>) => Promise<unknown>,
  options: Record<string, unknown> = {},
): Promise<Array<{ url: string; method: string | undefined }>> {
  const requests: Array<{ url: string; method: string | undefined }> = []
  const fetch = (url: string | URL, init?: RequestInit) => {
    requests.push({ url: String(url), method: init?.method })
    return Promise.reject(new Error('no server in the client run'))
  }
  await fn({ ...options, fetch }).catch(() => {})
  return requests
}

export const requestsOfPrelude = `const requestsOf = ${requestsOf.toString()}
`

export type StartBundler = 'vite' | 'rsbuild'

export const startBundlers: ReadonlyArray<StartBundler> = ['vite', 'rsbuild']

export interface StartBuildOptions {
  bundler?: StartBundler
  /** Default `react`; a Solid or Vue app's own plugins come from `viteConfig` / `rsbuildConfig`. */
  framework?: StartFramework
  files: Record<string, string | Uint8Array>
  /** The test's entry module of both environments, or of each (default `entry.ts`). */
  entry?: string | { client: string; ssr: string }
  packageJson?: Record<string, unknown> | null
  sideEffects?: boolean | Array<string>
  symlinks?: Record<string, string>
  mode?: BuildMode
  minify?: boolean
  sourcemap?: boolean
  start?: TanStackStartInputConfig
  /**
   * Builds the app this many times in a row in the same directory, each with
   * new plugins (default 1); the results describe the last build, and an
   * earlier one may fail.
   */
  builds?: number
  /**
   * Every build (`builds`, `rebuild`) reuses the first one's plugins (Vite:
   * the same plugin objects; Rsbuild: the same instance or compiler).
   * Default: each build has plugins of its own.
   */
  samePlugins?: boolean
  /**
   * Rsbuild builds through `createCompiler()` then `run()`, so Rsbuild
   * dispatches none of its build hooks. Not with `watchEdits`.
   */
  rsbuildCompiler?: boolean
  /**
   * Vite builds: plugins come from `vite.config.mjs`, so each config
   * resolution gets its own plugin objects (default: inline, shared). Not
   * with `samePlugins`.
   */
  viteConfigFile?: boolean
  rsbuildConfig?: RsbuildConfig
  viteConfig?: InlineConfig
  /** Vite builds: builds the builder's environments instead of `builder.buildApp()`. */
  viteBuild?: (builder: ViteBuilder) => Promise<void>
  /** Rsbuild builds: builds these environments only (`rsbuild build --environment`). */
  rsbuildEnvironments?: Array<string>
  /**
   * Builds in watch mode, applies these edits (`null` deletes) after the
   * first build and describes the rebuild they cause (its errors reject). A
   * list of steps applies each in turn and describes the last one's rebuilds;
   * earlier steps may fail (`StartBuild.steps`), one that does not settle
   * rejects.
   */
  watchEdits?: Record<string, string | null> | ReadonlyArray<WatchStep>
  cwd?: string
  root?: (appDirectory: string) => string
  /**
   * An app of a monorepo: the app lives in directory `app` of a temporary
   * workspace with these files and links; Start's runtime is linked in the
   * workspace's `node_modules`.
   */
  workspace?: {
    app: string
    files: Record<string, string>
    symlinks?: Record<string, string>
  }
  prefix?: string
}

export interface WatchStep {
  edits: Record<string, string | null>
  /** Vite builds: writes the edits once this resolves, not once the previous step's builds ended. */
  when?: () => Promise<void>
  /**
   * Vite builds: the environments the step rebuilds by cause after the
   * others' builds (e.g. the server's after a client-only save). The step
   * settles once each began a build after every other environment's last
   * build that emitted something new began, and all ended.
   */
  rebuilds?: ReadonlyArray<string>
}

function watchSteps(
  edits: Record<string, string | null> | ReadonlyArray<WatchStep>,
): ReadonlyArray<WatchStep> {
  return Array.isArray(edits)
    ? edits
    : [{ edits: edits as Record<string, string | null> }]
}

export interface StartBuild {
  client: BuildResult
  ssr: BuildResult
  root: string
  /** A watch mode build: everything its first build reported (`diagnostics` is the rebuild's). */
  firstBuild: Array<ChannelDiagnostic>
  /** A watch mode build of several steps: what each step but the last reported. */
  steps: Array<Array<ChannelDiagnostic>>
  /** Everything the build reported, on every channel, in order (SPEC §5.7). */
  diagnostics: Array<ChannelDiagnostic>
  /** Every import-protection violation reported through `onViolation` (one the app's own allows is not listed). */
  violations: Array<ViolationInfo>
  /**
   * Builds the app again with new plugins after writing `edits` (`null`
   * deletes). Output directories are reused: read this build's first.
   */
  rebuild: (edits?: Record<string, string | null>) => Promise<StartBuild>
  /** Rsbuild builds: serves the build as `rsbuild preview` does (Vite: `createStartHost({ serve: false })`). */
  preview: () => Promise<{ url: string }>
  close: () => Promise<void>
}

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const entryGlobal = '__tssBuildHarnessEntry'

const routerPackages = {
  react: '@tanstack/react-router',
  solid: '@tanstack/solid-router',
  vue: '@tanstack/vue-router',
} as const

const clientEntry = (testEntry: string, start: boolean) =>
  `${start ? `import { startInstance } from '../src/start'\n` : ''}import * as router from '../src/router'
import * as entry from ${JSON.stringify(`../${testEntry}`)}
globalThis.__tssBuildHarnessApp = { ${start ? 'startOptions: startInstance?.getOptions, ' : ''}router }
globalThis.${entryGlobal} = entry
`

const serverEntry = (testEntry: string, framework: StartFramework) =>
  `import * as entry from ${JSON.stringify(`../${testEntry}`)}
globalThis.${entryGlobal} = entry
export { default } from '@tanstack/${framework}-start/server-entry'
`

/** `harness/render.ts`: `renderPath(routeTree, pathname)` renders through the real router and React. */
const renderFile = `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router'
import type { AnyRoute } from '@tanstack/react-router'

export { createElement, renderToString }

export async function renderPath(
  routeTree: AnyRoute,
  pathname: string,
): Promise<string> {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [pathname] }),
  })
  await router.load()
  return renderToString(createElement(RouterProvider, { router }))
}
`

const harnessFiles = (
  entries: { client: string; ssr: string },
  files: Record<string, string | Uint8Array>,
  framework: StartFramework,
) => {
  const ownStart = Object.keys(files).some((file) =>
    /^src\/start\.[cm]?[jt]sx?$/.test(file),
  )
  const ownRouter = Object.keys(files).some((file) =>
    /^src\/router\.[cm]?[jt]sx?$/.test(file),
  )
  const { 'src/router.ts': router, ...routes } = requestFiles(
    routerPackages[framework],
  )
  return {
    'harness/client-entry.ts': clientEntry(entries.client, ownStart),
    'harness/server-entry.ts': serverEntry(entries.ssr, framework),
    'harness/render.ts': renderFile,
    ...(!ownRouter && { 'src/router.ts': router }),
    ...routes,
  }
}

const harnessEntries = (root: string) => ({
  client: path.join(root, 'harness/client-entry.ts'),
  server: path.join(root, 'harness/server-entry.ts'),
})

/** `buildStart` for a build several tests share: the caller closes it (a failed one is closed already). */
export async function buildStartShared(
  options: StartBuildOptions,
): Promise<StartBuild> {
  const app = await createBuildApp(options)
  try {
    return await buildAt(
      app,
      options.bundler ?? 'vite',
      app.target,
      options.builds ?? 1,
    )
  } catch (error) {
    await app.close()
    throw error
  }
}

async function createBuildApp(options: StartBuildOptions) {
  const { bundler = 'vite', entry = 'entry.ts', files } = options
  const entries =
    typeof entry === 'object' ? entry : { client: entry, ssr: entry }
  const { workspace } = options
  const inApp = (paths: Record<string, string | Uint8Array> = {}) =>
    workspace
      ? Object.fromEntries(
          Object.entries(paths).map(([file, value]) => [
            path.posix.join(workspace.app, file),
            value,
          ]),
        )
      : paths
  const appFiles = {
    ...harnessFiles(entries, files, options.framework ?? 'react'),
    ...files,
  }
  const created = await createApp({
    dir: harnessDir,
    prefix: options.prefix ?? `.start-build-harness-${bundler}-`,
    packageJson: workspace ? null : options.packageJson,
    sideEffects: options.sideEffects,
    files: workspace
      ? {
          ...workspace.files,
          ...inApp({
            'package.json': JSON.stringify({
              name: 'app',
              private: true,
              type: 'module',
              ...options.packageJson,
              ...(options.sideEffects !== undefined && {
                sideEffects: options.sideEffects,
              }),
            }),
            ...appFiles,
          }),
        }
      : appFiles,
    symlinks: {
      ...startRuntimeLinks(options.framework),
      ...workspace?.symlinks,
      ...(workspace
        ? Object.fromEntries(
            Object.entries(options.symlinks ?? {}).map(([link, target]) => [
              path.posix.join(workspace.app, link),
              path.isAbsolute(target)
                ? target
                : path.posix.join(workspace.app, target),
            ]),
          )
        : options.symlinks),
    },
  })
  const app = workspace
    ? { ...created, root: path.join(created.root, workspace.app) }
    : created
  const mode = options.mode ?? 'production'
  const violations: Array<ViolationInfo> = []
  const start = options.start ?? {}
  const userOnViolation = start.importProtection?.onViolation
  const target: BuildTarget = {
    root: app.root,
    framework: options.framework ?? 'react',
    mode,
    minify: options.minify ?? mode === 'production',
    sourcemap: options.sourcemap ?? false,
    start: {
      ...start,
      importProtection: {
        ...start.importProtection,
        onViolation: async (info) => {
          violations.push(info as unknown as ViolationInfo)
          return userOnViolation?.(info)
        },
      },
    },
    violations,
    rsbuildConfig: options.rsbuildConfig,
    viteConfig: options.viteConfig,
    viteBuild: options.viteBuild,
    rsbuildEnvironments: options.rsbuildEnvironments,
    watchEdits: options.watchEdits,
    samePlugins: options.samePlugins ?? false,
    rsbuildCompiler: options.rsbuildCompiler ?? false,
    closes: [],
    viteConfigFile: options.viteConfigFile ?? false,
    cwd: options.cwd,
    configuredRoot: options.root?.(app.root),
  }
  return {
    ...app,
    target,
    close: async () => {
      for (const close of [
        ...target.closes.splice(0).reverse(),
        created.dispose,
      ]) {
        await close()
      }
    },
  }
}

type BuildApp = Awaited<ReturnType<typeof createBuildApp>>

async function buildAt(
  app: BuildApp,
  bundler: StartBundler,
  target: BuildTarget,
  builds: number,
): Promise<StartBuild> {
  const { mode } = target
  const warnings = { client: [], ssr: [] } as Record<
    Env,
    Array<ChannelDiagnostic>
  >
  const consoleMessages: Array<ChannelDiagnostic> = []
  let diagnostics: Array<ChannelDiagnostic> = []
  let firstBuild: Array<ChannelDiagnostic> = []
  let steps: Array<Array<ChannelDiagnostic>> = []
  const build = async () => {
    warnings.client.length = 0
    warnings.ssr.length = 0
    consoleMessages.length = 0
    target.violations.length = 0
    let channel: Channel | undefined
    const described = () =>
      channel ? channel.since(describedFrom.get(channel) ?? 0) : []
    try {
      return await withBuildEnvironment(mode, consoleMessages, (scoped) => {
        channel = scoped
        return builders[bundler](target, warnings, scoped)
      })
    } catch (error) {
      if (error instanceof BuildError) {
        const reported = described()
        // the failure itself, unless the compilation reported its errors
        const thrown: Array<ChannelDiagnostic> = reported.some(
          ({ severity, source }) =>
            severity === 'error' && source === 'bundler',
        )
          ? []
          : [
              {
                severity: 'error',
                text: stripAnsi(error.message),
                raw: error,
                source: 'thrown',
              },
            ]
        throw new StartBuildError(
          error,
          app.root,
          [...reported, ...thrown],
          [...target.violations],
        )
      }
      throw error
    } finally {
      diagnostics = described()
      const marks = (channel && stepMarks.get(channel)) ?? []
      const all = marks.length > 0 ? channel!.since(0) : []
      firstBuild = all.slice(0, marks[0] ?? 0)
      steps = marks
        .slice(0, -1)
        .map((from, index) => all.slice(from, marks[index + 1]))
    }
  }
  let outputs: Outputs | undefined
  for (let index = 0; index < builds; index++) {
    try {
      outputs = await build()
    } catch (error) {
      // the last build decides
      if (index === builds - 1 || !(error instanceof StartBuildError)) {
        throw error
      }
    }
  }
  if (!outputs) {
    throw new Error('buildAt: no build')
  }
  const built = outputs
  const describe = (env: Env) =>
    describeBuild({
      bundler: bundler === 'vite' ? 'vite' : 'rspack',
      env,
      mode,
      esModules: built[env].esModules,
      parsedModules: built[env].parsedModules,
      root: app.root,
      outDir: built[env].outDir,
      chunks: built[env].chunks,
      sourcemap: target.sourcemap,
      warnings: warnings[env],
      consoleMessages,
      dispose: app.dispose,
      entryGlobal,
    })
  const ssr = await describe('ssr')
  const serverEntryFile = path.join(ssr.outDir, ssr.entry.fileName)
  return {
    client: await describe('client'),
    ssr: {
      ...ssr,
      run: (script = '') => ssr.run(inAppRequest(serverEntryFile, script)),
    },
    root: app.root,
    diagnostics,
    firstBuild,
    steps,
    violations: [...target.violations],
    rebuild: async (edits = {}) => {
      for (const [file, content] of Object.entries(edits)) {
        const absolute = path.join(app.root, file)
        if (content === null) {
          await rm(absolute, { force: true })
        } else {
          await mkdir(path.dirname(absolute), { recursive: true })
          await writeFile(absolute, content)
        }
      }
      return buildAt(app, bundler, target, 1)
    },
    preview: () => {
      if (bundler !== 'rsbuild') {
        throw new Error(
          'preview() serves Rsbuild builds: use createStartHost({ serve: false }) for Vite',
        )
      }
      return previewWithRsbuild(target)
    },
    close: app.close,
  }
}

export class StartBuildError extends BuildError {
  constructor(
    error: BuildError,
    readonly root: string,
    readonly diagnostics: Array<ChannelDiagnostic>,
    readonly violations: Array<ViolationInfo>,
  ) {
    super(error.bundler, error.errors, error.warnings, error.consoleMessages)
    this.name = 'StartBuildError'
  }
}

/** The failure of a build several rows share: an error naming the rows whose `path` the failure names. */
export function sharedBuildFailure(
  error: unknown,
  rows: ReadonlyArray<{ path: string; name: string }>,
): Error {
  const text = [
    error instanceof Error ? error.message : String(error),
    ...(error instanceof StartBuildError
      ? error.diagnostics.map(({ text }) => text)
      : []),
  ]
    .join('\n')
    .replaceAll('\\', '/')
  const named = rows.filter(({ path }) => text.includes(path))
  return new Error(
    `the build the rows share failed, naming ${
      named.length > 0
        ? named.map(({ name }) => JSON.stringify(name)).join(', ')
        : 'none of their paths'
    }:\n${error instanceof Error ? error.message : String(error)}`,
    { cause: error },
  )
}

type Env = 'client' | 'ssr'

type Channel = DiagnosticChannel

/** Where in its channel the described build starts (a watch build: the rebuild). */
const describedFrom = new WeakMap<Channel, number>()

const stepMarks = new WeakMap<Channel, Array<number>>()

interface BuildTarget {
  root: string
  framework: StartFramework
  mode: BuildMode
  minify: boolean
  sourcemap: boolean
  start: TanStackStartInputConfig
  violations: Array<ViolationInfo>
  rsbuildConfig: RsbuildConfig | undefined
  viteConfig?: InlineConfig
  viteBuild?: (builder: ViteBuilder) => Promise<void>
  rsbuildEnvironments?: Array<string>
  watchEdits?: Record<string, string | null> | ReadonlyArray<WatchStep>
  samePlugins: boolean
  rsbuildCompiler: boolean
  closes: Array<() => Promise<void>>
  viteConfigFile: boolean
  startPlugins?: ReturnType<typeof startPlugins>
  rsbuild?: {
    instance: RsbuildInstance
    records: RsbuildRecords
    compiler?: Rspack.Compiler | Rspack.MultiCompiler
  }
  cwd?: string
  configuredRoot?: string
}

type Outputs = Record<
  Env,
  {
    outDir: string
    chunks: Array<EmittedChunk>
    esModules?: boolean
    parsedModules?: ParsedModules
  }
>

const builders: Record<
  StartBundler,
  (
    target: BuildTarget,
    warnings: Record<Env, Array<ChannelDiagnostic>>,
    channel: Channel,
  ) => Promise<Outputs>
> = {
  vite: buildWithVite,
  rsbuild: buildWithRsbuild,
}

const configFileConfigs = ((globalThis as Record<symbol, unknown>)[
  Symbol.for('tanstack.start-harness.config-files')
] ??= new Map()) as Map<string, () => InlineConfig>

async function viteConfigFile(target: BuildTarget): Promise<string> {
  if (target.samePlugins) {
    throw new Error(
      'buildStart: viteConfigFile and samePlugins exclude each other',
    )
  }
  const file = path.join(target.root, 'vite.config.mjs')
  configFileConfigs.set(target.root, () => ({
    plugins: [
      startPlugins(
        target.framework,
        target.root,
        target.start,
        harnessEntries(target.root),
      ),
    ],
  }))
  await writeFile(
    file,
    `export default globalThis[Symbol.for('tanstack.start-harness.config-files')].get(${JSON.stringify(target.root)})()\n`,
  )
  return file
}

function viteStartPlugins(
  target: BuildTarget,
): ReturnType<typeof startPlugins> {
  const plugins =
    target.startPlugins ??
    startPlugins(
      target.framework,
      target.root,
      target.start,
      harnessEntries(target.root),
    )
  if (target.samePlugins) {
    target.startPlugins = plugins
  }
  return plugins
}

async function buildWithVite(
  target: BuildTarget,
  warnings: Record<Env, Array<ChannelDiagnostic>>,
  channel: Channel,
): Promise<Outputs> {
  const { createBuilder, mergeConfig } = await import('vite')
  const outputs: Partial<Outputs> = {}
  const errors: Array<string> = []
  const watch = target.watchEdits ? trackViteWatch() : undefined
  const clientParsedModules = parsedModules()
  const outputPlugin: Plugin = {
    name: 'start-build-harness:outputs',
    writeBundle(_options, bundle) {
      const env = this.environment.name as Env
      outputs[env] = {
        outDir: path.resolve(target.root, this.environment.config.build.outDir),
        chunks: chunksOfBundle(Object.values(bundle)),
        ...(env === 'client' && { parsedModules: clientParsedModules }),
      }
    },
  }
  /** The app's resolved `onwarn` (e.g. plugin-react's): what it passes on is what the build reports. */
  let appOnwarn: Onwarn | undefined
  const appOnwarnPlugin: Plugin = {
    name: 'start-build-harness:app-onwarn',
    configResolved(config) {
      const resolved = config.build.rolldownOptions.onwarn as Onwarn | undefined
      if (resolved && !recorders.has(resolved)) {
        appOnwarn = resolved
      }
    },
  }
  const recorders = new WeakSet<Onwarn>()
  const environmentBuild = (env: Env) => {
    const record = (warning: { message: string }) => {
      warnings[env].push(...bundlerReports([warning.message], 'warning'))
      channel.report(stripAnsi(warning.message), 'warning', 'bundler')
    }
    const onwarn: Onwarn = (warning) =>
      appOnwarn ? appOnwarn(warning, record) : record(warning)
    recorders.add(onwarn)
    return {
      build: {
        minify: target.minify,
        sourcemap: target.sourcemap,
        emptyOutDir: true,
        target: 'esnext',
        rolldownOptions: { onwarn },
        ...(watch && { watch: {} }),
      },
    }
  }
  /** Vite's own warnings do not name the environment. */
  const warnBoth = (message: string) => {
    warnings.client.push(...bundlerReports([message], 'warning', 'vite'))
    warnings.ssr.push(...bundlerReports([message], 'warning', 'vite'))
    channel.report(stripAnsi(message), 'warning', 'vite')
  }
  // Start's plugin reads the working directory's package.json
  const configFile = target.viteConfigFile && (await viteConfigFile(target))
  const cwd = process.cwd()
  process.chdir(target.cwd ?? target.root)
  try {
    const builder = await createBuilder(
      mergeConfig<InlineConfig, InlineConfig>(
        {
          root: target.configuredRoot ?? target.root,
          configFile,
          envDir: false,
          publicDir: false,
          mode: target.mode,
          logLevel: 'warn',
          customLogger: {
            info: () => {},
            warn: warnBoth,
            warnOnce: warnBoth,
            error: (message) => {
              if (!/Build failed in/.test(message)) {
                errors.push(message)
              }
            },
            clearScreen: () => {},
            hasErrorLogged: () => false,
            hasWarned: false,
          },
          environments: {
            client: environmentBuild('client'),
            ssr: environmentBuild('ssr'),
          },
          plugins: [
            ...(configFile ? [] : [viteStartPlugins(target)]),
            ...(target.framework === 'react' &&
            !pluginNames(target.viteConfig?.plugins).some((name) =>
              name.startsWith('vite:react'),
            )
              ? [react()]
              : []),
            outputPlugin,
            appOnwarnPlugin,
            ...(watch ? [watch.plugin] : []),
            ...(target.mode === 'production'
              ? [
                  recordViteModules(clientParsedModules, {
                    environment: 'client',
                  }),
                ]
              : []),
          ],
        },
        target.viteConfig ?? {},
      ),
    )
    try {
      await (target.viteBuild ? target.viteBuild(builder) : builder.buildApp())
    } catch (error) {
      await watch?.close()
      throw error
    }
    if (watch && target.watchEdits) {
      try {
        for (const error of await watch.first(watchTimeout)) {
          channel.report(stripAnsi(error.message), 'error', 'bundler')
        }
        const steps = watchSteps(target.watchEdits)
        const marks: Array<number> = []
        stepMarks.set(channel, marks)
        for (const [index, step] of steps.entries()) {
          await step.when?.()
          marks.push(channel.mark())
          if (index === steps.length - 1) {
            // what the last step's rebuilds report
            errors.length = 0
            warnings.client.length = 0
            warnings.ssr.length = 0
            describedFrom.set(channel, channel.mark())
            target.violations.length = 0
          }
          await watch.write(target.root, step.edits)
          const next = steps[index + 1]
          if (!next) {
            const error = await watch.settle(watchTimeout, step.rebuilds)
            if (error) {
              throw error
            }
          } else if (!next.when) {
            const error = await watch.settle(watchTimeout, step.rebuilds)
            if (error) {
              channel.report(stripAnsi(error.message), 'error', 'bundler')
            }
          }
        }
      } finally {
        await watch.close()
      }
    }
  } catch (error) {
    throw (
      settleTimeoutIn(error) ??
      new BuildError(
        'vite',
        [...errors, error instanceof Error ? error.message : String(error)].map(
          stripAnsi,
        ),
        warnings.client,
      )
    )
  } finally {
    process.chdir(cwd)
    if (configFile) {
      configFileConfigs.delete(target.root)
    }
  }
  return checkOutputs(outputs)
}

/**
 * The builds of `vite build --watch`, per environment. Edits are settled once
 * every edited file was reported or bundled by a build begun after the write,
 * every environment that reported a file ended such a build, the
 * `WatchStep.rebuilds` environments did, and nothing happened for `quietMs`
 * (a file one build writes reaches another's watcher a moment later).
 */
function trackViteWatch() {
  interface EnvironmentBuilds {
    error: Error | null
    ended: boolean
    /** The watcher reported a file after the running build began. */
    owed: boolean
    /** The running build began after the watcher reported a file. */
    reading: boolean
    began: number
    endedAt: number
    /** What its last build that wrote a bundle emitted (a digest; null: none yet). */
    emitted: string | null
    /** When its last build that emitted something else than the one before began (-1: none yet). */
    movedAt: number
  }
  const environments = new Map<string, EnvironmentBuilds>()
  const watchers: Array<Rolldown.RolldownWatcher> = []
  /** The files edited since the last settle (absolute) and whether a watcher reported each, or a build read it. */
  let edited = new Map<string, boolean>()
  let writtenAt = 0
  const readers = new Set<EnvironmentBuilds>()
  let lastActivity = 0
  let changed = () => {}
  const builds = (name: string) => {
    let state = environments.get(name)
    if (!state) {
      state = {
        error: null,
        ended: false,
        owed: false,
        reading: false,
        began: -1,
        endedAt: -1,
        emitted: null,
        movedAt: -1,
      }
      environments.set(name, state)
    }
    return state
  }
  const until = (done: () => boolean, timeout: number, what: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new SettleTimeout(
            `vite build --watch: no ${what} within ${timeout} ms`,
          ),
        )
      }, timeout)
      changed = () => {
        if (done()) {
          clearTimeout(timer)
          changed = () => {}
          resolve()
        }
      }
      changed()
    })
  const failures = (of: (state: EnvironmentBuilds) => boolean) =>
    [...environments.values()].flatMap((state) =>
      of(state) && state.error ? [state.error] : [],
    )
  const plugin: Plugin = {
    name: 'start-build-harness:watch',
    buildApp: {
      order: 'pre',
      handler(builder) {
        const build = builder.build.bind(builder)
        builder.build = async (environment) => {
          const output = await build(environment)
          if ('on' in output) {
            watchers.push(output)
            const state = builds(environment.name)
            output.on('event', (event) => {
              if (event.code === 'BUNDLE_END' || event.code === 'ERROR') {
                state.ended = true
                state.endedAt = lastActivity = performance.now()
                state.reading = false
                state.error = event.code === 'ERROR' ? event.error : null
                changed()
              }
            })
          }
          return output
        }
        return Promise.resolve()
      },
    },
    watchChange(id) {
      const file = path.resolve(id)
      if (edited.has(file)) {
        edited.set(file, true)
      }
      lastActivity = performance.now()
      builds(this.environment.name).owed = true
      changed()
    },
    buildStart() {
      const state = builds(this.environment.name)
      state.reading = state.owed
      state.owed = false
      state.began = lastActivity = performance.now()
    },
    buildEnd() {
      if (builds(this.environment.name).began < writtenAt) {
        return
      }
      for (const id of this.getModuleIds()) {
        const file = path.resolve(id.split('?')[0]!)
        if (edited.get(file) === false) {
          edited.set(file, true)
          changed()
        }
      }
    },
    writeBundle(_options, bundle) {
      const state = builds(this.environment.name)
      const hash = createHash('sha1')
      for (const output of Object.values(bundle).sort((a, b) =>
        a.fileName < b.fileName ? -1 : 1,
      )) {
        hash.update(`\0${output.fileName}\0`)
        hash.update(output.type === 'chunk' ? output.code : output.source)
      }
      const emitted = hash.digest('hex')
      if (emitted !== state.emitted) {
        state.emitted = emitted
        state.movedAt = state.began
      }
    },
  }
  const quietMs = 300
  return {
    plugin,
    first: async (timeout: number): Promise<Array<Error>> => {
      await until(
        () =>
          environments.size > 0 &&
          [...environments.values()].every((state) => state.ended),
        timeout,
        'first build',
      )
      return failures(() => true)
    },
    write: async (root: string, edits: Record<string, string | null>) => {
      for (const file of Object.keys(edits)) {
        edited.set(path.resolve(root, file), false)
      }
      for (const [file, content] of Object.entries(edits)) {
        const absolute = path.join(root, file)
        if (content === null) {
          await rm(absolute, { force: true })
        } else {
          await mkdir(path.dirname(absolute), { recursive: true })
          await writeFile(absolute, content)
        }
      }
      writtenAt = performance.now()
    },
    settle: async (
      timeout: number,
      rebuilds: ReadonlyArray<string> = [],
    ): Promise<Error | undefined> => {
      const files = [...edited.keys()].map((file) => path.basename(file))
      const rebuilt = (name: string) => {
        const state = builds(name)
        return (
          state.endedAt > state.began &&
          [...environments].every(
            ([other, { began, endedAt, movedAt }]) =>
              other === name || (endedAt > began && state.began > movedAt),
          )
        )
      }
      const settled = () => {
        for (const state of environments.values()) {
          if (state.owed || state.reading) {
            readers.add(state)
          }
        }
        return (
          [...edited.values()].every(Boolean) &&
          [...readers].every((state) => !state.owed && !state.reading) &&
          rebuilds.every(rebuilt)
        )
      }
      const deadline = performance.now() + timeout
      for (;;) {
        await until(
          settled,
          Math.max(0, deadline - performance.now()),
          `rebuild of ${[...files, ...rebuilds.map((name) => `the ${name} environment`)].join(', ')}`,
        )
        const quiet = lastActivity + quietMs - performance.now()
        if (quiet <= 0) {
          break
        }
        await new Promise((resolve) => setTimeout(resolve, quiet))
      }
      const [error] = failures((state) => readers.has(state))
      edited = new Map()
      readers.clear()
      return error
    },
    close: async () => {
      await Promise.all(watchers.map((watcher) => watcher.close()))
    },
  }
}

type Onwarn = (
  warning: { message: string; code?: string },
  handler?: (warning: { message: string }) => void,
) => void

interface RsbuildRecords {
  outputs: Partial<Outputs>
  errors: Array<string>
  warnings: Record<Env, Array<ChannelDiagnostic>>
  channel: Channel
  compiles: ReturnType<typeof trackCompiles>
  clientParsedModules: ReturnType<typeof parsedModules>
  environments?: Record<string, EnvironmentContext>
}

async function buildWithRsbuild(
  target: BuildTarget,
  warnings: Record<Env, Array<ChannelDiagnostic>>,
  channel: Channel,
): Promise<Outputs> {
  const { createRsbuild, mergeRsbuildConfig } = await import('@rsbuild/core')
  const outputs: Partial<Outputs> = {}
  const errors: Array<string> = []
  const compiles = trackCompiles()
  const clientParsedModules = parsedModules()
  const own: RsbuildRecords = {
    outputs,
    errors,
    warnings,
    channel,
    compiles,
    clientParsedModules,
  }
  if (target.rsbuild) {
    own.environments = target.rsbuild.records.environments
    target.rsbuild.records = own
  }
  /** This build's records (a reused instance's plugins record each build's: `samePlugins`). */
  const records = () => target.rsbuild?.records ?? own
  const outputPlugin: RsbuildPlugin = {
    name: 'start-build-harness:outputs',
    setup(api) {
      api.modifyRspackConfig((config, { environment }) => {
        if (environment.name === 'client' && target.mode === 'production') {
          config.plugins.push(
            recordParsedModules({
              get modules() {
                return records().clientParsedModules.modules
              },
              get transformed() {
                return records().clientParsedModules.transformed
              },
            }),
          )
        }
      })
      api.onAfterCreateCompiler(({ compiler, environments }) => {
        const { compiles, channel } = records()
        records().environments = environments
        compiles.track(compiler)
        for (const child of 'compilers' in compiler
          ? compiler.compilers
          : [compiler]) {
          // before Rsbuild's logger prints its summary
          child.hooks.done.tap(
            { name: 'start-build-harness:report', stage: -100 },
            (stats) => {
              const json = stats.toJson(statsOptions) as StatsJson
              channel.reportCompilation({
                errors: statsMessages(json.errors),
                warnings: statsMessages(json.warnings),
                compiler: child,
              })
            },
          )
        }
      })
      api.onAfterBuild(() => {
        records().compiles.done()
      })
      api.onAfterEnvironmentCompile(({ stats, environment }) => {
        recordCompile(environment, stats)
      })
    },
  }
  const recordCompile = (
    environment: EnvironmentContext,
    stats: Rspack.Stats | undefined,
  ) => {
    const { outputs, errors, warnings, clientParsedModules } = records()
    const env = environment.name as Env
    if (!stats) {
      errors.push(`[${env}] no compilation stats`)
      return
    }
    const json = stats.toJson(statsOptions) as StatsJson
    warnings[env].push(...statsDiagnostics(json.warnings, 'warning'))
    errors.push(
      ...statsMessages(json.errors).map((message) => `[${env}] ${message}`),
    )
    outputs[env] = {
      outDir: environment.distPath,
      chunks: chunksOfStats(json, {
        entry: configuredEntry(environment.entry, env),
        extension: '.js',
      }),
      esModules: environment.config.output.module,
      ...(env === 'client' && { parsedModules: clientParsedModules }),
    }
  }
  try {
    const rsbuild =
      target.rsbuild?.instance ??
      (await createRsbuild({
        cwd: target.root,
        loadEnv: false,
        environment: target.rsbuildEnvironments,
        rsbuildConfig: mergeRsbuildConfig(
          {
            root: target.configuredRoot ?? target.root,
            mode: target.mode,
            logLevel: 'silent',
            customLogger: rsbuildLogger({
              reportLogged: (...args) =>
                records().channel.reportLogged(...args),
            } as Channel),
            output: {
              minify: target.minify,
              sourceMap: target.sourcemap ? { js: 'source-map' } : false,
              cleanDistPath: true,
            },
            plugins: [...rsbuildAppPlugins(target), outputPlugin],
          },
          target.rsbuildConfig ?? {},
        ),
      }))
    if (target.samePlugins) {
      target.rsbuild ??= { instance: rsbuild, records: own }
    }
    if (target.watchEdits) {
      const watching = await rsbuild.build({ watch: true })
      try {
        await compiles.first(watchTimeout)
        const steps = watchSteps(target.watchEdits)
        const marks: Array<number> = []
        stepMarks.set(channel, marks)
        for (const [index, step] of steps.entries()) {
          if (step.when) {
            throw new Error('watchEdits: `when` is for Vite builds')
          }
          marks.push(channel.mark())
          if (index === steps.length - 1) {
            // what the last step's rebuilds report
            errors.length = 0
            warnings.client.length = 0
            warnings.ssr.length = 0
            describedFrom.set(channel, channel.mark())
            target.violations.length = 0
          }
          await compiles.edit(target.root, step.edits, watchTimeout)
        }
      } finally {
        await watching.close()
      }
    } else if (target.rsbuildCompiler) {
      const close = (compiler: Rspack.Compiler | Rspack.MultiCompiler) =>
        new Promise<void>((resolve) => compiler.close(() => resolve()))
      let compiler = target.rsbuild?.compiler
      if (!compiler) {
        const created = await rsbuild.createCompiler()
        compiler = created
        if (target.rsbuild) {
          target.rsbuild.compiler = created
          target.closes.push(() => close(created))
        }
      }
      const running = compiler
      const run = new Promise<Rspack.Stats | Rspack.MultiStats>(
        (resolve, reject) => {
          running.run((error, result) => {
            if (error || !result) {
              reject(error ?? new Error('no compilation stats'))
            } else {
              resolve(result)
            }
          })
        },
      )
      const stats = await (target.rsbuild
        ? run
        : run.finally(() => close(running)))
      for (const one of 'stats' in stats ? stats.stats : [stats]) {
        recordCompile(own.environments![one.compilation.name ?? '']!, one)
      }
    } else {
      await rsbuild.build()
    }
  } catch (error) {
    throw (
      settleTimeoutIn(error) ??
      new BuildError(
        'rspack',
        errors.length
          ? errors
          : [error instanceof Error ? error.message : String(error)],
        warnings.client,
      )
    )
  }
  if (errors.length) {
    throw new BuildError('rspack', errors, warnings.client)
  }
  return checkOutputs(outputs)
}

function rsbuildAppPlugins(target: BuildTarget) {
  return [
    ...(target.framework === 'react' &&
    !pluginNames(target.rsbuildConfig?.plugins).includes('rsbuild:react')
      ? [pluginReact()]
      : []),
    startRsbuildPlugin(
      target.framework,
      target.root,
      target.start,
      harnessEntries(target.root),
    ),
  ]
}

async function previewWithRsbuild(
  target: BuildTarget,
): Promise<{ url: string }> {
  const { createRsbuild, mergeRsbuildConfig } = await import('@rsbuild/core')
  const rsbuild = await createRsbuild({
    cwd: target.root,
    loadEnv: false,
    rsbuildConfig: mergeRsbuildConfig(
      {
        root: target.root,
        mode: target.mode,
        logLevel: 'silent',
        server: { host: '127.0.0.1' },
        // absolute: Start's preview middleware resolves it against the cwd
        output: { distPath: { root: path.join(target.root, 'dist') } },
        plugins: rsbuildAppPlugins(target),
      },
      target.rsbuildConfig ?? {},
    ),
  })
  const { server, urls } = await rsbuild.preview({ getPortSilently: true })
  target.closes.push(() => server.close())
  const url = urls[0]
  if (!url) {
    throw new Error('the preview server does not listen')
  }
  return { url }
}

function configuredEntry(entry: Record<string, unknown>, env: Env): string {
  const names = Object.keys(entry)
  if (names.length !== 1) {
    throw new Error(
      `expected one configured entry of the ${env} environment, got ${names.join(', ') || 'none'}`,
    )
  }
  return names[0]!
}

const watchTimeout = 20_000

function checkOutputs(outputs: Partial<Outputs>): Outputs {
  if (!outputs.client || !outputs.ssr) {
    throw new Error(
      `expected client and SSR outputs, got ${Object.keys(outputs).join(', ') || 'none'}`,
    )
  }
  return outputs as Outputs
}
