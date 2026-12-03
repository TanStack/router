/**
 * Real-build harness: writes a small app, builds it with any bundler the
 * router plugin supports, describes the emitted chunks (entry, eager, lazy)
 * and runs the output (SSR in a child Node process, client in Chromium).
 * Production client builds fail on dangling names (`DanglingNameError`).
 */
import { readFileSync, rmSync } from 'node:fs'
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { SourceMap as NodeSourceMap } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { createLogger } from 'vite'
import { TestRunner, vi } from 'vitest'
import { createAppDirectory, linkDirectory } from './app-directory'
import { capturePrinted, openDiagnosticChannel } from './diagnostic-channel'
import { runDirectoryVariable } from './run-directory'
import {
  SettleTimeout,
  runNodeProgram,
  runNodeStep,
  settleTimeoutIn,
} from './run-node'
import { savingDirectory } from './save-file'
import { emittedSourcePath } from './source-maps'
import type { AddressInfo } from 'node:net'
import type { BrowserPage } from './browser'
import type { ChannelDiagnostic, DiagnosticChannel } from './diagnostic-channel'
import type { DiagnosticSource, Severity } from './diagnostics'
import type { ModuleNames } from './free-names'
import type { Rspack } from '@rsbuild/core'
import type { Logger } from 'vite'

export type Bundler = 'vite' | 'rspack' | 'webpack' | 'esbuild'

/** Every bundler the router plugin has an adapter for. */
export const bundlers: ReadonlyArray<Bundler> = [
  'vite',
  'rspack',
  'webpack',
  'esbuild',
]

export type BuildEnv = 'client' | 'ssr'

export type BuildMode = 'production' | 'development'

/**
 * Where a marker occurs in the output: only in chunks the entry loads
 * eagerly, only in chunks loaded on demand, in both (duplicated code), or
 * nowhere (dropped).
 */
export type Placement = 'eager' | 'lazy' | 'eager+lazy' | 'nowhere'

export interface Chunk {
  /** Path relative to the output directory. */
  fileName: string
  code: string
  isEntry: boolean
  /**
   * Chunks loaded with this one: its static imports (webpack and Rspack:
   * the other chunks of its chunk group).
   */
  imports: Array<string>
  /** Source map of the chunk (`sourcemap` builds only). */
  map?: SourceMap
}

export interface SourceMap {
  version: number
  sources: Array<string>
  sourcesContent?: Array<string | null>
  names: Array<string>
  mappings: string
}

export interface AppOptions {
  /** Directory the temp app stands in for: its bare imports resolve as from there. */
  dir: string
  /** The directory the app is created in (a test's `appRoot`); default: the run's shared directory of `dir`. */
  parent?: string
  /** The test's signal: an aborted start stops at its next step and closes what it started. */
  signal?: AbortSignal
  /** App files by path relative to the app root (bytes for a binary file). */
  files: Record<string, string | Uint8Array>
  /** The app's `package.json` (default: no `sideEffects`); `null` writes none. */
  packageJson?: Record<string, unknown> | null
  /** Shorthand for `packageJson.sideEffects`. */
  sideEffects?: boolean | Array<string>
  /**
   * Symbolic links by path relative to the app root, each pointing to a path
   * relative to the app root (e.g. a route file linked from elsewhere) or to
   * an absolute path (e.g. a workspace package linked into `node_modules`).
   */
  symlinks?: Record<string, string>
  prefix?: string
}

export interface AppInfo {
  root: string
}

export interface BundleTarget {
  bundler: Bundler
  /** Default `production`. */
  mode?: BuildMode
  /**
   * `ssr` (default) targets Node with React externalised; `client` targets
   * the browser with everything bundled.
   */
  env?: BuildEnv
  /**
   * Default `mode === 'production'`, except Vite SSR builds. webpack and
   * Rspack drop unused code inside a kept module only when minifying.
   */
  minify?: boolean
  /** Output directory relative to the app root (default `dist`). */
  outDir?: string
  /** `NODE_ENV` of the build process (default: the mode; `null` unsets it). */
  nodeEnv?: string | null
  /** Emits a source map for each chunk (`Chunk.map`). Default `false`. */
  sourcemap?: boolean
  /** Creates the plugin (a Vite plugin array for Vite) of this build. */
  plugin?: (app: AppInfo) => unknown
  /**
   * webpack and Rspack: module rules that compile the app's TypeScript and
   * JSX instead of the harness's (e.g. `babel-loader` with a framework's JSX
   * preset). Each rule gets `include: <app root>` unless it sets `include`
   * or `exclude`.
   */
  sourceRules?: Array<Record<string, unknown>>
  /**
   * webpack and Rspack: export conditions resolved before the bundler's
   * defaults (e.g. `solid`, for packages that ship JSX source).
   */
  conditions?: Array<string>
  /**
   * webpack and Rspack: build in watch mode with a memory cache, then write
   * these files (by path relative to the app root) and describe the output
   * of the cached rebuild they cause, as a dev or `--watch` build would emit
   * after an edit.
   */
  rebuildAfter?: Record<string, string>
  /**
   * webpack and Rspack: adjusts the bundler's configuration the harness
   * built before the compiler is created (e.g. a persistent `cache`), as an
   * app's own configuration file would set it.
   */
  configure?: (options: Record<string, unknown>) => void
}

export interface RunResult {
  /** JSON value the script returned. */
  result: unknown
  /** Console output of the run (all levels, formatted). */
  logs: Array<string>
  /** `document.body.innerHTML` after the script (client builds only). */
  html?: string
}

export interface BuildResult {
  env: BuildEnv
  root: string
  outDir: string
  chunks: Array<Chunk>
  entry: Chunk
  /** Chunks loaded only on demand. */
  lazy: Array<string>
  /** What the bundler and its plugins reported (warnings, errors logged without failing). */
  warnings: Array<ChannelDiagnostic>
  /** What the build printed as a warning or an error (`console.*`, the process streams). */
  consoleMessages: Array<ChannelDiagnostic>
  /** Chunks whose code contains `marker`, split into eager and lazy. */
  locate: (marker: string | RegExp) => {
    eager: Array<string>
    lazy: Array<string>
  }
  where: (marker: string | RegExp) => Placement
  /**
   * Loads the entry and returns the JSON value `script` (an async function
   * body, the entry's exports as `entry`) returns: SSR in a child Node
   * process, client in a Chromium page at `/` with a `<div id="root">`.
   */
  run: (script?: string) => Promise<RunResult>
  /** Removes the app directory. */
  dispose: () => Promise<void>
}

/** A production client build emitted code that reads names nothing declares (`names`, by chunk). */
export class DanglingNameError extends Error {
  constructor(
    readonly bundler: Bundler,
    readonly names: Record<string, Array<string>>,
  ) {
    super(
      `${bundler}: the production client build reads names that are never declared or imported:\n${Object.entries(
        names,
      )
        .map(([fileName, list]) => `  ${fileName}: ${list.join(', ')}`)
        .join('\n')}`,
    )
    this.name = 'DanglingNameError'
  }
}

/** A build failed. A `SettleTimeout` is thrown as it is, not as a failed build. */
export class BuildError extends Error {
  constructor(
    readonly bundler: Bundler,
    readonly errors: Array<string>,
    readonly warnings: Array<ChannelDiagnostic>,
    readonly consoleMessages: Array<ChannelDiagnostic> = [],
  ) {
    super(`${bundler} build failed:\n${errors.join('\n')}`)
    this.name = 'BuildError'
  }
}

export interface App {
  root: string
  /** Builds the app; builds of one app need distinct `outDir`s. */
  bundle: (target: BundleTarget) => Promise<BuildResult>
  dispose: () => Promise<void>
}

export type BundleOptions = AppOptions & Omit<BundleTarget, 'plugin'>

/** Creates the plugin of each bundler a test builds with. */
export type BundlerPlugins = Partial<Record<Bundler, (app: AppInfo) => unknown>>

const harnessDir = path.dirname(fileURLToPath(import.meta.url))
/**
 * The harness's webpack loader of an app's TypeScript and JSX (webpack has
 * no transform of its own): Vite's Oxc transformer, React's automatic
 * runtime. Options: `{ development: boolean }`.
 */
export const oxcLoader = path.join(harnessDir, 'build-harness-oxc-loader.mjs')

const defaultPackageJson = { name: 'app', private: true, type: 'module' }

/** Bare imports kept external in SSR builds (resolved by Node at run time). */
const ssrExternal = /^(react|react-dom)(\/.*)?$/

/**
 * The apps of this process in the shared directories not disposed of yet;
 * the rest goes with the process or the run's teardown (`./app-directory`).
 */
const liveApps = new Set<string>()
if (process.env[runDirectoryVariable] === undefined) {
  process.once('exit', () => {
    for (const root of liveApps) {
      rmSync(root, { recursive: true, force: true })
      rmSync(savingDirectory(root), { recursive: true, force: true })
    }
  })
}

/** Writes an app to a temp directory that stands in for `options.dir`; `dispose()` removes it. */
export async function createApp(options: AppOptions): Promise<App> {
  const root = await createAppDirectory(
    options.dir,
    options.prefix ?? '.build-harness-',
    options.parent,
  )
  if (options.parent === undefined) {
    liveApps.add(root)
  }
  const dispose = async () => {
    liveApps.delete(root)
    await rm(root, { recursive: true, force: true })
    await rm(savingDirectory(root), { recursive: true, force: true })
  }
  try {
    const packageJson =
      options.packageJson === null
        ? null
        : {
            ...(options.packageJson ?? defaultPackageJson),
            ...(options.sideEffects !== undefined && {
              sideEffects: options.sideEffects,
            }),
          }
    const files = {
      ...(packageJson && { 'package.json': JSON.stringify(packageJson) }),
      ...options.files,
    }
    for (const [file, code] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true })
      await writeFile(path.join(root, file), code)
    }
    for (const [link, target] of Object.entries(options.symlinks ?? {})) {
      await mkdir(path.dirname(path.join(root, link)), { recursive: true })
      const absolute = path.resolve(root, target)
      await ((await stat(absolute)).isDirectory() ? linkDirectory : symlink)(
        absolute,
        path.join(root, link),
      )
    }
    options.signal?.throwIfAborted()
  } catch (error) {
    await dispose()
    throw error
  }
  return {
    root,
    bundle: (target) => bundle(root, dispose, target),
    dispose,
  }
}

/**
 * Builds a one-off app with the plugin `plugins` gives for the bundler, and
 * describes the output.
 */
export async function bundleApp(
  options: BundleOptions & { plugins?: BundlerPlugins },
): Promise<BuildResult> {
  const {
    dir,
    parent,
    signal,
    files,
    packageJson,
    sideEffects,
    symlinks,
    prefix,
    plugins,
    ...target
  } = options
  const app = await createApp({
    dir,
    parent,
    signal,
    files,
    packageJson,
    sideEffects,
    symlinks,
    prefix: prefix ?? `.build-harness-${target.bundler}-`,
  })
  try {
    return await app.bundle({ ...target, plugin: plugins?.[target.bundler] })
  } catch (error) {
    await app.dispose()
    throw error
  }
}

interface BundlerConfig {
  root: string
  outDir: string
  entry: string
  mode: BuildMode
  env: BuildEnv
  minify: boolean
  sourcemap: boolean
  plugin: (() => unknown) | undefined
  sourceRules: Array<Record<string, unknown>> | undefined
  conditions: Array<string>
  rebuildAfter: Record<string, string> | undefined
  configure: ((options: Record<string, unknown>) => void) | undefined
  parsedModules: ParsedModules | undefined
}

/** An emitted chunk, as a bundler reports it. */
export interface EmittedChunk {
  /** Path relative to the output directory. */
  fileName: string
  isEntry: boolean
  /** Chunks loaded with this one (see `Chunk.imports`). */
  imports: Array<string>
}

async function bundle(
  root: string,
  dispose: () => Promise<void>,
  target: BundleTarget,
): Promise<BuildResult> {
  const { bundler, mode = 'production', env = 'ssr', plugin } = target
  const config: BundlerConfig = {
    root,
    outDir: path.join(root, target.outDir ?? 'dist'),
    entry: path.join(root, 'entry.ts'),
    mode,
    env,
    // `vite build --ssr` does not minify
    minify:
      target.minify ??
      (mode === 'production' && !(bundler === 'vite' && env === 'ssr')),
    sourcemap: target.sourcemap ?? false,
    plugin: plugin && (() => plugin({ root })),
    sourceRules: target.sourceRules,
    conditions: target.conditions ?? [],
    rebuildAfter: target.rebuildAfter,
    configure: target.configure,
    parsedModules:
      bundler !== 'esbuild' && env === 'client' && mode === 'production'
        ? parsedModules()
        : undefined,
  }
  if (config.rebuildAfter && bundler !== 'webpack' && bundler !== 'rspack') {
    throw new Error(`rebuildAfter: not supported for ${bundler}`)
  }
  if (config.configure && bundler !== 'webpack' && bundler !== 'rspack') {
    throw new Error(`configure: not supported for ${bundler}`)
  }
  const warnings: Array<ChannelDiagnostic> = []
  const consoleMessages: Array<ChannelDiagnostic> = []
  const output = await withBuildEnvironment(
    target.nodeEnv === undefined ? mode : target.nodeEnv,
    consoleMessages,
    () => builders[bundler](config, warnings),
  )
  return describeBuild({
    bundler,
    env,
    mode,
    root,
    outDir: config.outDir,
    chunks: output,
    sourcemap: config.sourcemap,
    parsedModules: config.parsedModules,
    warnings,
    consoleMessages,
    dispose,
  })
}

const builders: Record<
  Bundler,
  (
    config: BundlerConfig,
    warnings: Array<ChannelDiagnostic>,
  ) => Promise<Array<EmittedChunk>>
> = {
  vite: buildWithVite,
  rspack: (config, warnings) => buildWithWebpackApi('rspack', config, warnings),
  webpack: (config, warnings) =>
    buildWithWebpackApi('webpack', config, warnings),
  esbuild: buildWithEsbuild,
}

async function buildWithVite(
  config: BundlerConfig,
  warnings: Array<ChannelDiagnostic>,
): Promise<Array<EmittedChunk>> {
  const { build: viteBuild } = await import('vite')
  const errors: Array<string> = []
  const hooks = new Set<Promise<void>>()
  let result
  try {
    result = await viteBuild({
      root: config.root,
      configFile: false,
      envDir: false,
      publicDir: false,
      mode: config.mode,
      logLevel: 'warn',
      customLogger: viteBuildLogger(
        (message) =>
          warnings.push(...bundlerReports([message], 'warning', 'vite')),
        (message) => errors.push(stripAnsi(message)),
      ),
      plugins: [
        ...(config.plugin
          ? [trackingHooks(config.plugin(), hooks) as never]
          : []),
        // The evidence of the dangling-name check (`checkDanglingNames`)
        ...(config.parsedModules
          ? [recordViteModules(config.parsedModules) as never]
          : []),
      ],
      build: {
        ssr: config.env === 'ssr' ? config.entry : false,
        outDir: config.outDir,
        emptyOutDir: true,
        minify: config.minify,
        sourcemap: config.sourcemap,
        target: 'esnext',
        modulePreload: { polyfill: false },
        rollupOptions: {
          // Keep the entry's exports in client builds too, for `run()`
          ...(config.env === 'client' && {
            input: config.entry,
            preserveEntrySignatures: 'exports-only',
          }),
          onwarn(warning, warn) {
            // Vite silences these for node_modules; the workspace packages are linked
            if (
              warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
              warning.id !== undefined &&
              path.isAbsolute(warning.id) &&
              !warning.id.startsWith(config.root)
            ) {
              return
            }
            warn(warning)
          },
          output: {
            entryFileNames: 'entry.mjs',
            chunkFileNames: '[name].mjs',
          },
        },
      },
    })
  } catch (error) {
    await settled(hooks)
    throw (
      settleTimeoutIn(error) ??
      new BuildError('vite', [...errors, errorMessage(error)], warnings)
    )
  }
  await settled(hooks)
  // Errors logged by a build that did not fail are reports too
  warnings.push(...bundlerReports(errors, 'error', 'vite'))
  const chunks: Array<EmittedChunk> = []
  for (const output of Array.isArray(result) ? result : [result]) {
    if (!('output' in output)) {
      throw new Error('Unexpected watcher from vite build')
    }
    chunks.push(...chunksOfBundle(output.output))
  }
  return chunks
}

/**
 * A Vite build's logger: Vite's own (`warnOnce` reports a message once),
 * printing its warnings to `warn` and its errors, but for the failure's
 * summary line, to `error`.
 */
export function viteBuildLogger(
  warn: (message: string) => void,
  error: (message: string) => void,
): Logger {
  return createLogger('warn', {
    allowClearScreen: false,
    console: {
      log: () => {},
      warn: (message: unknown) => warn(String(message)),
      error: (message: unknown) => {
        if (!/Build failed in/.test(String(message))) {
          error(String(message))
        }
      },
    } as unknown as Console,
  })
}

/**
 * The plugin option of a Vite build, recording each hook's promise: a build
 * that fails in one `configResolved` rejects while the others still run (the
 * route generator then writes after `dispose()`). A build is over once every
 * hook settled.
 */
function trackingHooks(option: unknown, hooks: Set<Promise<void>>): unknown {
  if (Array.isArray(option)) {
    return option.map((item) => trackingHooks(item, hooks))
  }
  if (isPromiseLike(option)) {
    return Promise.resolve(option).then((item) => trackingHooks(item, hooks))
  }
  // Plain plugin objects only (Rolldown's builtin plugins are instances)
  if (
    typeof option !== 'object' ||
    option === null ||
    Object.getPrototypeOf(option) !== Object.prototype
  ) {
    return option
  }
  const track = (hook: (...args: Array<unknown>) => unknown) =>
    function (this: unknown, ...args: Array<unknown>) {
      const result = hook.apply(this, args)
      if (isPromiseLike(result)) {
        // (its settling only: the hooks' results are not kept)
        const settling: Promise<void> = Promise.resolve(result).then(
          () => void hooks.delete(settling),
          () => void hooks.delete(settling),
        )
        hooks.add(settling)
      }
      return result
    }
  const plugin: Record<string, unknown> = { ...option }
  for (const [key, value] of Object.entries(plugin)) {
    if (typeof value === 'function') {
      plugin[key] = track(value as never)
    } else if (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as { handler?: unknown }).handler === 'function'
    ) {
      const { handler } = value as { handler: never }
      plugin[key] = { ...value, handler: track(handler) }
    }
  }
  return plugin
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  )
}

/** Waits until every hook in `hooks` settled, including ones started meanwhile. */
async function settled(hooks: Set<Promise<void>>) {
  while (hooks.size > 0) {
    await Promise.all(hooks)
  }
}

/** The chunks of a Vite (Rolldown) bundle: its output items. */
export function chunksOfBundle(
  items: Iterable<
    | {
        type: 'chunk'
        fileName: string
        isEntry: boolean
        imports: Array<string>
      }
    | { type: 'asset' }
  >,
): Array<EmittedChunk> {
  const chunks: Array<EmittedChunk> = []
  for (const item of items) {
    if (item.type === 'chunk') {
      chunks.push({
        fileName: item.fileName,
        isEntry: item.isEntry,
        imports: item.imports,
      })
    }
  }
  return chunks
}

async function buildWithWebpackApi(
  bundler: 'webpack' | 'rspack',
  config: BundlerConfig,
  warnings: Array<ChannelDiagnostic>,
): Promise<Array<EmittedChunk>> {
  const ssr = config.env === 'ssr'
  const development = config.mode === 'development'
  // TypeScript and JSX of the app's own files: Rspack's built-in SWC
  // loader; webpack has none, so a small Oxc loader.
  const sourceRules = config.sourceRules
    ? config.sourceRules.map((rule) =>
        'include' in rule || 'exclude' in rule
          ? rule
          : { include: config.root, ...rule },
      )
    : bundler === 'rspack'
      ? (['ts', 'tsx', 'jsx'] as const).map((lang) => ({
          test: { ts: /\.[cm]?ts$/, tsx: /\.tsx$/, jsx: /\.[cm]?jsx$/ }[lang],
          include: config.root,
          loader: 'builtin:swc-loader',
          options: swcOptions(development, lang),
          type: 'javascript/auto',
        }))
      : [
          {
            test: /\.[cm]?(tsx?|jsx)$/,
            include: config.root,
            loader: oxcLoader,
            options: { development },
          },
        ]
  const options = {
    mode: config.mode,
    context: config.root,
    entry: { entry: config.entry },
    target: ssr ? 'node' : 'web',
    devtool: config.sourcemap ? 'source-map' : false,
    output: {
      path: config.outDir,
      filename: '[name].mjs',
      chunkFilename: '[id].mjs',
      module: true,
      chunkFormat: 'module',
      chunkLoading: 'import',
      library: { type: 'module' },
      publicPath: 'auto',
      clean: true,
    },
    experiments: { outputModule: true },
    resolve: {
      extensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
      ...(config.conditions.length && {
        conditionNames: [...config.conditions, '...'],
      }),
    },
    module: {
      rules: [
        ...sourceRules,
        // Extensionless relative imports, as in the other bundlers
        { test: /\.[cm]?[jt]sx?$/, resolve: { fullySpecified: false } },
      ],
    },
    externalsType: 'node-commonjs',
    externals: ssr
      ? [
          (
            { request }: { request?: string },
            callback: (error?: Error | null, result?: string) => void,
          ) =>
            request && ssrExternal.test(request)
              ? callback(null, request)
              : callback(),
        ]
      : [],
    optimization: {
      minimize: config.minify,
      // The entry chunk carries the runtime; no vendor chunks
      splitChunks: { chunks: 'async' },
    },
    performance: { hints: false },
    infrastructureLogging: { level: 'none' },
    plugins: [
      ...(config.plugin ? [config.plugin()] : []),
      ...(config.parsedModules
        ? [recordParsedModules(config.parsedModules)]
        : []),
    ],
  }
  config.configure?.(options)

  const json = config.rebuildAfter
    ? await watchAndRebuild(
        bundler,
        await createCompiler(bundler, {
          ...options,
          cache: bundler === 'rspack' ? true : { type: 'memory' },
        }),
        config.root,
        config.rebuildAfter,
        warnings,
      )
    : await createCompiler(bundler, options).then(
        (compiler) =>
          new Promise<StatsJson>((resolve, reject) => {
            compiler.run((reported, result) => {
              compiler.close(() => {
                const error = buildFailure(reported, result)
                if (error) {
                  reject(
                    settleTimeoutIn(error) ??
                      new BuildError(bundler, [errorMessage(error)], warnings),
                  )
                } else {
                  resolve(result!.toJson(statsOptions))
                }
              })
            })
          }),
      )

  warnings.push(...statsDiagnostics(json.warnings, 'warning'))
  if (json.errors?.length) {
    throw new BuildError(bundler, statsMessages(json.errors), warnings)
  }
  return chunksOfStats(json, { entry: 'entry', extension: '.mjs' })
}

/** A webpack or Rspack compiler of `options`. */
async function createCompiler(
  bundler: 'webpack' | 'rspack',
  options: Record<string, unknown>,
): Promise<WebpackCompiler> {
  if (bundler === 'rspack') {
    return (await import('@rsbuild/core')).rspack(
      options as unknown as Rspack.Configuration,
    ) as unknown as WebpackCompiler
  }
  return (await import('webpack')).default(
    options as never,
  ) as unknown as WebpackCompiler
}

/**
 * Builds in watch mode, writes `files` after the first build, and describes
 * the first build started with every written file among its changes
 * (`compiler.modifiedFiles`); `SettleTimeout` after 30 s.
 */
async function watchAndRebuild(
  bundler: 'webpack' | 'rspack',
  compiler: WebpackCompiler,
  root: string,
  files: Record<string, string>,
  warnings: Array<ChannelDiagnostic>,
): Promise<StatsJson> {
  const timeout = 30_000
  type Build = { error: Error | null; json?: StatsJson }
  /** The written files no build started with yet (each by its path and real path). */
  let unseen: Array<Array<string>> | undefined
  let outcome: Build | undefined
  let reported = false
  let wake = () => {}
  await predateFiles(root)
  compiler.hooks.watchRun.tap('compiler-test-utils', () => {
    const changed = compiler.modifiedFiles ?? new Set<string>()
    unseen = unseen?.filter((names) => !names.some((n) => changed.has(n)))
  })
  const watching = compiler.watch({ aggregateTimeout: 50 }, (error, stats) => {
    reported = true
    if (unseen?.length === 0) {
      outcome ??= {
        error: buildFailure(error, stats),
        json: stats?.toJson(statsOptions),
      }
    }
    wake()
  })
  const deadline = Date.now() + timeout
  const until = async (done: () => boolean, what: string) => {
    while (!done()) {
      if (Date.now() > deadline) {
        throw new SettleTimeout(
          `${bundler} watch build: ${what} within ${timeout} ms`,
        )
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, deadline - Date.now() + 1)
        wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
  }
  try {
    await until(() => reported, 'no build ended')
    // (armed before the first write: a build can start between two writes)
    const written: Array<Array<string>> = []
    for (const file of Object.keys(files)) {
      const filePath = path.join(root, file)
      written.push([
        filePath,
        path.join(
          await realpath(path.dirname(filePath)),
          path.basename(filePath),
        ),
      ])
    }
    unseen = written
    for (const [file, code] of Object.entries(files)) {
      await writeFile(path.join(root, file), code)
    }
    await until(
      () => outcome !== undefined,
      `no build took the edit of ${Object.keys(files).join(', ')}`,
    )
  } finally {
    await new Promise<void>((resolve) => watching.close(() => resolve()))
  }
  if (outcome!.error) {
    throw (
      settleTimeoutIn(outcome!.error) ??
      new BuildError(bundler, [errorMessage(outcome!.error)], warnings)
    )
  }
  return outcome!.json!
}

/**
 * Dates the app's files (but `node_modules`) back past watchpack's 2 s
 * accuracy before the first watch build or dev server compile: otherwise the
 * watcher's first scan reports them changed and the bundler builds again by
 * itself. A scan that lands after the edit is
 * written takes the edit into that build, which can start before the edit
 * is looked for, and the edit's own event (the same time) is then ignored:
 * no later build takes it.
 */
export async function predateFiles(root: string): Promise<void> {
  const past = new Date(Date.now() - 10_000)
  for (const entry of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    const dir = path.relative(root, entry.parentPath)
    if (
      entry.isFile() &&
      !dir.split(path.sep).some((part) => part === 'node_modules')
    ) {
      await utimes(path.join(entry.parentPath, entry.name), past, past)
    }
  }
}

/** The `toJson` options of the stats `chunksOfStats` reads. */
export const statsOptions = {
  all: false,
  ids: true,
  chunks: true,
  chunkRelations: true,
  entrypoints: true,
  errors: true,
  warnings: true,
} as const

/**
 * The chunks of a webpack or Rspack compilation, by the files written (a
 * name's query, `lazy.js?v=…`, is not part of it); the `entry` entrypoint's
 * are eager.
 */
export function chunksOfStats(
  json: StatsJson,
  options: { entry: string; extension: string },
): Array<EmittedChunk> {
  const filesById = new Map<string | number, Array<string>>()
  for (const chunk of json.chunks ?? []) {
    filesById.set(
      chunk.id!,
      (chunk.files ?? [])
        .map((file) => file.split('?')[0]!)
        .filter((file) => file.endsWith(options.extension)),
    )
  }
  const filesOf = (ids: Iterable<string | number> | undefined) =>
    [...(ids ?? [])].flatMap((id) => filesById.get(id) ?? [])
  const entryChunkIds = new Set(json.entrypoints?.[options.entry]?.chunks ?? [])
  const raw: Array<EmittedChunk> = []
  for (const chunk of json.chunks ?? []) {
    const initial = entryChunkIds.has(chunk.id!)
    const loadedWith = initial
      ? filesOf(entryChunkIds)
      : filesOf(chunk.siblings)
    for (const fileName of filesById.get(chunk.id!) ?? []) {
      raw.push({
        fileName,
        isEntry: initial && chunk.entry === true,
        imports: loadedWith.filter((file) => file !== fileName),
      })
    }
  }
  return raw
}

async function buildWithEsbuild(
  config: BundlerConfig,
  warnings: Array<ChannelDiagnostic>,
): Promise<Array<EmittedChunk>> {
  const esbuild = await import('esbuild')
  const ssr = config.env === 'ssr'
  let result
  try {
    result = await esbuild.build({
      absWorkingDir: config.root,
      entryPoints: { entry: config.entry },
      outdir: config.outDir,
      bundle: true,
      splitting: true,
      format: 'esm',
      platform: ssr ? 'node' : 'browser',
      target: 'esnext',
      outExtension: { '.js': '.mjs' },
      chunkNames: '[name]-[hash]',
      jsx: 'automatic',
      jsxDev: config.mode === 'development',
      jsxImportSource: 'react',
      minify: config.minify,
      sourcemap: config.sourcemap,
      metafile: true,
      logLevel: 'silent',
      define: ssr
        ? {}
        : { 'process.env.NODE_ENV': JSON.stringify(config.mode) },
      external: ssr ? ['react', 'react/*', 'react-dom', 'react-dom/*'] : [],
      // Bundled CommonJS dependencies require the external React
      banner: ssr
        ? {
            js: `import { createRequire as __createRequire } from 'node:module'
const require = __createRequire(import.meta.url)`,
          }
        : {},
      plugins: config.plugin ? [config.plugin() as never] : [],
    })
  } catch (error) {
    const failure = error as {
      errors?: Array<EsbuildMessage>
      warnings?: Array<EsbuildMessage>
    }
    warnings.push(
      ...bundlerReports((failure.warnings ?? []).map(esbuildText), 'warning'),
    )
    throw (
      settleTimeoutIn(error) ??
      new BuildError(
        'esbuild',
        failure.errors?.map(esbuildText) ?? [errorMessage(error)],
        warnings,
      )
    )
  }
  warnings.push(...bundlerReports(result.warnings.map(esbuildText), 'warning'))
  const entryPoint = path.relative(config.root, config.entry)
  const relative = (file: string) =>
    path.relative(config.outDir, path.join(config.root, file))
  return Object.entries(result.metafile?.outputs ?? {})
    .filter(([file]) => file.endsWith('.mjs'))
    .map(([file, output]) => ({
      fileName: relative(file),
      // Dynamically imported modules are entry points too
      isEntry: output.entryPoint === entryPoint,
      imports: output.imports
        .filter((item) => !item.external && item.kind === 'import-statement')
        .map((item) => relative(item.path)),
    }))
}

/** Error or warning messages of a compilation's stats. */
export function statsMessages(
  items:
    | Array<{ message: string; moduleName?: string; loc?: string }>
    | undefined,
): Array<string> {
  return (items ?? []).map(statsMessage)
}

export function statsDiagnostics(
  items:
    | Array<{ message: string; moduleName?: string; loc?: string }>
    | undefined,
  severity: Severity,
): Array<ChannelDiagnostic> {
  return (items ?? []).map((item) => ({
    severity,
    text: statsMessage(item),
    raw: item,
    source: 'bundler',
  }))
}

export function bundlerReports(
  texts: Array<string>,
  severity: Severity,
  source: DiagnosticSource = 'bundler',
): Array<ChannelDiagnostic> {
  return texts.map((text) => ({
    severity,
    text: stripAnsi(text),
    raw: text,
    source,
  }))
}

export interface DescribeBuildInput {
  bundler: Bundler
  env: BuildEnv
  mode: BuildMode
  /** Whether the chunks are ES modules (default `true`); a classic entry loads with its group's `<script>` tags. */
  esModules?: boolean
  /** App root on disk. */
  root: string
  /** Absolute output directory the chunk file names are relative to. */
  outDir: string
  chunks: Array<EmittedChunk>
  /** Reads each chunk's `<file>.map`, where one was emitted. */
  sourcemap?: boolean
  /** webpack and Rspack: the modules of the output (`recordParsedModules`), for `checkDanglingNames`. */
  parsedModules?: ParsedModules
  warnings: Array<ChannelDiagnostic>
  consoleMessages: Array<ChannelDiagnostic>
  dispose: () => Promise<void>
  /**
   * For an entry that exports nothing (an application entry): the global
   * its module assigns the exports `run()` gives the script as `entry` to.
   */
  entryGlobal?: string
}

/** A chunk's source map, or `undefined` when none was emitted (whether one is required is the test's question). */
async function readSourceMap(file: string): Promise<SourceMap | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined
    }
    throw error
  }
  return JSON.parse(text) as SourceMap
}

/** Describes what a build emitted and how to run it, also for a build the harness did not run. */
export async function describeBuild(
  input: DescribeBuildInput,
): Promise<BuildResult> {
  const { bundler } = input
  const emitted = new Set(input.chunks.map((raw) => raw.fileName))
  const chunks: Array<Chunk> = []
  for (const raw of input.chunks) {
    const file = path.join(input.outDir, raw.fileName)
    const map = input.sourcemap ? await readSourceMap(`${file}.map`) : undefined
    chunks.push({
      ...raw,
      // Externals (e.g. `react` in SSR builds) are not chunks
      imports: raw.imports.filter((name) => emitted.has(name)),
      code: await readFile(file, 'utf8'),
      ...(map && { map }),
    })
  }
  if (
    input.env === 'client' &&
    input.mode === 'production' &&
    bundler !== 'esbuild'
  ) {
    try {
      await checkDanglingNames(bundler, chunks, {
        root: input.root,
        parsedModules: input.parsedModules,
      })
    } finally {
      // The recording plugin may outlive the build (Vite 8 keeps every plugin)
      input.parsedModules?.modules.clear()
      input.parsedModules?.transformed.clear()
      input.parsedModules?.rendered?.clear()
    }
  }
  const entries = chunks.filter((chunk) => chunk.isEntry)
  if (entries.length !== 1) {
    throw new Error(
      `${bundler}: expected one entry chunk, got ${entries.map((chunk) => chunk.fileName).join(', ') || 'none'}`,
    )
  }
  const entry = entries[0]!
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
  const eager = new Set<string>()
  const visit = (fileName: string) => {
    if (eager.has(fileName)) {
      return
    }
    eager.add(fileName)
    for (const imported of byName.get(fileName)?.imports ?? []) {
      visit(imported)
    }
  }
  visit(entry.fileName)

  const locate = (marker: string | RegExp) => {
    const found = chunks
      .filter((chunk) =>
        typeof marker === 'string'
          ? chunk.code.includes(marker)
          : // (`search`, unlike `test`, ignores a global RegExp's `lastIndex`)
            chunk.code.search(marker) !== -1,
      )
      .map((chunk) => chunk.fileName)
    return {
      eager: found.filter((fileName) => eager.has(fileName)),
      lazy: found.filter((fileName) => !eager.has(fileName)),
    }
  }

  return {
    env: input.env,
    root: input.root,
    outDir: input.outDir,
    chunks,
    entry,
    lazy: [...emitted].filter((fileName) => !eager.has(fileName)),
    warnings: input.warnings,
    consoleMessages: input.consoleMessages,
    locate,
    where: (marker) => {
      const found = locate(marker)
      if (found.eager.length && found.lazy.length) {
        return 'eager+lazy'
      }
      if (found.eager.length) {
        return 'eager'
      }
      return found.lazy.length ? 'lazy' : 'nowhere'
    },
    run: (script = '') =>
      input.env === 'client'
        ? runInBrowser({
            outDir: input.outDir,
            entry,
            // A classic script entry needs its group's chunks, as the HTML page loads them
            scripts: [...entry.imports, entry.fileName],
            esModules: input.esModules ?? true,
            script,
            entryGlobal: input.entryGlobal,
          })
        : runInNode({
            entryFile: path.join(input.outDir, entry.fileName),
            mode: input.mode,
            script,
            entryGlobal: input.entryGlobal,
          }),
    dispose: input.dispose,
  }
}

/**
 * Throws a `DanglingNameError` when production client chunks read a name
 * that is neither declared, imported nor a browser global (SPEC G8). Free
 * names are Yuku's (`free-names.ts`), decided per module. A free read counts
 * when a module whose code after the transforms reads it free is the app's,
 * virtual, or a dependency the build changed and whose original does not
 * read it free. It does not count when a module binds it at top level (the
 * bundler dropped the binding) or probes it with `typeof`. Without evidence,
 * every free read counts.
 */
async function checkDanglingNames(
  bundler: Exclude<Bundler, 'esbuild'>,
  chunks: Array<Chunk>,
  evidence: ModuleEvidence,
) {
  const [{ readNames }, { clientGlobals }] = await Promise.all([
    import('./free-names'),
    import('./known-globals'),
  ])
  /** The original source on disk of each module, by resource (`undefined`: no file). */
  const originals = new Map<string, Promise<string | undefined>>()
  const originalOf = (resource: string) => {
    let original = originals.get(resource)
    if (!original) {
      original = readFile(resource, 'utf8').catch(() => undefined)
      originals.set(resource, original)
    }
    return original
  }
  /** What each source reads: one read per source per build. */
  const reads = new Map<string, ModuleNames | undefined>()
  const scope: ScopeEvidence = {
    root: evidence.root,
    parsedModules: evidence.parsedModules,
    originalOf,
    readsOf: (source) => {
      if (!reads.has(source)) {
        let read: ModuleNames | undefined
        try {
          read = readNames(source)
          // A source the parser rejects (a syntax error, or nesting past its
          // depth limit, where the tree comes back empty) gives no evidence:
          // never read it as a module that reads nothing
          if (read.errors.length > 0) {
            read = undefined
          }
        } catch {
          // A source the parser rejects gives no evidence
          read = undefined
        }
        reads.set(source, read)
      }
      return reads.get(source)
    },
  }
  const dangling: Record<string, Array<string>> = {}
  /** Whether each name counts (one decision per build). */
  const decided = new Map<string, Promise<boolean>>()
  for (const chunk of chunks) {
    const names: Array<string> = []
    const read = readNames(chunk.code, undefined, { keepProbed: true })
    if (read.errors.length > 0) {
      throw new Error(`${chunk.fileName} does not parse: ${read.errors[0]}`)
    }
    for (const name of read.free) {
      if (clientGlobals.has(name)) {
        continue
      }
      let counts = decided.get(name)
      if (!counts) {
        counts = nameCounts(name, scope)
        decided.set(name, counts)
      }
      if (await counts) {
        names.push(name)
      }
    }
    if (names.length > 0) {
      dangling[chunk.fileName] = names
    }
  }
  if (Object.keys(dangling).length > 0) {
    throw new DanglingNameError(bundler, dangling)
  }
}

/** Whether a free read of `name` in a chunk is a defect (see `checkDanglingNames`). */
async function nameCounts(name: string, scope: ScopeEvidence) {
  const parsed = scope.parsedModules
  if (!parsed) {
    // No evidence of the modules
    return true
  }
  const readers: Array<string> = []
  let bound = false
  for (const resource of parsed.modules) {
    const code =
      parsed.transformed.get(resource) ?? (await scope.originalOf(resource))
    if (
      code === undefined ||
      !code.includes(name) ||
      // (the bundler deleted the module's reads of it)
      (parsed.rendered && !parsed.rendered.get(resource)?.includes(name))
    ) {
      continue
    }
    const reads = scope.readsOf(code)
    if (!reads || reads.free.has(name)) {
      readers.push(resource)
    }
    // (a `typeof` probe is a knowing read; a bundler drops only top-level bindings)
    if (reads?.probed.has(name) || reads?.topLevel.has(name)) {
      bound = true
    }
  }
  if (readers.length === 0) {
    // The bundler dropped a binding, a bundle-level hook added the read,
    // or the modules that read it probe it
    return !bound
  }
  for (const resource of readers) {
    if (await countsAsDangling(name, resource, parsed, scope)) {
      return true
    }
  }
  return false
}

interface ModuleEvidence {
  /** The build's context (the app). */
  root: string
  /** The modules of the output (`recordParsedModules`, `recordViteModules`). */
  parsedModules?: ParsedModules
}

interface ScopeEvidence extends ModuleEvidence {
  originalOf: (resource: string) => Promise<string | undefined>
  readsOf: (source: string) => ModuleNames | undefined
}

/** Whether a free read of `name` in module `resource` is a defect. */
async function countsAsDangling(
  name: string,
  resource: string,
  parsed: ParsedModules,
  scope: ScopeEvidence,
) {
  const original = await scope.originalOf(resource)
  if (original === undefined) {
    // No file: a virtual or support module
    return true
  }
  const relative = path.relative(scope.root, resource)
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    // A module of the app
    return true
  }
  const transformed = parsed.transformed.get(resource)
  if (transformed === undefined) {
    // A dependency the build did not change: out of scope
    return false
  }
  const after = scope.readsOf(transformed)
  const before = scope.readsOf(original)
  if (!after || !before) {
    return true
  }
  // Free after the transforms, and not already free in the original
  return (
    after.free.has(name) && !(before.free.has(name) && !before.bound.has(name))
  )
}

/** The modules of a build's output: the evidence `checkDanglingNames` reads. */
export interface ParsedModules {
  /** Every module of the build, by resource path (or id, without a file). */
  modules: Set<string>
  /** The code after the transforms of each module that differs from its file on disk. */
  transformed: Map<string, string>
  /** Vite (Rolldown): each module's code in the output (`OutputChunk.modules`), by id. */
  rendered?: Map<string, string>
}

interface RecordedModule {
  resource?: string
  originalSource?: () => { source: () => string | Buffer } | null | undefined
}

interface RecordingCompilation {
  hooks: {
    finishModules: {
      tap: (
        name: string,
        callback: (modules: Iterable<RecordedModule>) => void,
      ) => void
    }
  }
}

interface RecordingCompiler {
  hooks: {
    thisCompilation: {
      tap: (
        name: string,
        callback: (compilation: RecordingCompilation) => void,
      ) => void
    }
  }
}

/** Records a module's code after the transforms into `parsed`. */
function recordModule(parsed: ParsedModules, resource: string, code: string) {
  parsed.modules.add(resource)
  let original: string | undefined
  try {
    original = readFileSync(resource, 'utf8')
  } catch {
    // No file: a virtual module
  }
  if (original !== code) {
    parsed.transformed.set(resource, code)
  }
}

/** A webpack or Rspack plugin recording each module's code after its loaders (`finishModules`) into `parsed`. */
export function recordParsedModules(parsed: ParsedModules) {
  const name = 'test:record-parsed-modules'
  return {
    name,
    apply(compiler: RecordingCompiler) {
      compiler.hooks.thisCompilation.tap(name, (compilation) => {
        compilation.hooks.finishModules.tap(name, (modules) => {
          for (const module of modules) {
            const source = module.originalSource?.()?.source()
            if (module.resource && source !== undefined) {
              recordModule(parsed, module.resource, String(source))
            }
          }
        })
      })
    },
  }
}

/** A Vite plugin recording each module's code after every other transform into `parsed`. */
export function recordViteModules(
  parsed: ParsedModules,
  options: { environment?: string } = {},
) {
  return {
    name: 'test:record-vite-modules',
    // One environment's modules only, when given (e.g. `client`)
    applyToEnvironment: (environment: { name: string }) =>
      options.environment === undefined ||
      environment.name === options.environment,
    transform: {
      order: 'post' as const,
      handler(code: string, id: string) {
        // By id, query included: a split route is several modules, each virtual
        recordModule(parsed, id, code)
        return null
      },
    },
    generateBundle(
      _options: unknown,
      bundle: Record<
        string,
        { type: string; modules?: Record<string, { code: string | null }> }
      >,
    ) {
      parsed.rendered ??= new Map()
      for (const output of Object.values(bundle)) {
        for (const [id, module] of Object.entries(output.modules ?? {})) {
          parsed.rendered.set(id, module.code ?? '')
        }
      }
    },
  }
}

/** An empty `ParsedModules`, for `recordParsedModules` to fill. */
export function parsedModules(): ParsedModules {
  return { modules: new Set(), transformed: new Map() }
}

/** A position in an original source file, according to a source map. */
export interface OriginalFrame {
  /** Relative to the app root, without a virtual id's query. */
  file: string
  /** 1-based. */
  line: number
  /** 1-based. */
  column: number
  /** The text the map holds for the source (`sourcesContent`), if any. */
  text?: string
}

/**
 * Where the innermost frame of `stack` in a chunk of `build` comes from,
 * per the chunk's source map (`sourcemap` builds); `undefined` if unmapped.
 */
export function originalFrameOf(
  build: Pick<BuildResult, 'root' | 'outDir' | 'chunks'>,
  stack: string,
): OriginalFrame | undefined {
  for (const [, location, line, column] of stack.matchAll(
    /((?:file:\/\/|https?:\/\/[^/\s()]+)?\/[^\s()]+?):(\d+):(\d+)/g,
  )) {
    // A client run serves the output directory at the page's origin.
    const file = location!.startsWith('file:')
      ? fileURLToPath(location!)
      : /^https?:/.test(location!)
        ? path.join(
            build.outDir,
            decodeURIComponent(new URL(location!).pathname),
          )
        : location!
    const chunk = build.chunks.find(
      (candidate) => path.join(build.outDir, candidate.fileName) === file,
    )
    if (!chunk) {
      continue
    }
    if (!chunk.map) {
      throw new Error(
        `${chunk.fileName} has no source map (build with sourcemap)`,
      )
    }
    const map = chunk.map as {
      sources: Array<string>
      sourcesContent?: Array<string | null>
    }
    const origin = new NodeSourceMap(
      map as ConstructorParameters<typeof NodeSourceMap>[0],
    ).findOrigin(Number(line), Number(column))
    if (!('fileName' in origin)) {
      return undefined
    }
    const text =
      map.sourcesContent?.[map.sources.indexOf(origin.fileName)] ?? undefined
    const absolute = emittedSourcePath(
      origin.fileName,
      file,
      build.root,
    ).split('?')[0]!
    return {
      file: path.relative(build.root, absolute),
      line: origin.lineNumber,
      column: origin.columnNumber,
      ...(text != null && { text }),
    }
  }
  return undefined
}

/** Runs a server (SSR) entry in a child Node process. */
async function runInNode(input: {
  entryFile: string
  mode: BuildMode
  script: string
  entryGlobal?: string
}): Promise<RunResult> {
  const program = `import { format } from 'node:util'
const logs = []
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  console[level] = (...args) => { logs.push(format(...args)) }
}
${runNodeStep('importing the entry')}const entryModule = await import(${JSON.stringify(pathToFileURL(input.entryFile).href)})
const entry = ${input.entryGlobal ? `globalThis[${JSON.stringify(input.entryGlobal)}]` : 'entryModule'}
${runNodeStep('running the script')}const result = await (async () => { ${input.script} })()
${runNodeStep('writing the result')}process.stdout.write(JSON.stringify({ result, logs }), () => process.exit(0))
`
  try {
    // In a child process that never outlives the test worker (run-node.ts)
    const { stdout } = await runNodeProgram(program, {
      cwd: path.dirname(input.entryFile),
      env: { ...process.env, NODE_ENV: input.mode },
    })
    return JSON.parse(stdout) as RunResult
  } catch (error) {
    const failure = error as { stderr?: string }
    // (the reason first: a timeout's names the step the program was in,
    // and a program that printed warnings has stderr too)
    throw new Error(
      `Running ${input.entryFile} failed: ${errorMessage(error)}${failure.stderr ? `\n${failure.stderr}` : ''}`,
    )
  }
}

/** The page a client run starts from (`/`), before the entry loads. */
const harnessPage =
  '<!doctype html><html><head></head><body><div id="root"></div></body></html>'

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
}

/**
 * Serves a build's output directory over HTTP on a free local port, at the
 * root of the origin (the bundlers' default public path), and the harness
 * page at `/`.
 */
async function serveOutput(directory: string) {
  const outDir = path.resolve(directory)
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(
      new URL(request.url ?? '/', 'http://localhost').pathname,
    )
    if (pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end(harnessPage)
      return
    }
    const file = path.join(outDir, pathname)
    if (!file.startsWith(outDir + path.sep)) {
      response.writeHead(403).end()
      return
    }
    readFile(file).then(
      (body) => {
        response.writeHead(200, {
          'content-type':
            contentTypes[path.extname(file)] ?? 'application/octet-stream',
        })
        response.end(body)
      },
      () => {
        response.writeHead(404).end()
      },
    )
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

/** Runs a client entry in a Chromium page serving the output directory; uncaught page errors fail the run. */
async function runInBrowser(input: {
  outDir: string
  entry: Chunk
  scripts: Array<string>
  esModules: boolean
  script: string
  entryGlobal?: string
}): Promise<RunResult> {
  const { openPage } = await import('./browser')
  const server = await serveOutput(input.outDir)
  const urlOf = (fileName: string) =>
    new URL(fileName.split(path.sep).join('/'), server.url).href
  let page: BrowserPage | undefined
  try {
    page = await openPage(server.url)
    const logs: Array<string> = []
    const uncaught: Array<string> = []
    page.page.on('console', (message) => {
      logs.push(message.text())
    })
    page.page.on('pageerror', (error) => {
      uncaught.push(error.stack ?? error.message)
    })
    const load = input.esModules
      ? `const entryModule = await import(${JSON.stringify(urlOf(input.entry.fileName))})`
      : `for (const src of ${JSON.stringify(input.scripts.map(urlOf))}) {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.onload = resolve
    script.onerror = () => reject(new Error('could not load ' + src))
    document.head.append(script)
  })
}
const entryModule = undefined`
    let outcome: string
    try {
      outcome = await page.page.evaluate(`(async () => {
${load}
const entry = ${input.entryGlobal ? `globalThis[${JSON.stringify(input.entryGlobal)}]` : 'entryModule'}
const result = await (async () => { ${input.script} })()
return JSON.stringify({ result, html: document.body.innerHTML })
})()`)
    } catch (error) {
      throw new Error(
        `Running ${input.entry.fileName} in Chromium failed:\n${[errorMessage(error), ...uncaught].join('\n')}`,
      )
    }
    if (uncaught.length > 0) {
      throw new Error(
        `Running ${input.entry.fileName} in Chromium threw errors the page did not catch:\n${uncaught.join('\n')}`,
      )
    }
    return { ...(JSON.parse(outcome) as Omit<RunResult, 'logs'>), logs }
  } finally {
    await page?.close()
    await server.close()
  }
}

/**
 * Options of Rspack's SWC loader for a language: `.ts` files are parsed
 * without JSX (`<T>(x) => x` is a generic arrow there), as Rsbuild does.
 */
function swcOptions(development: boolean, lang: 'ts' | 'tsx' | 'jsx') {
  return {
    jsc: {
      parser:
        lang === 'jsx'
          ? { syntax: 'ecmascript', jsx: true }
          : { syntax: 'typescript', tsx: lang === 'tsx' },
      target: 'esnext',
      transform: {
        react: { runtime: 'automatic', development, importSource: 'react' },
      },
    },
  }
}

function writeNodeEnv(value: string | null | undefined) {
  if (value === null || value === undefined) {
    delete process.env.NODE_ENV
  } else {
    process.env.NODE_ENV = value
  }
}

/** The dev servers running, and the `NODE_ENV` from before the first. */
const devServers = { running: 0, before: undefined as string | undefined }

/**
 * `NODE_ENV=development` for as long as a dev server runs; the last one's
 * release puts back the value from before the first.
 */
export function holdDevNodeEnv(): () => void {
  if (devServers.running++ === 0) {
    devServers.before = process.env.NODE_ENV
    writeNodeEnv('development')
  }
  return () => {
    if (--devServers.running === 0) {
      writeNodeEnv(devServers.before)
    }
  }
}

/**
 * Sets `NODE_ENV` (`null`/`undefined` unsets) and returns what it was: in a
 * test through `vi.stubEnv`, elsewhere directly (the caller puts it back).
 * One value per process: serial files only.
 */
export function setNodeEnv(value: string | null | undefined) {
  const found = process.env.NODE_ENV
  if (TestRunner.getCurrentTest() && devServers.running === 0) {
    vi.stubEnv('NODE_ENV', value ?? undefined)
  } else {
    writeNodeEnv(value)
  }
  return found
}

/**
 * Runs a build as a build command does (`NODE_ENV` the mode by default) and
 * records its channel's warnings and errors, printed ones included. An
 * unhandled error during the build fails it: a bundler that loses a plugin's
 * error would otherwise never finish.
 */
export async function withBuildEnvironment<T>(
  buildNodeEnv: string | null,
  messages: Array<ChannelDiagnostic>,
  run: (channel: DiagnosticChannel) => Promise<T>,
): Promise<T> {
  const channel = openDiagnosticChannel()
  channel.onDiagnostic((diagnostic) => {
    if (diagnostic.severity === 'warning' || diagnostic.severity === 'error') {
      messages.push(diagnostic)
    }
  })
  let onUnhandled!: (error: unknown) => void
  const unhandled = new Promise<never>((_, reject) => {
    onUnhandled = (error) => {
      reject(
        new Error(
          `the build failed with an error no one handled: ${errorMessage(error)}`,
          { cause: error },
        ),
      )
    }
  })
  process.on('unhandledRejection', onUnhandled)
  process.on('uncaughtException', onUnhandled)
  try {
    return await asBuildCommand(buildNodeEnv, channel, () =>
      Promise.race([run(channel), unhandled]),
    )
  } catch (error) {
    if (error instanceof BuildError) {
      error.consoleMessages.push(...messages)
    }
    throw error
  } finally {
    process.off('unhandledRejection', onUnhandled)
    process.off('uncaughtException', onUnhandled)
    channel.close()
  }
}

/** Runs `run` under `NODE_ENV=nodeEnv`, recording what the process prints in `channel`. */
export async function asBuildCommand<T>(
  nodeEnv: string | null,
  channel: DiagnosticChannel,
  run: () => Promise<T>,
): Promise<T> {
  const found = setNodeEnv(nodeEnv)
  const stop = capturePrinted(channel)
  try {
    return await run()
  } finally {
    stop()
    setNodeEnv(found)
  }
}

export interface StatsJson {
  chunks?: Array<{
    id?: string | number
    files?: Array<string>
    entry?: boolean
    siblings?: Array<string | number>
  }>
  entrypoints?: Record<string, { chunks?: Array<string | number> }>
  errors?: Array<{ message: string; moduleName?: string }>
  warnings?: Array<{ message: string; moduleName?: string }>
}

interface WebpackStats {
  toJson: (options: Record<string, unknown>) => StatsJson
  /** The errors as thrown: webpack keeps a plugin's error as an error's `error`. */
  compilation: { errors: Array<unknown> }
}

/** The error a build reported, or a `SettleTimeout` one of its errors carries. */
function buildFailure(error: Error | null, stats: WebpackStats | undefined) {
  return error ?? settleTimeoutIn({ errors: stats?.compilation.errors }) ?? null
}

interface WebpackCompiler {
  hooks: { watchRun: { tap: (name: string, fn: () => void) => void } }
  /** In watch mode: the files changed since the last build, as a build starts (`watchRun`). */
  modifiedFiles?: ReadonlySet<string>
  run: (callback: (error: Error | null, stats?: WebpackStats) => void) => void
  watch: (
    options: { aggregateTimeout: number },
    callback: (error: Error | null, stats?: WebpackStats) => void,
  ) => { close: (callback: () => void) => void }
  close: (callback: () => void) => void
}

/** A stats error or warning as the bundler prints it: `./src/a.tsx 3:7: message` (its `loc` when it has one). */
function statsMessage(item: {
  message: string
  moduleName?: string
  loc?: string
}) {
  // Rspack colours messages when the terminal supports it
  const message = stripAnsi(item.message)
  if (!item.moduleName) {
    return message
  }
  return item.loc
    ? `${item.moduleName} ${item.loc}: ${message}`
    : `${item.moduleName}: ${message}`
}

interface EsbuildMessage {
  text: string
  location?: { file: string; line: number; column: number } | null
}

/** An esbuild message as esbuild prints it: `file:line:column: text`. */
function esbuildText(message: EsbuildMessage) {
  return message.location
    ? `${message.location.file}:${message.location.line}:${message.location.column}: ${message.text}`
    : message.text
}

function errorMessage(error: unknown) {
  return stripAnsi(error instanceof Error ? error.message : String(error))
}

export function pluginNames(
  plugins: ReadonlyArray<unknown> | undefined,
): Array<string> {
  return (plugins ?? [])
    .flat(Infinity as 1)
    .flatMap((plugin) =>
      plugin && typeof plugin === 'object' && 'name' in plugin
        ? [String(plugin.name)]
        : [],
    )
}

export function stripAnsi(text: string) {
  return stripVTControlCharacters(text)
}
