/**
 * What the compiler's Vite plugins (`compiler-plugin.ts`, `late-pass-plugin.ts`,
 * `server-fn-plugins.ts`) of one `startCompilerPlugin` share: its options and
 * what derives from them, and the session of each build run or dev server
 * with the state of its environments' hooks.
 */
import { createHash } from 'node:crypto'
import {
  promises as fs,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  ReaderMap,
  SCRIPT_ASSET_QUERY_RE,
  ViteRunSessions,
  displayPath,
  identify,
  isVirtualId,
  normalizePath,
  scriptIdRe,
  viteLog,
} from '@tanstack/router-utils/compiler'
import {
  DEPENDENCY_ID_RE,
  RouteRegistryView,
} from '@tanstack/router-plugin/planners'
import {
  changedRoutePaths,
  onRoutesChanged,
} from '@tanstack/router-plugin/context'
import { DEV_CLIENT_ENTRY, VITE_ENVIRONMENT_NAMES } from '../constants'
import { StartCompilerSession } from '../compiler/session'
import { isVitestRun } from '../test-mode'
import {
  DEPENDENCY_SCRIPT_RE,
  NODE_MODULES_RE,
  dependencyTextFilter,
  untestedDependencyIds,
} from '../compiler/scope'
import { Locator } from '../import-protection/locate'
import { runReports } from '../import-protection/session'
import { resolveImportProtectionConfig } from '../import-protection/config'
import { bytesRule } from '../import-protection/rules'
import { escapeRegExp, resolveViteId } from '../utils'
import { providerModuleId } from '../server-fns/registry'
import { invalidateRegistry } from './invalidation'
import { createVirtualWaits } from './virtual-waits'
import type {
  Answered,
  StartCompilerEnvironment,
  StartDiagnosticSink,
  StartPackageReach,
} from '../compiler/session'
import type { GenerateFunctionId } from '../server-fns/ids'
import type { ImportProtectionConfig } from '../import-protection/config'
import type { ServerFnEntry } from '../server-fns/registry'
import type {
  CompileStartFrameworkOptions,
  GetConfigFn,
  NormalizedClientBuild,
  StartRscOptions,
} from '../types'
import type { RouterPluginContext } from '@tanstack/router-plugin/context'
import type {
  Diagnostic,
  DiagnosticPosition,
  HostServices,
  InputSourceMap,
} from '@tanstack/router-utils/compiler'
import type {
  DevEnvironment,
  Environment,
  OptimizedDepInfo,
  Plugin,
  ResolvedConfig,
  Rolldown,
  ViteDevServer,
} from 'vite'

/** A Start environment of the Vite host: a resolver environment may forward to another one's `getServerFnById`. */
export interface ViteStartEnvironment extends StartCompilerEnvironment {
  getServerFnById?: string
}

export interface StartCompilerPluginOptions {
  framework: CompileStartFrameworkOptions
  environments: Array<ViteStartEnvironment>
  generateFunctionId?: GenerateFunctionId
  /** The Vite environment name of the server function provider. */
  providerEnvName: string
  rsc?: StartRscOptions | undefined
  /** `TanStackStartVitePluginCoreOptions.isRscScanBuild`. */
  isRscScanBuild?: (config: ResolvedConfig) => Promise<boolean>
  getConfig: GetConfigFn
  /** The generator's registry (route modules by file), shared with the generator plugin. */
  routerPluginContext: RouterPluginContext
  /** Whether a client module id is the client's route tree (`tanStackStartRouter`). */
  isClientRouteTree: (id: string) => boolean
  /** The app's resolved entries (import protection's trace roots). */
  resolveEntries: () => {
    entryPaths: {
      client: string
      server: string
      start: string
      router: string
    }
  }
}

/** An id filter no module id matches (a filter's `include` must not be empty). */
const MATCHES_NO_ID = /^\0no-module$/

/**
 * The optimizer's bundles of an app: files of Vite's resolved `cacheDir`
 * (`node_modules/.vite` by default, or wherever the app keeps it), the
 * dependencies of `DEPENDENCY_ID_RE` wherever they are written. `script`:
 * its script modules only (`DEPENDENCY_SCRIPT_RE`).
 */
function cacheDirRe(cacheDir: string, script = false): RegExp {
  const dir = escapeRegExp(normalizePath(cacheDir).replace(/\/$/, ''))
  return script ? scriptIdRe(`${dir}/`) : new RegExp(`^${dir}/`)
}

/**
 * The source entry of a pre-bundled dependency, when `id` is the dependency
 * optimizer's bundle (`<cacheDir>/deps/x.js?v=…`, the optimizer's own
 * test: the app may keep its `cacheDir` anywhere): the optimizer
 * resolves a dependency to its bundle before the bundle is written, so facts
 * read through that path would see a missing module; the package's own entry
 * is what the dependency is (deterministic, and stable across re-optimization).
 */
function unoptimizedDependency(environment: Environment, id: string): string {
  const optimizer = (environment as DevEnvironment).depsOptimizer
  if (!optimizer?.isOptimizedDepFile(id)) {
    return id
  }
  const file = id.split('?')[0]!
  return optimizedDeps(optimizer).find((info) => info.file === file)?.src ?? id
}

/** A resolve of the analysis: what `this.resolve` answers. */
type AnalysisResolve = (
  source: string,
  importer?: string,
) => Promise<{ id: string; external?: boolean | string } | null>

/**
 * WORKAROUND(vite): in dev, Vite 8.1–8.4 registers every bare import its
 * resolver resolves in an environment with a dependency optimizer as a
 * dependency to optimize, also when a plugin only asks (`this.resolve`). The
 * client optimizer then pre-bundles what only deleted server code imports (a
 * request middleware's `.server()` in `src/start.ts`), and the page reloads,
 * or never hydrates, when it is found after the first crawl. The option that
 * skips the registration, `scan`, is `@internal`, and `this.resolve` drops
 * it (it forwards its own context's). So the analysis of a client dev
 * environment with an optimizer resolves through the environment's plugin
 * container with `scan` on (the package's source entry: no optimized bundle,
 * no `?v=`), skipping Start's own `resolveId` hook (`self`) as
 * `this.resolve` skips the calling plugin's. Builds and the other
 * environments keep the caller's resolve. An import the compiler replaces
 * with its own id (an allowed import protection edge) is not seen by Vite's
 * import analysis, so its `resolveId` registers the dependency instead
 * (`quietsOptimizer`'s other caller, `compiler-plugin.ts`).
 * upstream: https://github.com/vitejs/vite/issues/24317
 * Remove it once Vite resolves without registering in a supported way (the
 * request above): use that here; if `this.resolve` itself stops registering,
 * delete this function, its one call (`hostFor`), `compilerPlugins`,
 * `optimizer-quiet-resolve.test.ts` and `quietsOptimizer` (its edge caller
 * then registers through Vite's supported way) instead.
 * `start-dev-optimizer-discovery.test.ts` and `allow-import-prebundled.test.ts`
 * must pass either way.
 */
export function optimizerQuietResolve(
  environment: Environment,
  self: Plugin | undefined,
): AnalysisResolve | null {
  if (!quietsOptimizer(environment)) {
    return null
  }
  const container = environment.pluginContainer
  return (source, importer) =>
    container.resolveId(source, importer, {
      scan: true,
      ...(self && { skipCalls: [{ id: source, importer, plugin: self }] }),
    } as Parameters<typeof container.resolveId>[2])
}

/** Whether the analysis of `environment` resolves without registering optimizer dependencies (`optimizerQuietResolve`): client dev with an optimizer. */
export function quietsOptimizer(
  environment: Environment,
): environment is DevEnvironment {
  return (
    environment.mode === 'dev' &&
    environment.config.consumer === 'client' &&
    !!environment.depsOptimizer
  )
}

/**
 * The dependencies the optimizer bundled or discovered (its metadata's
 * `optimized` and `discovered` tables).
 */
function optimizedDeps(
  optimizer: NonNullable<DevEnvironment['depsOptimizer']>,
): Array<OptimizedDepInfo> {
  const { optimized, discovered } = optimizer.metadata
  return [...Object.values(optimized), ...Object.values(discovered)]
}

/**
 * For the optimizer's bundle of pre-bundled dependencies (in the app's
 * `cacheDir`: a dependency's entry with the modules of the packages it
 * imports inlined, or a chunk such bundles share), the module an offset of
 * its code is from (`StartPackageReach.original`), by the map the
 * optimizer writes beside it, read from disk (Vite 7 hands plugins no map
 * for it; read and checked once, when first asked). Only for the bundle as the
 * optimizer wrote it: when the compile's input is other text (a plugin
 * before Start's transform edited it), the map describes no offset of it,
 * so none is attributed (no package is told to change its manifest).
 * Undefined for any other file.
 */
function bundleOriginal(
  cached: RegExp,
  file: string,
  code: string,
): ((offset: number) => string | null) | undefined {
  // (by the app's `cacheDir` (`cached`), not the environment's optimizer:
  // the SSR environment of a dev server compiles the client's bundles too)
  if (!cached.test(normalizePath(file))) {
    return undefined
  }
  let locator: Locator | null | undefined
  const locatorOf = (): Locator | null => {
    let map: unknown = null
    try {
      if (readFileSync(file, 'utf8') === code) {
        map = JSON.parse(readFileSync(`${file}.map`, 'utf8'))
      }
    } catch {
      // (no bundle or no map to read: nothing is attributed)
    }
    const valid =
      typeof map === 'object' &&
      map !== null &&
      typeof (map as InputSourceMap).mappings === 'string' &&
      Array.isArray((map as InputSourceMap).sources)
    // (the parsed map, once: the locator reads it on every offset)
    return valid ? new Locator(code, file, () => map as InputSourceMap) : null
  }
  return (offset) =>
    (locator === undefined ? (locator = locatorOf()) : locator)?.at(offset)
      ?.file ?? null
}

/**
 * The id Vite serves a dependency's source entry as: the optimizer's bundle
 * of a pre-bundled dependency (`unoptimizedDependency` reversed: other
 * importers get that bundle), else the entry itself.
 */
export function optimizedDependency(
  environment: Environment,
  src: string,
): string {
  const optimizer = (environment as DevEnvironment).depsOptimizer
  const info = optimizer
    ? optimizedDeps(optimizer).find((one) => one.src === src)
    : undefined
  return info ? optimizer!.getOptimizedDepId(info) : src
}

/**
 * The map of a transform's input, or null when the input is the original
 * source: its positions are the source's own. Vite answers an empty
 * sourcemap chain with an identity map it builds over the whole input
 * (and such a map counts lines by LF only, unlike ECMAScript), so the
 * file as written is compared first.
 */
export function inputMapOf(
  ctx: { getCombinedSourcemap: () => unknown },
  code: string,
  file: string,
): InputSourceMap | null {
  try {
    if (readFileSync(file, 'utf8') === code) {
      return null
    }
  } catch {
    // a virtual module: Vite's map
  }
  const map = ctx.getCombinedSourcemap() as InputSourceMap & {
    sourcesContent?: Array<string | null>
  }
  if (map.sourcesContent?.length === 1 && map.sourcesContent[0] === code) {
    return null
  }
  return map
}

/**
 * `build --watch`: makes the file a server build's modules that embed the
 * client build watch (`ViteCompilerState.embedClientBuild`), rewritten when a
 * client build moves what they embedded, holding `digest`: in a directory of
 * the run's own in the system's temporary directory (`mkdtemp`: only the
 * user can open it, under a name nobody can predict, so nothing can be
 * planted in it), removed when the run's watchers close. Outside the app, so
 * that no `build.watch.exclude` of the app's directories hides it from the
 * server's watcher (Rolldown applies the filter to the files a `load` adds);
 * a `build.watch.include` takes it in (`watchesSentinel`). Null: the
 * temporary directory is unusable (warned): no client build rebuilds the
 * server. A save only the client bundles leaves the server's build as it is,
 * and so does one both bundle when the server's build embeds before the
 * client's build of it began (`clientBuilding` is not set yet).
 */
function makeSentinel(digest: string, environment: Environment): string | null {
  try {
    // (the real path: the watcher reports it so, e.g. macOS's
    // `/private/var`, Windows' long names)
    const dir = mkdtempSync(
      path.join(realpathSync.native(tmpdir()), 'tanstack-start-'),
    )
    const sentinel = normalizePath(path.join(dir, 'client-build'))
    writeFileSync(sentinel, digest)
    return sentinel
  } catch (error) {
    environment.logger.warn(
      `[tanstack-start] the server build will not follow the client's builds: making a directory in ${tmpdir()} failed (${String(error)}). After a save, the server's documents may keep naming the client's older files: always for a file only the client bundles, and for a file both bundle when the client's build of it starts after the server's. Make sure ${tmpdir()} exists and is writable, or set TMPDIR to a writable directory, and restart the watch build.`,
    )
    return null
  }
}

/** The sentinel's path, whatever the run (`makeSentinel`). */
const SENTINEL_RE = /[\\/]tanstack-start-[^\\/]+[\\/]client-build$/

/**
 * The build options a server environment of `build --watch` adds to the
 * app's: an app's `build.watch.include` also takes in the sentinel (an
 * empty one watches everything already).
 */
export function watchesSentinel(
  watch:
    | {
        include?: unknown
      }
    | null
    | undefined,
): { build: { watch: { include: Array<RegExp> } } } | null {
  const include = watch?.include
  if (
    include === undefined ||
    include === null ||
    (Array.isArray(include) && include.length === 0)
  ) {
    return null
  }
  return { build: { watch: { include: [SENTINEL_RE] } } }
}

/**
 * What an environment's production build does to its output directory, which
 * its record follows: `written` (a build that writes: `build.write`, or a
 * watch build unless `build.watch.skipWrite`, whatever `build.write` says),
 * `skipped` (a watch build with `skipWrite` and `build.write` on: it writes
 * nothing) or `unchanged` (`build.write: false` without watch, or with
 * `skipWrite`; a dev server). None once the directory is emptied
 * (`emptiesOutDir`), the written output at `writeBundle`, an `unchanged`
 * build's output at `generateBundle` (`ClientBuilds.setClientBuild`).
 */
export function outputOnDisk(
  environment: {
    mode: string
    config: {
      build: {
        write?: boolean
        watch?: { skipWrite?: boolean } | null
      }
    }
  },
  watchMode: boolean,
): 'written' | 'skipped' | 'unchanged' {
  if (environment.mode !== 'build') {
    return 'unchanged'
  }
  const { build } = environment.config
  if (watchMode ? build.watch?.skipWrite !== true : build.write !== false) {
    return 'written'
  }
  return build.write === false ? 'unchanged' : 'skipped'
}

/**
 * Whether Vite empties an environment's output directories when its build
 * starts rendering (`renderStart`, `vite:prepare-out-dir`): a production
 * build with `build.write` on, unless `build.emptyOutDir` is `false` or,
 * unset, one of them (`build.outDir`, or each output's `dir`) is not inside
 * the root (Vite's `resolveEmptyOutDir`). Else the previous output stays.
 */
export function emptiesOutDir(environment: {
  mode: string
  config: {
    root: string
    build: {
      write?: boolean
      emptyOutDir?: boolean | null
      outDir: string
      rolldownOptions?: {
        output?: { dir?: string } | Array<{ dir?: string }>
      }
    }
  }
}): boolean {
  const { root, build } = environment.config
  if (environment.mode !== 'build' || build.write === false) {
    return false
  }
  if (build.emptyOutDir !== null && build.emptyOutDir !== undefined) {
    return build.emptyOutDir
  }
  const outputs = build.rolldownOptions?.output
  const dirs = outputs
    ? [outputs].flat().map(({ dir }) => dir ?? build.outDir)
    : [build.outDir]
  const inside = `${normalizePath(root).replace(/\/$/, '')}/`
  return dirs.every((dir) =>
    normalizePath(path.resolve(root, dir)).startsWith(inside),
  )
}

/**
 * What the server embeds of a client build, as a digest: the manifest's maps
 * by their entries, the referenced functions' descriptors (by id, every
 * field the resolver prints) and the callable ids.
 */
function clientBuildDigest(
  manifest: ClientManifest,
  referenced: ReadonlyMap<string, ServerFnEntry>,
  callable: ReadonlySet<string>,
): string {
  const { clientBuild, cssCodeSplitDisabledFileName } = manifest
  return createHash('sha1')
    .update(
      JSON.stringify([
        clientBuild.entryChunkFileName,
        [...clientBuild.chunksByFileName],
        [...(clientBuild.cssContentByFileName ?? [])],
        cssCodeSplitDisabledFileName ?? null,
        [...referenced.values()].map((e) => [
          e.id,
          e.functionName,
          e.exportName,
          providerModuleId(e),
        ]),
        [...callable].sort(),
      ]),
    )
    .digest('base64url')
}

/** What the start manifest reads of the client's build (its capture, `start-manifest-plugin`). */
export interface ClientManifest {
  clientBuild: NormalizedClientBuild
  /** The `style.css` the client emits when its `build.cssCodeSplit` is off (every route links it). */
  cssCodeSplitDisabledFileName: string | undefined
}

/**
 * The client output of a build run that is on disk (or, in memory, the
 * last one generated), as the server environment embeds it: the start
 * manifest (the client's files) and the server functions the client
 * references (J4.2). Immutable: a build sets another one, or none.
 */
export interface ClientBuildRecord {
  /** `build --watch`: a digest of what the server embeds of the build (else empty). */
  digest: string
  manifest: ClientManifest
  /**
   * The server fns the client's compiles stubbed, by id, as that build
   * left them (the resolver's manifest: server code calls them by id too).
   */
  referenced: ReadonlyMap<string, ServerFnEntry>
  /** What the client's emitted code calls: the HTTP-callable ones. */
  callable: ReadonlySet<string>
}

/** What a client build's output is to its record: the start manifest, and the code of its emitted chunks. */
export interface ClientOutput {
  manifest: ClientManifest
  codes: ReadonlyArray<string>
}

/** The client build as the server's modules embed it (`ViteCompilerState.embedClientBuild`). */
export interface ClientBuilds {
  /**
   * The one setter of the record (`Session.clientBuild`): none when a
   * build that empties its output directory (`emptiesOutDir`) starts
   * rendering (`renderStart`: Vite empties the directory then), the
   * written output at `writeBundle`, the output of a build that leaves the
   * directory unchanged at `generateBundle`. Production builds only.
   */
  setClientBuild: (
    environment: Environment,
    output: ClientOutput | null,
  ) => void
  /** A module of a server environment's build embeds the run's client build (null: none built in this run). */
  embedClientBuild: (ctx: EmbeddingContext) => Promise<ClientBuildRecord | null>
}

/** The hook context of a server module that embeds the client build. */
export interface EmbeddingContext {
  environment: Environment
  meta: { watchMode: boolean }
  addWatchFile: (id: string) => void
}

/**
 * What one run of the plugins shares across the Start environments: a build
 * run (one `buildApp` of a builder: every environment it builds, the
 * rebuilds of `build --watch` included) or a dev server (a restart creates
 * another one). What a run compiled and learned dies with it: a second build
 * or server of the same plugin objects starts from nothing, as one of new
 * plugin objects does (a config file gives new ones each time).
 */
export interface Session {
  start: StartCompilerSession
  bundledDev: boolean
  /** The dev server of the session (null in a build). */
  server: ViteDevServer | null
  /**
   * Per-env loaders of genuinely virtual ids (the dev plugin container, or
   * `this.load` in a build): an id is loaded by the environment that
   * resolved it, never asked of another one (in `vite build --watch` the
   * environments build at once, and an id a build cannot load fails it).
   */
  readonly virtualLoaders: Map<string, (id: string) => Promise<string | null>>
  /** A build's waits of compiles of virtual modules on virtual texts (`virtual-waits.ts`). */
  readonly virtualWaits: ReturnType<typeof createVirtualWaits>
  /**
   * The client output of this run on disk (`ClientBuilds.setClientBuild`;
   * null: none): what the server's resolver and start manifest embed.
   */
  clientBuild: ClientBuildRecord | null
  /**
   * A build with a separate provider (RSC): the ids its resolver listed, as
   * the provider's output on disk holds them (null: none: withdrawn when its
   * written build starts rendering, committed at its `writeBundle` from the
   * resolver module's `meta`, `providerListPlugin`). The caller environment,
   * built after the client,
   * fails the build for a function the client calls that is not among them
   * (`callableNotProvided`).
   */
  providerListed: ReadonlySet<string> | null
  /**
   * `build --watch`: the digests of the client builds each server
   * environment's current build embedded (emptied when its build starts).
   * The environments build at once, in any order: a client build whose
   * digest differs from one embedded writes the sentinel, a file those
   * modules watch, and the server environment's own watcher rebuilds it.
   */
  readonly embedded: Map<string, Set<string>>
  /**
   * `build --watch`: the sentinel's path (`makeSentinel`), from a server
   * module's first embed until the run's watchers close (`watching`); null:
   * none (the temporary directory was unusable, or the watchers closed).
   */
  sentinel: string | null | undefined
  /** `build --watch`: the environments whose watchers have not closed yet. */
  readonly watching: Set<string>
  /**
   * `build --watch`: the client's build running now (its watcher's
   * `BUNDLE_START` to its `BUNDLE_END` or `ERROR`, when Start's `buildApp`
   * follows the watcher), which a server module waits for before it embeds
   * the client build. The record is withdrawn when the client renders and
   * committed at its `writeBundle`, before its `BUNDLE_END`: a server build
   * the withdrawal's sentinel started embeds the committed record, so a save
   * builds the server once. Without it (a program driving the watchers
   * itself) the server builds at the withdrawal and again at the commit,
   * ending on the right document (KNOWN-BUGS).
   */
  clientBuilding: { ended: Promise<void>; end: () => void } | null
  /** Dev: the server functions the dev lookup warned about (once each). */
  readonly devWarned: Set<string>
  /** Dev: stops what the session listens to (`closeServer`). */
  readonly disposers: Array<() => void>
}

/**
 * The shared state of the compiler's Vite plugins (one per
 * `startCompilerPlugin`): the options, what derives from them and from the
 * resolved config (the transform filters), and the session of each
 * environment's run (`sessionOf`).
 */
export class ViteCompilerState implements ClientBuilds {
  readonly ssrIsProvider: boolean
  readonly envNames: Set<string>
  readonly resolverEnvironments: Set<string>
  /**
   * The transform filter of dependency scripts. Its text test is set from
   * the resolved config (it depends on import protection's configuration);
   * without one, every dependency script reaches the compiler, whose scope
   * decides.
   */
  readonly dependencyFilter: {
    id: { include: Array<RegExp>; exclude: Array<RegExp> }
    code?: RegExp
  } = {
    id: { include: [DEPENDENCY_SCRIPT_RE], exclude: [SCRIPT_ASSET_QUERY_RE] },
  }
  /**
   * The transform filter of the dependency scripts the compile scope takes
   * by their path (`untestedDependencyIds`: under the source directory, or
   * exempt as importers): no text test. `dependencyFilter` leaves them out.
   */
  readonly untestedDependencyFilter: {
    id: { include: Array<RegExp>; exclude: Array<RegExp> }
  } = {
    id: { include: [MATCHES_NO_ID], exclude: [SCRIPT_ASSET_QUERY_RE] },
  }
  /**
   * The package instances the crawl found (`crawlStartPackages`): the
   * packages that declare Start which Vite bundles for the server. Set by
   * the config hook, before any compile.
   */
  startPackageRoots: ReadonlySet<string> | null = null
  /** Import protection's configuration of the resolved config (null: off). */
  private ip: ImportProtectionConfig | null = null
  /** The app's `cacheDir` (`cacheDirRe`), from the resolved config. */
  private cached: RegExp = MATCHES_NO_ID
  /** What the main transform leaves to `dependencyFilter` (the optimizer's bundles are added from the resolved config). */
  readonly ownExclude: Array<RegExp> = [SCRIPT_ASSET_QUERY_RE, DEPENDENCY_ID_RE]
  /** Each environment's compiler plugin, the one with Start's `resolveId` hook (`optimizerQuietResolve` skips it). */
  readonly compilerPlugins = new Map<string, Plugin>()
  /** The environment whose plugin runs `watchChange` (bundled dev): one invalidation per change, applied to every environment. */
  readonly watchingEnv: string | undefined
  /** The app's entry module ids of each session (`entriesOf`). */
  private readonly entries = new WeakMap<Session, Set<string>>()
  /** The session of each environment's run (a builder's or a dev server's environments are its own objects). */
  private readonly runs = new ViteRunSessions<
    Session,
    ResolvedConfig,
    ViteDevServer
  >(
    (config, server) => this.createSession(config, server),
    '[tanstack-start] the compiler plugin',
  )

  constructor(readonly opts: StartCompilerPluginOptions) {
    this.ssrIsProvider = opts.providerEnvName === VITE_ENVIRONMENT_NAMES.server
    this.envNames = new Set(opts.environments.map((e) => e.name))
    this.resolverEnvironments = new Set(
      this.ssrIsProvider
        ? [opts.providerEnvName]
        : [VITE_ENVIRONMENT_NAMES.server, opts.providerEnvName],
    )
    this.watchingEnv = opts.environments[0]?.name
  }

  /**
   * The transform filters of a resolved config (`configResolved`; a build
   * resolves one per environment, all alike). Before any hook reads them:
   * Vite reads a dev server's lazily, Rolldown a build's when it starts.
   */
  configure(config: ResolvedConfig): void {
    // the optimizer's bundles are dependencies wherever the app keeps
    // them: a custom `cacheDir` is outside every `node_modules`
    this.cached = cacheDirRe(config.cacheDir)
    this.dependencyFilter.id.include.splice(
      1,
      Infinity,
      cacheDirRe(config.cacheDir, true),
    )
    this.ownExclude.splice(2, Infinity, this.cached)
    const { startConfig, resolvedStartConfig } = this.opts.getConfig()
    const ip = resolveImportProtectionConfig(startConfig.importProtection, {
      root: config.root,
      srcDirectory: resolvedStartConfig.srcDirectory,
      mode: config.command === 'build' ? 'build' : 'dev',
    })
    this.ip = ip
    const untested = untestedDependencyIds(ip)
    // (an empty `include` would match every id)
    this.untestedDependencyFilter.id.include.splice(
      0,
      Infinity,
      ...(untested.length > 0 ? untested : [MATCHES_NO_ID]),
    )
    this.dependencyFilter.id.exclude.splice(1, Infinity, ...untested)
    const text = dependencyTextFilter(ip)
    if (text) {
      this.dependencyFilter.code = text
    } else {
      delete this.dependencyFilter.code
    }
  }

  /** Whether a module path is a dependency's: under `node_modules`, or the optimizer's bundle (`cacheDir`). */
  isDependency(path: string): boolean {
    return NODE_MODULES_RE.test(path) || this.cached.test(path)
  }

  /**
   * Whether the client may not inline a file as a `data:` URL: import
   * protection denies its bytes (`ImportProtection.bytesRule`: its file
   * rule, or a server-only marker its text mentions), so it stays an
   * emitted asset, which the build judges (`generateBundle`).
   */
  keepsAssetFile(file: string, content: Uint8Array): boolean {
    const ip = this.ip
    if (!ip) {
      return false
    }
    const path = normalizePath(file)
    return (
      bytesRule(ip, 'client', path, () =>
        Buffer.from(content).toString('utf8'),
      ) !== null
    )
  }

  /** The session of a builder's run (Start's `buildApp`) or of a dev server (`configureServer`). */
  sessionOfRun(
    environments: Record<string, Environment>,
    config: ResolvedConfig,
    server: ViteDevServer | null,
  ): Session {
    return this.runs.ofRun(environments, config, server)
  }

  /** The session of an environment's run (`ViteRunSessions.of`). */
  sessionOf(environment: Environment): Session {
    return this.runs.of(environment)
  }

  /**
   * Whether the compiler compiles the script module `id` of a compiler
   * environment, whose text is `code` (its session's compile scope); without
   * a known run, any script.
   */
  compiles(environment: Environment, id: string, code: string): boolean {
    const s = this.runs.peek(environment)
    return !s || s.start.compiles(identify(id).path, code)
  }

  /** Dev: the server of `environment` closed (Vite closes each environment's plugins): its session stops listening. */
  closeServer(environment: Environment): void {
    const s = this.runs.peek(environment)
    for (const dispose of s?.disposers.splice(0) ?? []) {
      dispose()
    }
  }

  /**
   * `build --watch`: an environment's watcher closed. Once every watcher of
   * the run closed, the sentinel's directory goes.
   */
  closeWatcher(environment: Environment): void {
    const s = this.runs.peek(environment)
    if (!s) {
      return
    }
    s.watching.delete(environment.name)
    if (s.watching.size === 0 && s.sentinel) {
      rmSync(path.dirname(s.sentinel), { recursive: true, force: true })
      s.sentinel = null
    }
  }

  envOf(name: string): ViteStartEnvironment | undefined {
    return this.opts.environments.find((e) => e.name === name)
  }

  private createSession(
    config: ResolvedConfig,
    server: ViteDevServer | null,
  ): Session {
    const cached = this.cached
    const { startConfig, resolvedStartConfig } = this.opts.getConfig()
    const virtualLoaders: Session['virtualLoaders'] = new Map()
    const s: Session = {
      start: new StartCompilerSession({
        framework: this.opts.framework,
        mode: config.command === 'build' ? 'build' : 'dev',
        readers: server ? new ReaderMap() : undefined,
        root: config.root,
        srcDirectory: resolvedStartConfig.srcDirectory,
        environments: this.opts.environments,
        providerEnv: this.opts.providerEnvName,
        rsc: this.opts.rsc,
        generateFunctionId: this.opts.generateFunctionId,
        codeSplittingOptions: startConfig.router.codeSplittingOptions,
        // (Vitest's server has no hot API)
        hmrStyle: isVitestRun(config) ? null : 'vite',
        importProtection: startConfig.importProtection,
        isEntry: (p) => this.entriesOf(s).has(normalizePath(p)),
        routes: new RouteRegistryView(this.opts.routerPluginContext),
        readFile: (file) => fs.readFile(file, 'utf8').catch(() => null),
        // (a load that throws is no evidence of a missing module: the raw
        // facts read it again at the next ask)
        loadVirtual: async (id, env) => {
          const load = virtualLoaders.get(env)
          return load ? load(id) : null
        },
        // pre-bundled dependencies, in the app's `cacheDir` (a Start library
        // declaring the framework as a peer is never pre-bundled): what the
        // optimizer metadata maps back to a source entry is read there
        // (`unoptimizedDependency`)
        opaque: (p) => cached.test(normalizePath(p)),
      }),
      bundledDev: !!config.experimental.bundledDev,
      server,
      virtualLoaders,
      virtualWaits: createVirtualWaits(),
      clientBuild: null,
      providerListed: null,
      embedded: new Map(),
      sentinel: undefined,
      watching: new Set(),
      clientBuilding: null,
      devWarned: new Set(),
      disposers: [],
    }
    if (server) {
      // a registry change (the generator published new route ids) re-plans
      // the route modules concerned: the server's own listener
      s.disposers.push(
        onRoutesChanged(this.opts.routerPluginContext, (next, previous) => {
          invalidateRegistry(this, s, changedRoutePaths(next, previous))
        }),
      )
    }
    return s
  }

  /** The app's entry ids: traces of dev reports start at them (lazily: the entries are resolved after `config`). */
  entriesOf(s: Session): Set<string> {
    let entries = this.entries.get(s)
    if (!entries) {
      const { resolvedStartConfig } = this.opts.getConfig()
      const { entryPaths } = this.opts.resolveEntries()
      entries = new Set([resolveViteId(DEV_CLIENT_ENTRY), DEV_CLIENT_ENTRY])
      for (const p of [
        resolvedStartConfig.routerFilePath,
        resolvedStartConfig.startFilePath,
        entryPaths.client,
        entryPaths.server,
        entryPaths.router,
        entryPaths.start,
      ]) {
        if (p) {
          entries.add(normalizePath(p))
        }
      }
      this.entries.set(s, entries)
    }
    return entries
  }

  /**
   * Host services bound to one hook context (`compiling`: the id a transform
   * compiles; a build's compile of a virtual module fails a wait on a
   * virtual text that would never end).
   */
  hostFor(
    s: Session,
    environment: Environment,
    resolve: AnalysisResolve,
    compiling?: string,
  ): HostServices {
    const ask =
      optimizerQuietResolve(
        environment,
        this.compilerPlugins.get(environment.name),
      ) ?? resolve
    const host = s.start.host(async (specifier, importer) => {
      // a resolver that throws (a package with no export for this
      // environment's conditions, e.g. only `node`) couldn't resolve the
      // specifier, as Rspack's resolver answers: the bundler decides on the
      // import, failing if it keeps it
      // (Vite's resolve skips the calling plugin's own hook by default)
      const r = await ask(specifier, importer).catch(() => null)
      if (!r) {
        return null
      }
      return {
        id: unoptimizedDependency(environment, r.id),
        external: r.external === true || typeof r.external === 'string',
      }
    })
    if (compiling !== undefined && environment.mode === 'build') {
      const subject = identify(compiling).canonicalId
      if (isVirtualId(subject)) {
        host.awaitVirtual = s.virtualWaits.of(environment.name, subject)
      }
    }
    return host
  }

  /**
   * The one setter of the run's client-build record (`ClientBuilds`): the
   * record of `output`, with the server functions the build references (its
   * compiles are done) and those its emitted code calls, or none. Then
   * `build --watch`: a server build that embedded another client build is
   * built again by its own watcher, whichever of the two watchers runs
   * first (the sentinel it watches is written).
   */
  setClientBuild(environment: Environment, output: ClientOutput | null): void {
    const s = this.sessionOf(environment)
    if (output) {
      const referenced = new Map<string, ServerFnEntry>()
      for (const e of s.start.registry
        .entries()
        .filter((entry) => entry.clientReferenced)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
        referenced.set(e.id, e)
      }
      const callable = s.start.clientCallable(output.codes)
      s.clientBuild = {
        // (read by `build --watch` only)
        digest:
          s.watching.size > 0
            ? clientBuildDigest(output.manifest, referenced, callable)
            : '',
        manifest: output.manifest,
        referenced,
        callable,
      }
    } else {
      s.clientBuild = null
    }
    this.followClientBuild(s, environment)
  }

  /**
   * `build --watch`: a server build that embedded another client build than
   * the last one is built again (the sentinel is written). At a client
   * build's bundle, and at the end of each server build: Rolldown watches a
   * build's files once it ended, so a write while a server's first build
   * ran went unseen.
   */
  private followClientBuild(s: Session, environment: Environment): void {
    const digest = s.clientBuild?.digest ?? ''
    if (
      s.sentinel &&
      [...s.embedded.values()].some((digests) =>
        [...digests].some((embedded) => embedded !== digest),
      )
    ) {
      writeSentinel(s.sentinel, digest, environment)
    }
  }

  /**
   * `build --watch`: follows an environment's watcher (Start's `buildApp`):
   * the client's build running now (`Session.clientBuilding`); the end of
   * a server environment's build (`followClientBuild`).
   */
  followWatcher(
    environment: Environment,
    watcher: Rolldown.RolldownWatcher,
  ): void {
    const s = this.sessionOf(environment)
    const client = this.envOf(environment.name)?.type === 'client'
    if (client) {
      // (a watcher closed while it builds reports no end of that build)
      watcher.on('close', () => {
        s.clientBuilding?.end()
        s.clientBuilding = null
      })
    }
    watcher.on('event', (event) => {
      if (!client) {
        if (event.code === 'END') {
          this.followClientBuild(s, environment)
        }
      } else if (event.code === 'BUNDLE_START' && !s.clientBuilding) {
        let end!: () => void
        const ended = new Promise<void>((resolve) => (end = resolve))
        s.clientBuilding = { ended, end }
      } else if (event.code === 'BUNDLE_END' || event.code === 'ERROR') {
        s.clientBuilding?.end()
        s.clientBuilding = null
      }
    })
  }

  /**
   * A module of a server environment's build embeds the run's client build
   * (null: none built in this run). `build --watch`: once the client's
   * running build ended (`Session.clientBuilding`); the module watches the
   * sentinel, and the digest is noted as the server build's (none built yet,
   * e.g. a client whose first build failed, is a digest of its own: the
   * client's first build rebuilds the server).
   */
  async embedClientBuild(
    ctx: EmbeddingContext,
  ): Promise<ClientBuildRecord | null> {
    const s = this.sessionOf(ctx.environment)
    if (ctx.meta.watchMode) {
      await s.clientBuilding?.ended
    }
    const record = s.clientBuild
    if (ctx.meta.watchMode) {
      const digest = record?.digest ?? ''
      if (s.sentinel === undefined) {
        s.sentinel = makeSentinel(digest, ctx.environment)
      }
      if (s.sentinel) {
        ctx.addWatchFile(s.sentinel)
      }
      let digests = s.embedded.get(ctx.environment.name)
      if (!digests) {
        digests = new Set()
        s.embedded.set(ctx.environment.name, digests)
      }
      digests.add(digest)
    }
    return record
  }

  /** Whether `env` is a server-fn provider of its own (RSC), not the SSR environment. */
  /** Whether an environment's build is the RSC plugin's scan, which builds it again (`isRscScanBuild`). */
  async isScanBuild(environment: { config: ResolvedConfig }): Promise<boolean> {
    return (await this.opts.isRscScanBuild?.(environment.config)) === true
  }

  isSeparateProvider(env: ViteStartEnvironment): boolean {
    return !this.ssrIsProvider && env.name === this.opts.providerEnvName
  }

  /**
   * A hook context's sink of a compile's diagnostics (`ctx.error` throws).
   * `mapped`: the positions are the original file's (a compile of another
   * plugin's output). The dev server's hook context maps a `loc` through
   * the module's combined source map itself: there, `loc` is the position
   * in `code`.
   */
  diagnosticSink(
    s: Session,
    ctx: DiagnosticContext,
    filePath: string,
    code: string,
    mapped: boolean,
  ): StartDiagnosticSink {
    // a Vue SFC's refusals are positioned in the SFC (`at`), not in `code`
    const frameOf = mapped ? null : code
    const name = displayPath(filePath, s.start.opts.root)
    // Vite's dev transform context maps `loc` through the module's source
    // map; bundled dev's (Rolldown's) does not
    const dev = s.start.opts.mode === 'dev' && !s.bundledDev
    const log = (
      d: Diagnostic,
      at: DiagnosticPosition | undefined,
      generated?: DiagnosticPosition,
    ) =>
      dev && generated
        ? // Vite maps the position in `code` back to the SFC itself
          viteLog(d.message, generated, code, name, filePath, true)
        : viteLog(d.message, at, frameOf, name, filePath, dev)
    return {
      error: (d, at, generated) => ctx.error(log(d, at, generated)),
      // (a warning of a bundle's source names that module: Vite prints it)
      warn: (d, at, generated, module) =>
        ctx.warn(
          module === undefined
            ? log(d, at, generated)
            : { message: d.message, id: module },
        ),
    }
  }

  /** The Start packages the host bundles, for a compile's package-use warnings (`StartCompilerSession.diagnose`'s `reach`). */
  packageReach(filePath: string, code: string): StartPackageReach | undefined {
    return this.startPackageRoots
      ? {
          roots: this.startPackageRoots,
          original: bundleOriginal(this.cached, filePath, code),
        }
      : undefined
  }

  /**
   * Keeps an answer of the session (`StartCompilerSession.transform`: the
   * main and late passes', `script`, and the asset load's) while Vite keeps
   * it (`kept`, read before each write): the server functions of a script's
   * env module or provider output (a split, shared or hydrate output
   * declares none), import protection's importer record (a passthrough
   * retires it), the warnings, each claimed in the run's ledger, then the
   * reports, and the reports whose importers the graph (or the judged
   * edges) can reach now are printed before the module is served (a host
   * completion event, no microtask polling). A compile error keeps the
   * module's last record.
   */
  async applyAnswer(
    s: Session,
    env: ViteStartEnvironment,
    id: string,
    script: ReturnType<typeof identify> | null,
    { outcome, record, reports }: Answered,
    kept: () => boolean,
    warn?: StartDiagnosticSink['warn'],
  ): Promise<void> {
    if (!kept() || (outcome.kind === 'failed' && outcome.errors.length > 0)) {
      return
    }
    const derived = script?.derived?.kind
    if (
      script &&
      (derived === undefined || derived === 'provider' || derived === 'handler')
    ) {
      s.start.registry.set(env, registryId(s, script.canonicalId), record.fns)
    }
    const ipEnv = s.start.ip?.env(env.name)
    if (outcome.kind === 'passthrough') {
      ipEnv?.retire(id)
    } else if (record.ip) {
      ipEnv!.commit(id, record.ip)
    }
    if (warn) {
      for (const w of [...record.packageWarnings, ...record.warnings]) {
        if (w.claim()) {
          warn(w.d, w.at, w.generated, w.module)
        }
      }
    }
    await runReports(reports, kept)
    ipEnv?.reporter?.flush()
  }
}

/**
 * A module's key in the server-fn registry: in dev, its canonical id without
 * the version query Vite's dev server gives the client's ids of an installed
 * package it does not pre-bundle (`?v=<hash>`, renewed by a
 * re-optimization), which SSR's ids lack: one module (D-19 refuses two). A
 * build has no such query: an app's own `?v=` is a variant like any query.
 */
export function registryId(s: Session, canonicalId: string): string {
  const q = canonicalId.indexOf('?')
  // (a canonical query never ends in `?` or `&`: only the removal leaves one)
  return q === -1 || s.start.opts.mode !== 'dev'
    ? canonicalId
    : canonicalId.slice(0, q) +
        canonicalId
          .slice(q)
          .replace(VERSION_QUERY_RE, '$1')
          .replace(/[?&](?=#|$)/, '')
}

const VERSION_QUERY_RE = /([?&])v=[^&#]*&?/

/** A hook context that reports a compile's diagnostics (`ctx.error` throws). */
interface DiagnosticContext {
  environment: Environment
  warn: (w: {
    message: string
    id?: string
    loc?: { file: string; line: number; column: number }
  }) => void
  error: (e: {
    message: string
    id?: string
    loc?: { file: string; line: number; column: number }
  }) => never
}

/**
 * Writes the sentinel. A failed write (its directory gone) leaves the
 * server's build as it is: it is the environment's logger's to print, not
 * the client build's to fail. The directory is never made again: under a
 * name others can see, it would no longer be the run's own.
 */
function writeSentinel(
  sentinel: string,
  digest: string,
  environment: Environment,
): void {
  try {
    writeFileSync(sentinel, digest)
  } catch (error) {
    environment.logger.warn(
      `[tanstack-start] the server build no longer follows the client's builds: writing ${sentinel} failed (${String(error)}). The server's documents may keep naming the client's older files; restart the watch build.`,
    )
  }
}
