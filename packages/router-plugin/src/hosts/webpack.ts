/**
 * Rspack / webpack host of the router compiler: `apply`
 * installs the loader rule (every JS module outside `node_modules`: the
 * loader compiles route modules, env and derived ids, and passes the rest
 * through, and records what each route module's compile read), the check of
 * those records at `finishMake` (`ModuleRecords`: the route modules whose
 * registry entry changed, and at a restore from a persistent cache the
 * modules whose record is of another entry or configuration, built again),
 * and the mode from the compiler's options (never `process.env.NODE_ENV`).
 * HMR style is always `'webpack'`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ModuleRecords,
  displayPath,
  emittedMapTexts,
  locateDiagnostics,
  normalizePath,
  pathOfId,
  reportingFailure,
  rspackHolds,
  webpackResourceId,
} from '@tanstack/router-utils/compiler'
import { resolvePluginConfig } from '../core/config'
import {
  changedRoutePaths,
  contextInternals,
  onRoutesChanged,
} from '../core/router-plugin-context'
import {
  DEPENDENCY_ID_RE,
  RouterCompiler,
  SCRIPT_ID_RE,
  dependencyRouteFileWarning,
} from './session'
import {
  LOADER_REGISTRY,
  LOCATED_DIAGNOSTICS,
  NO_READS_RECORD,
  RECORD_BUILD_INFO_FIELD,
  createLoaderImpl,
} from './loader'
import type { LoaderImpl, LoaderRecords } from './loader'
import type { RouterPluginContext } from '../core/router-plugin-context'
import type { Config } from '../core/config'
import type {
  EmittedMapsCompilerLike,
  IdleCompilerLike,
  PlanReads,
  RebuildCompilationLike,
  RecordMapText,
} from '@tanstack/router-utils/compiler'

type WebpackPluginOptions = Partial<Config> | (() => Partial<Config>)

/** The parts of a webpack / Rspack compiler the host uses. */
export interface CompilerLike extends IdleCompilerLike {
  name?: string
  /** In watch mode: the files changed and removed since the last compilation, as one starts. */
  modifiedFiles?: ReadonlySet<string>
  removedFiles?: ReadonlySet<string>
  watchMode?: boolean
  /** The project root (`context`). */
  context: string
  /**
   * The target's platform, as the bundler resolved it (`browserslist`
   * queries, versioned Electron targets): webpack, Rspack 2. Set once the
   * configuration's plugins applied, before `environment`.
   */
  platform?: { web?: boolean | null; webworker?: boolean | null } | false
  options: {
    mode?: 'development' | 'production' | 'none'
    target?: unknown
    module: { rules: Array<unknown> }
    cache?: unknown
  }
  webpack?: { WebpackError?: new (message: string) => Error }
  hooks: {
    thisCompilation?: {
      tap: (name: string, fn: (compilation: CompilationLike) => void) => void
    }
    beforeRun: { tap: (name: string, fn: () => void) => void }
    finishMake: {
      tapPromise: (
        name: string,
        fn: (compilation: {
          compiler?: unknown
          errors: Array<Error>
          modules: Iterable<ModuleLike>
          /** Rspack's (`rspackHolds`). */
          moduleGraph?: unknown
        }) => Promise<void>,
      ) => void
    }
    afterDone: { tap: (name: string, fn: () => void) => void }
    watchRun: {
      tap: (options: { name: string; stage: number }, fn: () => void) => void
    }
    watchClose: { tap: (name: string, fn: () => void) => void }
    shutdown: { tapPromise: (name: string, fn: () => Promise<void>) => void }
  }
}

/** The parts of a module the record check uses. */
interface ModuleLike {
  identifier: () => string
  resource?: string
  buildInfo?: Record<string, unknown>
}

/** The parts of a compilation the host uses (webpack and Rspack). */
interface CompilationLike {
  hooks: {
    afterSeal: { tap: (name: string, fn: () => void) => void }
    finishModules: {
      tap: (name: string, fn: (modules: Iterable<ModuleLike>) => void) => void
    }
  }
  errors: Array<Error>
  warnings: Array<Error>
}

const PLUGIN_NAME = 'tanstack-router:compiler'

/**
 * The file of a module resource, as the registry spells it
 * (`identify(webpackResourceId(resource)).path`: the id before its query),
 * without parsing the query: the check asks it of every module of a
 * compilation.
 */
function resourcePath(resource: string): string {
  return pathOfId(webpackResourceId(resource))
}

let loaderPath: string | null = null

/** The static loader file of this package (`loader/index.cjs`), found from the package root. */
function routerLoaderPath(): string {
  if (loaderPath) {
    return loaderPath
  }
  // The package builds to ESM and CJS from this source: the CJS bundle has
  // `__filename` and no `import.meta`, the ESM bundle the reverse.
  const here =
    typeof __filename === 'string'
      ? __filename
      : // @ts-ignore TS1470 in the CJS declaration build
        fileURLToPath(import.meta.url)
  let dir = path.dirname(here)
  for (;;) {
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
      ) as {
        name?: string
      }
      if (pkg.name === '@tanstack/router-plugin') {
        loaderPath = path.join(dir, 'loader', 'index.cjs')
        return loaderPath
      }
    } catch {
      // no package.json here, or not a readable one: keep looking
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      throw new Error(
        '@tanstack/router-plugin: cannot locate the package root for its loader',
      )
    }
    dir = parent
  }
}

let instances = 0

/**
 * Whether a compiler builds for a server: its target's platform is no web
 * page or worker (Node, Electron's main process, a `browserslist` query of
 * Node versions). Rspack 1 resolves no platform for plugins: its targets as
 * written.
 */
function targetsServer(compiler: CompilerLike): boolean {
  const platform = compiler.platform
  if (platform !== undefined) {
    return platform !== false && platform.web === false && !platform.webworker
  }
  const target = compiler.options.target
  const list = Array.isArray(target) ? target : [target]
  return list.some(
    (t) =>
      typeof t === 'string' && /^(node|async-node|electron[\d.]*-main)/.test(t),
  )
}

/**
 * The router compiler as a webpack / Rspack plugin (route splitting; route
 * HMR on client compilers in `development` mode).
 */
export function createRouterCompilerWebpackPlugin(
  options: WebpackPluginOptions | undefined,
  routerPluginContext: RouterPluginContext,
  bundler: 'rspack' | 'webpack',
): { apply: (compiler: CompilerLike) => void } {
  // a context the factory didn't make fails here, not in the build
  contextInternals(routerPluginContext)
  return {
    apply: applyCompiler,
  }

  function applyCompiler(compiler: CompilerLike): void {
    const userConfig = resolvePluginConfig(options, compiler.context)
    // (a configuration without `mode` builds for production; `none` too)
    const mode = compiler.options.mode === 'development' ? 'dev' : 'build'
    const session = new RouterCompiler({
      context: routerPluginContext,
      config: userConfig,
      root: compiler.context,
      bundler,
      mode,
    })
    // The compiler's side and name, read where first needed (in its
    // compilations): its target's platform is resolved once the
    // configuration's plugins applied, and a program may apply the plugin
    // to a compiler it created
    let env: { name: string; type: 'client' | 'server' } | undefined
    const envOf = () => {
      if (!env) {
        const type = targetsServer(compiler) ? 'server' : 'client'
        env = { name: compiler.name ?? type, type }
      }
      return env
    }
    // (made whether or not the planner applies: a compiler without one
    // was given the loader rule without the plugin, which the loader says)
    const registry = ((compiler as unknown as Record<string, unknown>)[
      LOADER_REGISTRY
    ] ??= new Map<string, LoaderImpl>()) as Map<string, LoaderImpl>
    // (the planner's sides differ in route HMR only: a client's)
    if (!session.appliesTo('client') && !session.appliesTo('server')) {
      return
    }
    const instance = `${bundler}-${++instances}`
    const isRouteFile = (resource: string) =>
      SCRIPT_ID_RE.test(resource) &&
      session.routeEntry(normalizePath(resource)) !== null
    // a compiler that watches, or whose cache outlives the process, checks
    // the records of the modules it keeps or restores (`ModuleRecords`)
    const cache = compiler.options.cache as { type?: string } | undefined
    const persistent = typeof cache === 'object' && cache.type !== 'memory'
    const checks = () => persistent || compiler.watchMode === true
    const check = new ModuleRecords(
      {
        caches: session.caches,
        services: () => session.host,
        configured: (key) =>
          key.env === envOf().name &&
          key.configKey === session.configKey(envOf().type),
        restores: persistent,
      },
      compiler,
    )
    /** The resources the loader compiled in the current compilation (the others the bundler kept or restored). */
    const compiled = new Set<string>()
    const records: LoaderRecords = {
      // (the instance's own field: another instance's loader passes this
      // one's modules through)
      field: persistent
        ? `${RECORD_BUILD_INFO_FIELD} ${session.routesDirectory}`
        : null,
      set: (resource, reads) => {
        if (checks()) {
          compiled.add(resource)
          check.set(resource, reads)
        }
      },
    }
    /** A restored module's record of this instance (`LoaderRecords.field`), undefined for none. */
    const recordOf = (m: ModuleLike): string | undefined => {
      const text =
        records.field !== null ? m.buildInfo?.[records.field] : undefined
      return typeof text === 'string' ? text : undefined
    }
    // The maps' fill, set up at the compiler's first run, before its first
    // compilation: Rspack applies its default devtool after the
    // configuration's plugins
    let maps: RecordMapText | null | undefined
    const mapsOf = () =>
      maps === undefined
        ? (maps = emittedMapTexts(
            compiler as unknown as EmittedMapsCompilerLike,
            mode,
            isRouteFile,
          ))
        : maps
    registry.set(instance, createLoaderImpl(session, envOf, mapsOf, records))
    // the rule reads no mutable state: a module stays one module when its
    // file becomes a route or stops being one (the loader decides), so a
    // registry change rebuilds it in place (`ModuleRecords`; Rspack never
    // calls a `rebuildModule` callback of a module whose rules match
    // otherwise)
    compiler.options.module.rules.unshift({
      test: SCRIPT_ID_RE,
      exclude: DEPENDENCY_ID_RE,
      enforce: 'pre',
      use: [{ loader: routerLoaderPath(), options: { instance } }],
    })
    // the route files whose registry entry changed (the bundler sees no
    // file event for them) are built again at the next check, from `apply`
    // (a `run()`, the first watching) until a watching closes or the
    // compiler shuts down, and again from the start of each `watchRun`:
    // the same compiler may watch again after its watching closed
    let unsubscribe: (() => void) | undefined
    const subscribe = () => {
      unsubscribe ??= onRoutesChanged(routerPluginContext, (next, previous) => {
        check.routesChanged(changedRoutePaths(next, previous))
      })
    }
    const unsubscribed = () => {
      unsubscribe?.()
      unsubscribe = undefined
    }
    subscribe()
    // (before the generator's `watchRun`, which may change the registry)
    compiler.hooks.watchRun.tap({ name: PLUGIN_NAME, stage: -100 }, () => {
      subscribe()
      mapsOf()
    })
    // one warning per file per run (J2.19): a `run()`, or a watching
    // until it closes
    compiler.hooks.beforeRun.tap(PLUGIN_NAME, () => {
      session.warnings.reset()
      mapsOf()
    })
    const WebpackError = compiler.webpack?.WebpackError ?? Error
    compiler.hooks.thisCompilation?.tap(PLUGIN_NAME, (compilation) => {
      compiled.clear()
      // the loader's diagnostics at their positions: the bundlers keep
      // none of a loader's warning or error
      compilation.hooks.afterSeal.tap(PLUGIN_NAME, () =>
        locateDiagnostics(compilation, WebpackError, LOCATED_DIAGNOSTICS),
      )
      // a route file the loader rule leaves out is not split: say so once
      // per file (a routes package resolved without following symlinks,
      // a `physical()` mount of an installed package)
      compilation.hooks.finishModules.tap(PLUGIN_NAME, (modules) => {
        // (the registry is smaller than the compilation: walk the modules
        // only when it lists such a file)
        let listed = false
        for (const file of routerPluginContext.routesByFile.keys()) {
          if (DEPENDENCY_ID_RE.test(file)) {
            listed = true
            break
          }
        }
        if (!listed) {
          return
        }
        for (const m of modules) {
          const resource = m.resource
          if (!resource || !DEPENDENCY_ID_RE.test(resource)) {
            continue
          }
          const file = resourcePath(resource)
          if (!isRouteFile(file)) {
            continue
          }
          const shown = displayPath(file, compiler.context)
          const message = dependencyRouteFileWarning(shown)
          if (session.warnings.once(file, { message })) {
            compilation.warnings.push(new WebpackError(message))
          }
        }
      })
    })
    // the check (`ModuleRecords`): the files the bundler lists (a route
    // module's own are the bundler's), the route files whose registry
    // entry changed, and at a compiler's first compilation the modules a
    // persistent cache restored: one whose record is of another registry
    // entry or configuration (an edit the bundler's cache does not see:
    // `tsr.config.json`, options computed from the environment, a bundler
    // config outside its `buildDependencies`) is built again, as is one
    // restored without a record whose file is a route now. (Child
    // compilers take the parent's `finishMake` taps.)
    compiler.hooks.finishMake.tapPromise(PLUGIN_NAME, async (compilation) => {
      if (compilation.compiler !== compiler || !checks()) {
        return
      }
      const modified = new Set(
        [...(compiler.modifiedFiles ?? [])].map(normalizePath),
      )
      const lists = new Map<string, PlanReads>()
      // (Rspack's `compilation.modules` also lists modules nothing
      // reaches any more, which a persistent cache written by a watching
      // session restores: `rebuildModule` on one panics)
      const holds =
        bundler === 'rspack'
          ? rspackHolds(compilation as Parameters<typeof rspackHolds>[0])
          : null
      const held = holds
        ? [...compilation.modules].filter(holds)
        : [...compilation.modules]
      // the records of the modules the compilation no longer holds go
      const keys = new Set(held.map((m) => m.resource))
      check.retain((key) => keys.has(key))
      await reportingFailure(
        compiler,
        compilation.errors,
        {
          tag: '[tanstack-router]',
          what: 'Building the out-of-date route modules again',
        },
        () =>
          check.check(
            compilation as unknown as RebuildCompilationLike<ModuleLike>,
            {
              held,
              keyOf: (m) => m.resource ?? null,
              pathOf: (m) => (m.resource ? resourcePath(m.resource) : null),
              built: (m) =>
                m.resource !== undefined && compiled.has(m.resource),
              restored: (m) => {
                const text = recordOf(m)
                if (text === undefined || text === NO_READS_RECORD) {
                  return null
                }
                let list = lists.get(text)
                if (!list) {
                  list = JSON.parse(text) as PlanReads
                  lists.set(text, list)
                }
                return list
              },
              // a module the rule covers that this instance's loader did
              // not run on (the cache's build had another configuration),
              // or a route now whose compile read nothing then
              unrecorded: (m) => {
                if (m.resource === undefined) {
                  return false
                }
                const file = resourcePath(m.resource)
                return (
                  isRouteFile(file) ||
                  (recordOf(m) === undefined &&
                    SCRIPT_ID_RE.test(file) &&
                    !DEPENDENCY_ID_RE.test(file))
                )
              },
            },
            [
              ...modified,
              ...[...(compiler.removedFiles ?? [])].map(normalizePath),
            ],
            modified,
          ),
      )
    })
    // a registry change published after a compilation's check gets
    // another one (in `afterDone`: in `done` the compiler is not idle yet)
    compiler.hooks.afterDone.tap(PLUGIN_NAME, () => {
      check.compiled()
    })
    // the session lives as long as the compiler: until it shuts down
    // (`compiler.close()`, after a one-shot `run()` too) or stops watching
    // (a dev middleware closes its watching, not the compiler); the
    // context outlives both (the separate plugins share the module's)
    compiler.hooks.shutdown.tapPromise(PLUGIN_NAME, () => {
      unsubscribed()
      return Promise.resolve()
    })
    compiler.hooks.watchClose.tap(PLUGIN_NAME, () => {
      unsubscribed()
      session.warnings.reset()
    })
  }
}
