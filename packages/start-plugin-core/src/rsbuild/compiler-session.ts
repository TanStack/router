/**
 * Start's Rspack host of the compiler core on Rsbuild (see the core's
 * README.md, "Hosts"): the compile environments of each compiler (one per
 * Rsbuild environment, and one per Rspack layer of the server compiler whose
 * modules compile apart: RSC's `rsc`; `envOf` is the one reader of a
 * module's layer); the loader implementation compiling every id (env and
 * derived) of a module of a compile environment through the shared Start
 * session (`compiler/session.ts`), from one `pre` loader per compiler
 * (`compiler-loader.ts`); the server-fn facts and each module's record,
 * its plan's read list, which its compiler's check asks again
 * (`ModuleRecords`: the bundler lists the changed paths; a module depends
 * on no file but its own, its resolutions' missed paths and manifests),
 * kept in `buildInfo` where the cache outlives the process; and the intake
 * of file events and registry changes. The
 * Rspack hooks live in `host-plugin.ts`; this module is bundler-API free
 * except for the loader context shape.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ModuleRecords,
  composeLoaderMap,
  count,
  identify,
  isAnalyzableSpecifier,
  langFromId,
  loaderText,
  locatedDiagnostic,
  normalizePath,
  pathOfId,
  webpackResourceId,
} from '@tanstack/router-utils/compiler'
import { StartCompilerSession } from '../compiler/session'
import { isVueSfc } from '../compiler/vue'
import { resolverManifest } from '../server-fns/resolver'
import { rspackEdgeModuleIds } from '../import-protection/edge-modules'
import {
  RSBUILD_ENVIRONMENT_NAMES,
  RSBUILD_RSC_LAYERS,
  RSBUILD_RSC_LAYER_RESOLVE,
} from './planning'
import { runsAgainLater } from './vue'
import { GeneratedIndex } from './generated-module'
import {
  FOUND_WARNINGS_PART,
  IMPORT_PROTECTION_PART,
  PACKAGE_USE_PART,
  READS_PART,
  SERVER_FNS_PART,
  holdsParts,
  partOf,
  putParts,
} from './module-record'
import type {
  ModuleOutcome,
  StartCompilerEnvironment,
  StartCompilerSessionOptions,
  TransformHooks,
} from '../compiler/session'
import type { LoaderChainLike } from './vue'
import type { EdgeModuleListener } from '../import-protection/session'
import type { DevViolationError } from '../import-protection/report'
import type { ImportRewrite } from '../planners/edges'
import type { ServerFnFact } from '../server-fns/registry'
import type { Rspack } from '@rsbuild/core'
import type {
  DependencyFingerprint,
  HostServices,
  IdleCompilerLike,
  InputSourceMap,
  LocatedDiagnostic,
  LocatedDiagnosticsOptions,
  PlanReads,
  RecordMapText,
} from '@tanstack/router-utils/compiler'

/**
 * The type of an emitted asset, read from its path before any query
 * (`[name].js?v=[contenthash]`): the full name stays its key and URL.
 * JavaScript: the assets whose server-fn ids the host patches, whose code
 * decides the callable set, and that the manifest lists.
 */
export function assetType(name: string): 'js' | 'css' | undefined {
  const path = name.split('?', 1)[0]!
  return /\.[cm]?js$/.test(path)
    ? 'js'
    : path.endsWith('.css')
      ? 'css'
      : undefined
}

/** A warning a module's compile found, with its position: the record's part the seal reports from (`FOUND_WARNINGS_PART`). */
export interface FoundWarning {
  message: string
  code?: string
  line?: number
  column?: number
}

/**
 * How the loader reports a compile's diagnostics, and the `buildInfo` field
 * holding them with their positions (`LocatedDiagnostic`), in the order they
 * were reported: Rspack keeps no location of a loader's warning or error, so
 * the host plugin gives them one after the seal (`locateDiagnostics`).
 */
export const LOCATED_DIAGNOSTICS: LocatedDiagnosticsOptions = {
  field: 'tanstack.start.diagnostics',
  errorName: 'TanStackStartCompilerError',
  warningName: 'TanStackStartCompilerWarning',
  tag: '[tanstack-start]',
  failureName: 'TanStackStartCompilerError',
  // Start builds through Rsbuild, which prints a located error's `file`
  fileOfDerived: true,
}

export interface ServerFnBuildInfo {
  version: 4
  canonicalId: string
  facts: Array<ServerFnFact>
}

/**
 * What a module's compile leaves on the module (`buildInfo`, which Rspack
 * persists and restores with it): the parts of one loader run's outcome,
 * written at its one exit (`StartRsbuildCompilerSession.record`, the
 * session's sink). Each part is a field of its own (Rspack converts a field
 * value by value: a reader of one part reads that part).
 */
interface BuildInfoParts {
  /** What the module's compile read (`READS_PART`: its read list as JSON, `persisted`), on a compiler whose cache outlives the process. */
  reads?: string
  /** The server functions the module declares as it is served (`SERVER_FNS_PART`); a provider module's always, also none. */
  fns?: ServerFnBuildInfo
  /** The errors that fail the module, located (`LOCATED_DIAGNOSTICS`). */
  errors?: Array<LocatedDiagnostic>
  /** The warnings the compile found (`FOUND_WARNINGS_PART`). */
  found?: Array<FoundWarning>
  /** A Start use in a package (`PACKAGE_USE_PART`). */
  packageUse?: boolean
  /** Import protection's record of the module (`ImportProtectionEnv.buildInfoOf`). */
  ip?: { key: string; value: unknown } | null
}

/**
 * Whether a compiler checks records (`ModuleRecords`): it watches, or its
 * cache outlives the process. Only then does a compile record what it read,
 * and its resolutions' missed paths become the module's.
 */
export function checksRecords(compiler: CompilerState): boolean {
  return compiler.persistsModules || compiler.watcher?.watchMode === true
}

/** Whether a module's `buildInfo` holds a record of Start's (`StartRsbuildCompilerSession.record`). */
export function holdsRecord(buildInfo: Record<string, unknown>): boolean {
  return LOCATED_DIAGNOSTICS.field in buildInfo || holdsParts(buildInfo)
}

/** Rsbuild `source.transformImport` entries (the array form) the host predicts, so the file and
 * marker rules judge the rewritten import's target. */
export interface TransformImportRule {
  libraryName: string
  libraryDirectory?: string
  customName?: string | ((member: string) => string | undefined)
  camelToDashComponentName?: boolean
  ignoreEsComponent?: Array<string>
}

/**
 * The compile environment of the server compiler's RSC layer (RSC on):
 * where server components render, Start's server-fn provider; the name
 * reports and import protection's callbacks give it (`info.env`).
 */
export const RSBUILD_RSC_ENVIRONMENT = 'rsc'

/** Between a compiler's name and a user layer's in the key of the layer's compile environment (`envOf`). */
const USER_LAYER_SEPARATOR = ':'

/** The Start session's options an Rsbuild plugin gives (the rest is the Rsbuild host's): `environments`, its compilers'. */
type StartRsbuildSessionOptions = Omit<
  StartCompilerSessionOptions,
  | 'providerEnv'
  | 'hmrStyle'
  | 'edgeModuleIds'
  | 'readFile'
  | 'loadVirtual'
  | 'label'
>

/** What Rspack's resolver looked at for a resolution (its answer's lists, by reference). */
export interface ResolverSeen {
  fileDependencies?: ReadonlyArray<string>
  missingDependencies?: ReadonlyArray<string>
}

/**
 * A resolution of a read list (`HostServices.resolve`'s `seen` until its
 * plan's record is made) and, where they differ from its file, the real
 * file its path leads to and the linked paths it went through (`reads`).
 */
type RecordedResolution = Extract<
  DependencyFingerprint,
  { kind: 'resolution' }
> & { present?: string | null; links?: Array<string> }

/** What the loader implementation uses of Rspack's loader context. */
interface LoaderContextLike extends LoaderChainLike {
  resource: string
  resourcePath: string
  sourceMap?: boolean
  addDependency: (file: string) => void
  addMissingDependency: (file: string) => void
  emitWarning: (error: Error) => void
  _module?: {
    buildInfo?: Record<string, unknown>
    layer?: string | null
    type?: string
  }
  _compiler?: { isChild: () => boolean }
}

/** A module's record key (`recordKey`): its compile environment and resource, a child compiler's module apart. */
interface RecordKey {
  key: string
  child: boolean
  env: string
  /** The module's id (`canonicalResource`). */
  id: string
}

interface LoaderResult {
  code: string | Buffer
  map: unknown
}

export interface LoaderOptions {
  /** The loader's compiler (its Rsbuild environment). */
  environment: string
  /** `late`: the J6-only pass over the JS output of a non-JS module
   * (`.vue`, `.mdx`: Tier 0 only, with a host-supplied language). */
  pass?: 'late' | 'edge' | 'asset'
}

/** What a compiler (an Rsbuild environment) owns for every compile environment it builds. */
interface CompilerState {
  /** The Rsbuild environment. */
  name: string
  type: 'client' | 'server'
  transformImport: Array<TransformImportRule>
  /** Where the file's text goes when the module map names it without it (host: `emittedMapTexts`). */
  recordMapText: RecordMapText | null
  /**
   * Whether the compiler's cache outlives the process (Rspack's persistent or
   * filesystem cache): another process restores its modules (Rspack copies
   * a module's custom `buildInfo` into the module at every build while any
   * cache is on).
   */
  persistsModules: boolean
  /** The Rspack compiler, once its plugin applied: whether it watches (`checksRecords`). */
  watcher: { readonly watchMode: boolean } | null
  /** Whether the compiler's resolver keeps symbolic links (`resolve.symlinks: false`): `present` is then a real path. */
  keepsLinks: boolean
  /** The compiler's records of its modules (one per run: `begin`). */
  records: ModuleRecords | null
  /** The compile environments whose modules it builds, by key (its own first). */
  envs: Map<string, EnvState>
}

/** A compile environment of a compiler (`StartCompilerEnvironment`: its key is `name`). */
export interface EnvState extends StartCompilerEnvironment {
  compiler: CompilerState
  /** The rule `resolve` options its layer's modules resolve with, over the compiler's (RSC: `RSBUILD_RSC_LAYER_RESOLVE`). */
  resolve: Rspack.RuleSetRule['resolve'] | undefined
  /**
   * The modules the loader compiled in the current compilation, by resource
   * (host: cleared at `thisCompilation`). The compiler's only: a child
   * compiler's (a worker's) module of the same resource and environment is
   * another module, and the compiler's own one may be restored from the
   * persistent cache (its readers walk the compiler's compilation).
   */
  compiled: Set<string>
}

/**
 * The session the environment compilers of one Rspack compiler share (a
 * `build()` of the Rsbuild instance, its dev server, or the compiler of its
 * `createCompiler()`), and the owner of its production runs (`beginRun`).
 */
export class StartRsbuildCompilerSession {
  /**
   * The bundler-free Start session (caches, import protection, registry,
   * warnings, compiles): the current production run's (`beginRun`), or the
   * watch session's.
   */
  start!: StartCompilerSession
  /** The compilers, by Rsbuild environment. */
  readonly compilers = new Map<string, CompilerState>()
  /** The compile environments, by key. */
  readonly envs = new Map<string, EnvState>()
  /** Readers of files through the compilers' input file systems (virtual modules included), by compiler. */
  readonly inputFileSystems = new Map<
    string,
    (file: string) => Promise<string | null>
  >()
  /**
   * The resolver of each compiler, for its environments' compiles and
   * invalidations: the one a loader's `getResolve()` gives, asked outside
   * any loader (Rspack would record every file it looks at as a dependency
   * of the module compiling).
   */
  readonly resolvers = new Map<
    string,
    (
      importerDir: string,
      specifier: string,
      /** A layer environment's rule options over the compiler's (`hostFor`). */
      options: Rspack.RuleSetRule['resolve'],
    ) => Promise<{ id: string; seen: ResolverSeen | undefined } | null>
  >()
  /** RSC on: the server compiler's RSC layer is the `rsc` environment. */
  private readonly rscEnabled: boolean
  /** Whether the constructor created the Start session. */
  private started = false
  /** The Start session's options (`begin`): every run's are the same. */
  private readonly startOptions: StartRsbuildSessionOptions
  /** The Rspack compilers (`registerCompiler`), whose records each run makes again. */
  private readonly idleCompilers = new Map<string, IdleCompilerLike>()
  /** What is told of an import-protection edge module each run defines (`onEdgeModule`). */
  private readonly edgeModuleListeners: Array<EdgeModuleListener> = []
  /**
   * The production run in progress (`beginRun`): the compilers that started
   * it, and its preparation.
   */
  private run: { compilers: Set<string>; ready: Promise<void> } | null = null

  constructor(opts: StartRsbuildSessionOptions) {
    this.rscEnabled = opts.rsc !== undefined
    this.startOptions = opts
    for (const { name, type } of opts.environments) {
      const compiler: CompilerState = {
        name,
        type,
        transformImport: [],
        recordMapText: null,
        persistsModules: false,
        watcher: null,
        keepsLinks: false,
        records: null,
        envs: new Map(),
      }
      this.compilers.set(name, compiler)
      this.addEnv({ name, type }, compiler, undefined)
      if (this.rscEnabled && name === RSBUILD_ENVIRONMENT_NAMES.server) {
        this.addEnv(
          {
            name: RSBUILD_RSC_ENVIRONMENT,
            type,
            // (the RSC plugin adds the SSR layer's module of a client
            // reference the RSC layer imports)
            clientReferencesInto: name,
          },
          compiler,
          RSBUILD_RSC_LAYER_RESOLVE,
        )
      }
    }
    this.begin()
    this.started = true
  }

  /**
   * A new bundler-free session and what is built on it: knows nothing a
   * compile read, as in a new process (the compile environments found so
   * far, a user layer's included, and the compilers stay).
   */
  private begin(): void {
    const environments: Array<StartCompilerEnvironment> = [
      ...this.envs.values(),
    ].map(({ name, type, publicName, clientReferencesInto }) => ({
      name,
      type,
      publicName,
      clientReferencesInto,
    }))
    this.start = new StartCompilerSession({
      ...this.startOptions,
      environments,
      // the SSR environment provides the server functions; under RSC, the
      // RSC layer's
      providerEnv: this.rscEnabled
        ? RSBUILD_RSC_ENVIRONMENT
        : RSBUILD_ENVIRONMENT_NAMES.server,
      hmrStyle: 'webpack',
      edgeModuleIds: rspackEdgeModuleIds(
        `${normalizePath(this.startOptions.root)}/node_modules/.virtual/tanstack-start/import-protection`,
      ),
      // (the host plugin's `finishMake` closure; dev reports at `finishModules`)
      settlesImportVerdicts: true,
      // (from each compilation's modules, restored ones included: `host-plugin.ts`)
      packageUseAtSeal: true,
      // (the host plugin's fold at `finishMake`, the one writer of the registry)
      serverFnsAtSettlement: true,
      readFile: (file) => this.readFile(file),
      // our virtual modules go through `readFile`
      loadVirtual: () => Promise.resolve(null),
    })
    for (const listener of this.edgeModuleListeners) {
      this.start.ip?.onEdgeModule(listener)
    }
    for (const [name, compiler] of this.idleCompilers) {
      this.newRecords(name, compiler)
    }
    this.hosts.clear()
    this.realPaths.clear()
    this.missing.clear()
    this.reportedWarnings.clear()
    this.sealed.clear()
    for (const env of this.envs.values()) {
      env.compiled = new Set()
    }
  }

  /**
   * A production run's start in one of its environment compilers (their
   * `run`, whoever runs the compiler: Rsbuild's `build()`, or a program
   * running the compiler of `createCompiler()`, maybe again): the first
   * compiler to start a run begins it, which `prepare`s it once (the route
   * generation); the others wait for that. Rspack reports no file events
   * between two runs of a compiler, so a run after another begins as a new
   * process does (`begin`): nothing an earlier run read or released
   * decides anything (an `allowImport` grant of a released environment, a
   * module's facts).
   */
  beginRun(compiler: string, prepare: () => Promise<void>): Promise<void> {
    if (!this.run || this.run.compilers.has(compiler)) {
      if (this.run) {
        this.begin()
      }
      this.run = { compilers: new Set(), ready: prepare() }
    }
    this.run.compilers.add(compiler)
    return this.run.ready
  }

  /** Tells `listener` of each import-protection edge module a compile defines, in every run. */
  onEdgeModule(listener: EdgeModuleListener): void {
    this.edgeModuleListeners.push(listener)
    this.start.ip?.onEdgeModule(listener)
  }

  /** A compile environment of `compiler`, known from here on (the session's). */
  private addEnv(
    env: StartCompilerEnvironment,
    compiler: CompilerState,
    resolve: Rspack.RuleSetRule['resolve'] | undefined,
  ): EnvState {
    const state: EnvState = { ...env, compiler, resolve, compiled: new Set() }
    this.envs.set(env.name, state)
    compiler.envs.set(env.name, state)
    // (the constructor's are in the options of the session it begins)
    if (this.started) {
      this.start.addEnvironment(env)
      for (const listener of this.listeners.get(compiler.name) ?? []) {
        listener(state)
      }
    }
    return state
  }

  /** By compiler, what is told of a compile environment found after the session started (`onEnvironment`). */
  private readonly listeners = new Map<string, Array<(env: EnvState) => void>>()

  /** Tells `listener` of each compile environment of `compiler` found from here on (a user layer's). */
  onEnvironment(compiler: string, listener: (env: EnvState) => void): void {
    const list = this.listeners.get(compiler)
    if (list) {
      list.push(listener)
    } else {
      this.listeners.set(compiler, [listener])
    }
  }

  /** A compiler (an Rsbuild environment). */
  compiler(name: string): CompilerState {
    const compiler = this.compilers.get(name)
    if (!compiler) {
      throw new Error(`[tanstack-start] unknown Rsbuild environment "${name}"`)
    }
    return compiler
  }

  /** A compile environment, by key. */
  env(key: string): EnvState {
    const env = this.envs.get(key)
    if (!env) {
      throw new Error(`[tanstack-start] unknown compile environment "${key}"`)
    }
    return env
  }

  /**
   * The compile environment of a module of `compiler` in Rspack layer
   * `layer`: the one reader of a module's layer. The server compiler's RSC
   * layer (RSC on) is `rsc`; its SSR layer and no layer are the compiler's
   * own; any other layer (a user's rule) is one of its own, which resolves
   * with the compiler's base options (a rule's own `resolve` does not reach
   * the compiler's resolver) and which reports call by the compiler's name.
   * A child compiler's module (a worker's) maps as its parent's.
   */
  envOf(compiler: string, layer: string | null | undefined): EnvState {
    const c = this.compiler(compiler)
    if (
      !layer ||
      (this.rscEnabled &&
        compiler === RSBUILD_ENVIRONMENT_NAMES.server &&
        layer === RSBUILD_RSC_LAYERS.ssr)
    ) {
      return c.envs.get(compiler)!
    }
    if (
      this.rscEnabled &&
      compiler === RSBUILD_ENVIRONMENT_NAMES.server &&
      layer === RSBUILD_RSC_LAYERS.rsc
    ) {
      return c.envs.get(RSBUILD_RSC_ENVIRONMENT)!
    }
    const key = `${compiler}${USER_LAYER_SEPARATOR}${layer}`
    return (
      c.envs.get(key) ??
      this.addEnv(
        { name: key, type: c.type, publicName: compiler },
        c,
        undefined,
      )
    )
  }

  /**
   * The compile environment of a key (`envOf`'s keys), known or not yet: a
   * persisted request of an importer restored in a new process names a user
   * layer's environment before any module of the layer was seen. Undefined
   * for a key no compiler of the session builds.
   */
  envOfKey(key: string): EnvState | undefined {
    const known = this.envs.get(key)
    if (known) {
      return known
    }
    const at = key.indexOf(USER_LAYER_SEPARATOR)
    const compiler = at > 0 ? key.slice(0, at) : null
    return compiler !== null && this.compilers.has(compiler)
      ? this.envOf(compiler, key.slice(at + 1))
      : undefined
  }

  /**
   * The compile environment of a module of `compiler` (an inner module of a
   * concatenation: `holder`'s layer when it has none): a Start edge module's
   * is the one its id names, wherever a user's rule puts the file (a
   * `.mjs` rule's layer); any other module's that of its layer (`envOf`).
   */
  envOfModule(
    compiler: string,
    module: { resource?: string; layer?: string | null },
    holder: { layer?: string | null } = module,
  ): EnvState {
    const ref = module.resource
      ? this.start.ip?.ids.parse(module.resource)
      : null
    return (
      (ref && this.envOfKey(ref.env)) ||
      this.envOf(compiler, module.layer ?? holder.layer)
    )
  }

  /** The compile environments a compiler builds (its own first). */
  envsOf(compiler: string): Iterable<EnvState> {
    return this.compiler(compiler).envs.values()
  }

  /** The compiler that builds a compile environment's modules (its virtual files, resolver, input file system). */
  compilerOf(key: string): string | undefined {
    return this.envs.get(key)?.compiler.name
  }

  /**
   * Reads a file: our virtual modules (`node_modules/.virtual/`) through the
   * compilers' input file systems, real files from the disk. At `watchRun` a
   * compiler's input file system holds a file it watches as fresh, keeps an
   * unwatched one it has read stale until its 60 s TTL (the disk is the truth of
   * an edited dependency), and cannot read Rspack's `VirtualModulesPlugin`
   * files: those reads miss and our virtual modules are missing to the raw
   * facts, unless a user replaced the file system (`webpack-virtual-modules`
   * with `useInputFileSystem`).
   */
  async readFile(file: string): Promise<string | null> {
    if (file.includes('/node_modules/.virtual/')) {
      for (const read of this.inputFileSystems.values()) {
        const text = await read(file)
        if (text !== null) {
          return text
        }
      }
      this.missing.add(file)
      return null
    }
    try {
      return await fs.promises.readFile(file, 'utf8')
    } catch {
      this.missing.add(file)
      return null
    }
  }

  /**
   * The modules (`<env>\0<resource>`, a child compiler's `<env>\0\0<resource>`)
   * whose `buildInfo` holds parts of Start's record (`record`), written by
   * their loader runs in this process or restored (`noteRestored`): the
   * host's index of its per-module store, as long-lived as the compilers'
   * modules (it outlives a run's Start session; the session's committed-id
   * set is another fact, its current commits). A loader exit touches the
   * `buildInfo` of a module with nothing to record only when the module is
   * in it (reading `buildInfo` creates it, for every module of the app
   * otherwise), and the readers below are its parts: added to by every
   * record, removed from only by a current one.
   */
  private readonly recorded = new Set<string>()

  /** Of `recorded`: the compiler's own modules whose record holds server functions (the registry's fold reads those). */
  readonly fnModules = new Set<string>()

  /** Of `recorded`: the modules whose latest compile found warnings (the seal pass reads those). */
  readonly warned = new Set<string>()

  /**
   * Of `recorded`: the modules whose latest compile recognised a Start use
   * in a package (`PACKAGE_USE_PART`): those the host's package warning
   * decides.
   */
  readonly packageUses = new Set<string>()

  /**
   * A module of compile environment `env` restored from the persistent cache
   * with the record of its latest compile (`buildInfo`, `holdsRecord`): the
   * index learns it, and its next compile in this process replaces it.
   * `child`: a child compiler's module (a worker's).
   */
  noteRestored(
    env: string,
    resource: string,
    buildInfo: Record<string, unknown>,
    child = false,
  ): void {
    const key = `${env}\0${child ? '\0' : ''}${resource}`
    this.recorded.add(key)
    if (!child && partOf(buildInfo, SERVER_FNS_PART) !== undefined) {
      this.fnModules.add(key)
    }
    if (partOf(buildInfo, FOUND_WARNINGS_PART) !== undefined) {
      this.warned.add(key)
    }
    if (partOf(buildInfo, PACKAGE_USE_PART) === true) {
      this.packageUses.add(key)
    }
  }

  /**
   * The one writer of a module's record: replaces what the module's
   * previous compile left with `outcome`, every part of it (a part the
   * outcome lacks is removed: Rspack keeps a custom `buildInfo` field of the
   * module's previous build in a rebuild). `child`: a child compiler's
   * module (a worker's), which is another module than the compiler's of the
   * same resource.
   */
  private record(
    ctx: LoaderContextLike,
    at: RecordKey,
    outcome: BuildInfoParts,
  ): void {
    const { key, child } = at
    const errors = outcome.errors ?? []
    const found = outcome.found ?? []
    const any =
      outcome.reads !== undefined ||
      outcome.fns !== undefined ||
      errors.length > 0 ||
      found.length > 0 ||
      outcome.packageUse === true ||
      !!outcome.ip
    const index = (set: Set<string>, holds: boolean) => {
      if (holds) {
        set.add(key)
      } else {
        set.delete(key)
      }
    }
    index(this.warned, found.length > 0)
    index(this.packageUses, outcome.packageUse === true)
    if (!child) {
      index(this.fnModules, outcome.fns !== undefined)
    }
    if (!any && !this.recorded.has(key)) {
      // (nothing to record, nothing recorded: `buildInfo` is not read)
      return
    }
    const buildInfo = ctx._module?.buildInfo
    if (!buildInfo) {
      return
    }
    index(this.recorded, any)
    count('recordWrites')
    if (errors.length > 0) {
      buildInfo[LOCATED_DIAGNOSTICS.field] = errors
    } else {
      delete buildInfo[LOCATED_DIAGNOSTICS.field]
    }
    putParts(buildInfo, {
      [READS_PART]: outcome.reads,
      [SERVER_FNS_PART]: outcome.fns,
      [FOUND_WARNINGS_PART]: found.length > 0 ? found : undefined,
      [PACKAGE_USE_PART]: outcome.packageUse === true ? true : undefined,
      [IMPORT_PROTECTION_PART]: outcome.ip?.value,
    })
  }

  /** Development: the warnings Rsbuild printed (`printed`), each once per dev session. A build remembers none: its report is its current compilations'. */
  private readonly reportedWarnings = new Set<string>()
  /**
   * Each compiler's current compilation, with the warnings its held
   * modules' records have (`warn`, each with the way to add it) and those it
   * carries. A warning is carried by one current compilation at a time:
   * Rsbuild prints the last compilation of each compiler once all of them
   * are done, a compiler that did not compile again included, and never a
   * compilation a newer one replaced. So a report has each warning once,
   * whichever compilers ran, and a compilation that is replaced takes
   * nothing with it: what it carried is open again (`warn`,
   * `finishWarnings`).
   */
  private readonly sealed = new Map<
    string,
    {
      compilation: object
      offered: Map<string, () => void>
      carried: Set<string>
    }
  >()

  /** A compiler's compilation starts; what the one before it held or carried is not this one's. */
  beginWarnings(compiler: string, compilation: object): void {
    this.sealed.set(compiler, {
      compilation,
      offered: new Map(),
      carried: new Set(),
    })
  }

  /**
   * `compiler`'s current compilation holds the warning `key` (a compiler
   * warning of a file, a package's, as it or one of its child compilations
   * seals; a report of the host's own: a custom server function id, a
   * closure that cannot settle); `add` adds it to the compilation. It is
   * added now, before the compilation emits, unless a current compilation
   * carries it or the dev session printed it.
   */
  warn(compiler: string, key: string, add: () => void): void {
    const own = this.sealed.get(compiler)
    // (every module of a file, and the file's module in each layer, records the file's warnings)
    if (own && !own.offered.has(key)) {
      own.offered.set(key, add)
      this.carry(own, key, add)
    }
  }

  private carry(
    one: { carried: Set<string> },
    key: string,
    add: () => void,
  ): void {
    if (this.reportedWarnings.has(key)) {
      return
    }
    for (const other of this.sealed.values()) {
      if (other.carried.has(key)) {
        return
      }
    }
    one.carried.add(key)
    add()
  }

  /**
   * As `compiler` finishes a compilation (before Rsbuild formats a report):
   * a warning whose carrier a newer compilation replaced since goes to a
   * current compilation that holds it, `compiler`'s first (one that finished
   * before takes it too: Rsbuild reads the warnings once every compiler is
   * done).
   */
  finishWarnings(compiler: string): void {
    const first = this.sealed.get(compiler)
    const others = [...this.sealed.values()].filter((one) => one !== first)
    for (const one of first ? [first, ...others] : others) {
      for (const [key, add] of one.offered) {
        this.carry(one, key, add)
      }
    }
  }

  /** Development: Rsbuild printed these compilations: the warnings they carry are reported. */
  printed(compilations: ReadonlySet<object>): void {
    for (const one of this.sealed.values()) {
      if (compilations.has(one.compilation)) {
        for (const key of one.carried) {
          this.reportedWarnings.add(key)
        }
      }
    }
  }

  /**
   * How many times the loader ran, for any module of any compiler: what a
   * compilation's registry was derived at (the host's `deriveServerFns`). A
   * module built since then may have another record or other imports.
   */
  loaderRuns = 0

  /**
   * The files of the modules Start generates for its compilers (the client's
   * route tree, the server-function resolver, the Start manifest), as a
   * loader context spells them: the loader records the content each is
   * built from (`generated-module.ts`).
   */
  readonly generated = new Set<string>()
  /** What each compiler's generated modules were last built from (`generated-module.ts`). */
  readonly generatedIndex = new GeneratedIndex()

  /** A compiler's generated module(s) at `files` (normalized paths), for a check of what they were built from. */
  generatedTarget(
    compiler: string,
    files: ReadonlyArray<string>,
    is: (resource: string) => boolean,
  ) {
    return {
      index: this.generatedIndex,
      compiler,
      files: [...new Set(files.flatMap((f) => [f, path.normalize(f)]))],
      is,
    }
  }

  /** Paths a read found missing (their raw facts say so until an event or `forgetMisses`). */
  private readonly missing = new Set<string>()

  /** Drops every missing-file fact (a file may appear without an event: nothing watches it). */
  forgetMisses(): void {
    for (const file of this.missing) {
      this.start.rawFacts.markStale(file)
    }
    this.missing.clear()
  }

  /**
   * The paths a compiler's compilation lists as modified and removed (native
   * spellings), before it builds: what the caches read of them is read
   * again (a removed file's facts and the session's records of it go), a
   * plan's resolutions are asked again at its next request, and `present`
   * is asked again. Another compiler's list of the same change repeats it
   * harmlessly.
   */
  fileEvents(modified: Iterable<string>, removed: Iterable<string>): void {
    const { caches, rawFacts } = this.start
    let any = false
    for (const file of modified) {
      any = true
      rawFacts.markStale(normalizePath(file))
    }
    for (const file of removed) {
      any = true
      const path = normalizePath(file)
      rawFacts.forget(path)
      caches.removed?.(path)
    }
    if (any) {
      caches.fileSetVersion++
      this.realPaths.clear()
    }
  }

  /** `realpath` of each candidate path, between file events (`fileEvents`). */
  private readonly realPaths = new Map<string, string | null>()

  /**
   * The real file a path leads to (null: none): `present`, at the record
   * and at the check. Our virtual modules (Rspack's `VirtualModulesPlugin`
   * files, which no file system Start reads holds) are their own files for
   * the session's life: nothing removes one, no link leads there, and what
   * each holds is rule 3's (`generated-module.ts`).
   */
  private presentOf(file: string): string | null {
    return file.includes('/node_modules/.virtual/') ? file : this.realOf(file)
  }

  /** `realpath` of a file on disk (null: none), once between file events (`realPaths`). */
  private realOf(file: string): string | null {
    let real = this.realPaths.get(file)
    if (real === undefined) {
      count('realpathCalls')
      try {
        real = normalizePath(fs.realpathSync(file))
      } catch {
        real = null
      }
      this.realPaths.set(file, real)
    }
    return real
  }

  /**
   * The import rewrite of a compiler: the file a request with inline
   * loaders loads (`!!raw-loader!./x.ts`, `-!./x.ts`: its last segment,
   * whatever loaders run on it), and `source.transformImport`.
   */
  private importRewrite(compiler: CompilerState): ImportRewrite {
    const rules = compiler.transformImport
    return (specifier, { names, opaque }) => {
      const bang = specifier.lastIndexOf('!')
      if (bang !== -1) {
        return [specifier.slice(bang + 1)]
      }
      const rule = rules.find((r) => r.libraryName === specifier)
      if (!rule) {
        return null
      }
      const members = names.filter((n) => n !== 'default')
      if (members.length === 0 || opaque) {
        return null
      }
      const out: Array<string> = []
      for (const member of members) {
        if (rule.ignoreEsComponent?.includes(member)) {
          out.push(specifier)
          continue
        }
        out.push(rewrittenSpecifier(rule, member))
      }
      return out
    }
  }

  private readonly hosts = new Map<string, HostServices>()

  /**
   * The host services of the compiles and invalidations of a compile
   * environment's modules: its compiler's resolver (aliases and conditions
   * differ by compiler) with the environment's rule options (the RSC
   * layer's add `RSBUILD_RSC_LAYER_RESOLVE`).
   */
  private hostFor(env: EnvState): HostServices {
    let host = this.hosts.get(env.name)
    if (!host) {
      const compiler = env.compiler.name
      const resolve = this.resolvers.get(compiler)
      if (!resolve) {
        throw new Error(
          `[tanstack-start] no resolver for the Rsbuild environment "${compiler}"`,
        )
      }
      // Rspack's resolver is given the importer's directory (`resolve(_context, path, request)`,
      // 2.3.1: the context never reaches the native resolver). On a compiler
      // that checks records, what it looked at rides on the resolution's
      // entry of the read list, for its readers (`reads`)
      const options = env.resolve
      const { compiler: state } = env
      host = this.start.host(
        async (specifier, importer) => {
          const found = await resolve(
            path.dirname(pathOfId(importer)),
            specifier,
            options,
          )
          return found && !checksRecords(state) ? { id: found.id } : found
        },
        { importRewrite: this.importRewrite(env.compiler) },
      )
      this.hosts.set(env.name, host)
    }
    return host
  }

  /** What each compiler's last compilation depended on (its file events; dev: `retain`). */
  readonly files = new CompilationFiles()

  /**
   * After a compiler's dev compilation (`files` recorded its dependencies):
   * forget what the session holds of files the compilation no longer
   * depends on (the plans of each of its environments, raw facts, import
   * protection's scope cache; its importer records follow the modules each
   * compilation holds, at `finishMake`). Rspack reports a deleted file only while a module depends on it,
   * so a module the app stopped importing and then deleted never gets its
   * `unlink`; without this its state stayed for the session (every cache
   * must stay bounded by the live modules). Called only when the files
   * changed (not on an edit).
   */
  retain(compiler: string): void {
    const live = this.files.of(compiler)
    const isFile = (path: string) =>
      path.startsWith('/') || /^[A-Za-z]:\//.test(path)
    const keepIn =
      (set: (path: string) => boolean) =>
      (path: string): boolean =>
        !isFile(path) || path.includes('/node_modules/.virtual/') || set(path)
    const keepEnv = keepIn((p) => live.has(p))
    for (const env of this.envsOf(compiler)) {
      const plans = this.start.caches.plans.get(env.name)
      if (plans) {
        for (const key of plans.keys()) {
          if (!keepEnv(identify(key.canonicalId).path)) {
            plans.delete(key)
          }
        }
      }
    }
    // the index of the records of modules the compilation no longer depends on
    const envs = new Set([...this.envsOf(compiler)].map((env) => env.name))
    this.start.retainCommitted(envs, keepEnv)
    const kept = (key: string) => {
      const at = key.indexOf('\0')
      return (
        !envs.has(key.slice(0, at)) ||
        keepEnv(resourcePath(key.slice(at + 1).replace(/^\0/, '')))
      )
    }
    this.compiler(compiler).records?.retain(kept)
    for (const set of [
      this.recorded,
      this.fnModules,
      this.warned,
      this.packageUses,
    ]) {
      for (const key of set) {
        if (!kept(key)) {
          set.delete(key)
        }
      }
    }
    // (counted in compilers: the files are theirs)
    if (this.files.size === this.compilers.size) {
      // shared state: kept while any compiler depends on the file
      const anyEnv = keepIn((p) => this.files.known(p))
      this.start.rawFacts.retain((id) => anyEnv(identify(id).path))
      this.start.ip?.retain(anyEnv)
    }
  }

  /**
   * After the last pass of a compiler's production build: releases the
   * plans and the import protection of each of its environments. What the
   * environments share (raw facts, registry, id allocator, warnings) stays.
   */
  release(compiler: string): void {
    for (const env of this.envsOf(compiler)) {
      this.start.release(env.name)
      env.compiled = new Set()
    }
    this.files.forget(compiler)
  }

  /**
   * A compiler, with its records (`ModuleRecords`), made again for each run
   * (`begin`). Under RSC, Rspack's coordinator starts each client
   * compilation from a server compilation: the client's records ask the
   * server compiler for one.
   */
  registerCompiler(name: string, compiler: IdleCompilerLike): void {
    this.idleCompilers.set(name, compiler)
    this.newRecords(name, compiler)
  }

  private newRecords(name: string, compiler: IdleCompilerLike): void {
    const state = this.compiler(name)
    state.records = new ModuleRecords(
      {
        caches: this.start.caches,
        services: (env) => this.hostFor(this.env(env)),
        // the file is still that file, as are the linked paths to it
        found: (fp: RecordedResolution) => {
          const file = pathOfId(fp.resolved!)
          const present = fp.present === undefined ? file : fp.present
          return (
            this.presentOf(file) === present &&
            (fp.links ?? []).every((link) => this.presentOf(link) === present)
          )
        },
        configured: (key) => {
          const known = this.envs.get(key.env)
          return (
            known?.compiler === state &&
            this.start.configured(key.configKey, known)
          )
        },
        restores: state.persistsModules,
      },
      compiler,
      this.rscEnabled && name === RSBUILD_ENVIRONMENT_NAMES.client
        ? () =>
            this.idleCompilers.get(RSBUILD_ENVIRONMENT_NAMES.server) ?? compiler
        : undefined,
    )
  }

  /** Unsubscribes the route listener (`listenToRoutes`). */
  private unlistenRoutes: (() => void) | null = null

  /**
   * Tells each compiler's records of the route files whose registry entry
   * changed (the generator published new route ids: Rspack sees no file
   * event for them): their modules are built again, once per publication
   * for every compiler of the session; returns the unsubscribe.
   */
  listenToRoutes(generator: {
    onRoutesChanged: (listener: (files: Array<string>) => void) => () => void
  }): () => void {
    this.unlistenRoutes ??= generator.onRoutesChanged((files) => {
      for (const compiler of this.compilers.values()) {
        compiler.records?.routesChanged(files)
      }
    })
    return () => {
      this.unlistenRoutes?.()
      this.unlistenRoutes = null
    }
  }

  /**
   * The loader implementation: compiles every id (env and derived) of a
   * JS/TS module of an environment from the text Rspack hands it (never
   * from a path-only "latest plan", so upstream loaders and maps compose;
   * the loader is raw: a module it does not compile goes on as its bytes),
   * composes maps with the input map, records dependencies, server-fn
   * facts (`buildInfo`, for the replay) and import-protection records, and
   * reports diagnostics.
   */
  async compile(
    ctx: LoaderContextLike,
    bytes: Buffer,
    inputMap: unknown,
    options: LoaderOptions,
  ): Promise<LoaderResult> {
    const env = this.envOfModule(options.environment, {
      resource: ctx.resource,
      layer: ctx._module?.layer,
    })
    const passthrough: LoaderResult = { code: bytes, map: inputMap }
    this.loaderRuns++
    if (options.pass === undefined && this.generated.has(ctx.resourcePath)) {
      this.generatedIndex.built(
        options.environment,
        ctx.resourcePath,
        ctx._module?.buildInfo,
        loaderText(bytes),
        ctx._compiler?.isChild() === true,
      )
    }
    const { ip } = this.start
    if (options.pass === 'edge') {
      // the bundler requested this edge module from the importer's post-SWC
      // code: `allowImport` decides between the real module and the mock
      const ipEnv = ip?.env(env.name)
      const key = this.recordKey(env, ctx, canonicalResource(ctx.resource))
      if (!key.child) {
        env.compiled.add(ctx.resource)
      }
      const error = await ipEnv?.confirm(ctx.resource)
      if (error) {
        // (it fails the edge module: Rspack reports it there, not at the importer)
        throw this.fail(ctx, key, error as DevViolationError)
      }
      const code = ip?.load(ctx.resource)?.code ?? bytes
      // (after the load: the state it served, for a restore to compare)
      this.record(ctx, key, { ip: ipEnv?.edgeBuildInfo(ctx.resource) ?? null })
      return { code, map: null }
    }
    const id = canonicalResource(ctx.resource)
    const identity = identify(id)
    if (options.pass === 'asset') {
      if (identity.lang !== null) {
        // the file's code (`x.ts?inline`): compiled by the loader
        return { code: '', map: null }
      }
      // never compiled, and an import the compiler does not read may have
      // brought it here: a denied file's text is served as its mock
      const key = this.recordKey(env, ctx, id)
      const { outcome } = await this.start.transform(
        {
          moduleType: 'asset',
          id,
          env,
          ...(key.child && { instance: 'child' as const }),
        },
        () => this.hostFor(env),
        { sink: this.sinkOf(ctx, env, key, identity) },
      )
      const mock = this.served(ctx, outcome)
      // (Rspack parses what a `json` module loads as, as Vite's JSON plugin)
      return mock && ctx._module?.type === 'json'
        ? { code: '{}', map: null }
        : (mock ?? { code: '', map: null })
    }
    const late = options.pass === 'late'
    if (
      late
        ? identity.lang !== null || runsAgainLater(ctx)
        : identity.lang === null
    ) {
      return passthrough
    }
    // From here on every exit is this module's outcome, recorded once
    // (`record`, through the session's sink): compiled and served as it is,
    // compiled and served as its mock, not compiled (served as its bytes),
    // or failed
    const key = this.recordKey(env, ctx, id)
    const source = loaderText(bytes)
    let parsedInputMap: InputSourceMap | null | undefined
    const readInputMap = (): InputSourceMap | null => {
      if (parsedInputMap === undefined) {
        parsedInputMap =
          typeof inputMap === 'string'
            ? (JSON.parse(inputMap) as InputSourceMap)
            : ((inputMap as InputSourceMap | undefined) ?? null)
      }
      return parsedInputMap
    }
    const { outcome } = await this.start.transform(
      {
        moduleType: 'js',
        pass: late ? 'late' : 'main',
        ...(key.child && { instance: 'child' as const }),
        id,
        identity,
        code: source,
        env,
        inputMap: readInputMap,
        wantMap: ctx.sourceMap !== false,
        // webpack-sources counts the map's lines at LF only
        lines: 'lf',
        ...((late || isVueSfc(identity.path)) && { originalMap: readInputMap }),
        // (Rspack's type of the module: `asset/source`, its text is its
        // export; a type that is no script, `json`, is Rspack's to parse.
        // Asked only of a module of the late pass or one whose request has
        // a query of the app's (`?raw`, not a derived output's): each read
        // crosses into Rspack. A script that is an asset with no query,
        // `new URL('./x.js', import.meta.url)` or a by-path `asset/source`
        // rule, is compiled, as before the type was read: KNOWN-BUGS)
        ...((late ||
          (identity.derived === null && ctx.resource.includes('?'))) && {
          typeOf: () => moduleTypeOf(ctx._module?.type),
        }),
      },
      () => this.hostFor(env),
      { sink: this.sinkOf(ctx, env, key, identity) },
    )
    if (outcome.kind === 'passthrough') {
      return passthrough
    }
    const mock = this.served(ctx, outcome)
    if (mock) {
      return mock
    }
    if (outcome.kind !== 'served') {
      // (unreachable: a failure threw)
      return passthrough
    }
    const out = outcome.output
    if (outcome.unchanged) {
      return passthrough
    }
    return {
      code: out.code,
      map: composeLoaderMap(
        out.map,
        ctx.resourcePath,
        source,
        inputMap,
        env.compiler.recordMapText,
      ),
    }
  }

  /**
   * The session's sink of one loader run (`TransformHooks.sink`, every
   * answer's, current or not): the module's `buildInfo` parts of its outcome
   * (`record`), one mapping for a module and an asset. Served as its bytes:
   * nothing, but a provider module's server functions (always said, also
   * none); failed: its located errors only (a compile's, or import
   * protection's reports); otherwise what it served (a mock declares no
   * server function in this environment). A module the loader built counts
   * as compiled here (`EnvState.compiled`), and one served as its bytes when
   * it held a record (its exit retires it).
   */
  private sinkOf(
    ctx: LoaderContextLike,
    env: EnvState,
    key: RecordKey,
    identity: ReturnType<typeof identify>,
  ): NonNullable<TransformHooks['sink']> {
    // a provider module (the derived module the resolver imports the
    // wrappers from) always says what it provides, also nothing: its
    // defining module's record is of another module
    const none: ServerFnBuildInfo | undefined =
      identity.derived?.kind === 'provider' ||
      identity.derived?.kind === 'handler'
        ? { version: 4, canonicalId: identity.canonicalId, facts: [] }
        : undefined
    return (o, record) => {
      if (
        !key.child &&
        (o.kind !== 'passthrough' || this.recorded.has(key.key))
      ) {
        env.compiled.add(ctx.resource)
      }
      const reads = this.reads(ctx, env, key, record.reads)
      if (o.kind === 'passthrough') {
        this.record(ctx, key, { fns: none })
        return
      }
      if (o.kind === 'failed') {
        // the module fails: its errors and what it read (an edit of that
        // may build it again), and nothing else its previous build left
        this.record(ctx, key, {
          reads,
          errors: o.error
            ? (o.error as DevViolationError).reports.map((report) => ({
                severity: 'error' as const,
                message: report.message,
                ...report.at,
              }))
            : o.errors.map((e) =>
                locatedDiagnostic('error', e.d.message, e.at),
              ),
        })
        return
      }
      this.record(ctx, key, {
        reads,
        fns: record.fns
          ? {
              version: 4,
              canonicalId: identity.canonicalId,
              facts: record.fns,
            }
          : none,
        found: record.warnings.map(({ d, at }) => {
          const { line, column } = locatedDiagnostic('warning', d.message, at)
          return {
            message: d.message,
            ...(d.code !== undefined && { code: d.code }),
            ...(line !== undefined && { line, column }),
          }
        }),
        packageUse: record.packageUse,
        ip: record.ip,
      })
    }
  }

  /**
   * Each plan's record (by its dependencies, which the plan's outputs
   * share): its list as `buildInfo` keeps it (`persisted`), and the paths
   * its resolutions missed and the manifests they read, which each module
   * of the plan depends on.
   */
  private readonly planRecords = new WeakMap<
    object,
    { text?: string; missing: Array<string>; manifests: Array<string> }
  >()

  /**
   * A module's record, on a compiler that checks records: its plan's read
   * list (`reads`, null: none), which the compiler's records take; each of
   * its resolutions' missed paths (Rspack builds the module again when one
   * appears) and manifests becomes the module's dependency. Gives the list
   * as JSON where the cache outlives the process (`persisted`).
   */
  private reads(
    ctx: LoaderContextLike,
    env: EnvState,
    key: RecordKey,
    reads: PlanReads | null,
  ): string | undefined {
    const state = env.compiler
    if (!state.records || !checksRecords(state)) {
      return undefined
    }
    if (!key.child) {
      // (a child compiler's module is another module, which no check of
      // this compiler's compilations holds)
      state.records.set(key.key, reads)
    }
    if (!reads) {
      return undefined
    }
    let plan = this.planRecords.get(reads.dependencies)
    if (!plan) {
      const missing = new Set<string>()
      const manifests = new Set<string>()
      for (const fp of reads.dependencies as ReadonlyArray<RecordedResolution>) {
        const seen = fp.seen as ResolverSeen | undefined
        if (seen === undefined) {
          continue
        }
        // (forwarded once: the resolver's lists are not kept)
        fp.seen = undefined
        count('missedPaths', seen.missingDependencies?.length ?? 0)
        for (const file of seen.missingDependencies ?? []) {
          missing.add(file)
        }
        for (const file of seen.fileDependencies ?? []) {
          if (path.basename(file) === 'package.json') {
            manifests.add(file)
          }
        }
        if (state.persistsModules || state.keepsLinks) {
          this.foundAt(fp, seen, state.keepsLinks)
        }
      }
      plan = {
        text: state.persistsModules
          ? this.persisted(state.records, reads)
          : undefined,
        missing: [...missing],
        manifests: [...manifests],
      }
      this.planRecords.set(reads.dependencies, plan)
    }
    for (const file of plan.missing) {
      ctx.addMissingDependency(file)
    }
    for (const file of plan.manifests) {
      ctx.addDependency(file)
    }
    return plan.text
  }

  /**
   * Where a resolution that found a file leads: `present`, the real file
   * its path leads to, when the resolver keeps links (Rspack's own answer
   * is a real path otherwise), and `links`, the other paths it went through
   * to it (a file it looked at, no manifest, whose real path is that file).
   * Each is kept where it differs from the file.
   */
  private foundAt(
    fp: RecordedResolution,
    seen: ResolverSeen,
    keepsLinks: boolean,
  ): void {
    // (a resolution the resolver answered has its file)
    if (fp.resolved === null) {
      return
    }
    const file = pathOfId(fp.resolved)
    const present =
      keepsLinks && !file.includes('/node_modules/.virtual/')
        ? this.realOf(file)
        : file
    if (present !== file) {
      fp.present = present
    }
    for (const dep of seen.fileDependencies ?? []) {
      const link = normalizePath(dep)
      if (
        present !== null &&
        link !== file &&
        path.basename(link) !== 'package.json' &&
        this.realOf(link) === present
      ) {
        ;(fp.links ??= []).push(link)
        count('linkedPaths')
      }
    }
  }

  /**
   * A read list as `buildInfo` keeps it (JSON): what a restore asks. A
   * resolution that found a file is that file, with `present` and its
   * links; a failed one, its pair; of no file (an external, a known
   * package), nothing.
   */
  private persisted(records: ModuleRecords, reads: PlanReads): string {
    const dependencies: Array<object> = []
    for (const fp of reads.dependencies) {
      if (fp.kind !== 'resolution') {
        dependencies.push(fp)
      } else if (fp.resolved === null) {
        if (isAnalyzableSpecifier(fp.specifier)) {
          const { env, importer, specifier } = fp
          dependencies.push({
            kind: 'resolution',
            env,
            importer,
            specifier,
            resolved: null,
          })
        }
      } else if (records.fileOf(fp) !== null) {
        const { resolved, present, links } = fp as RecordedResolution
        dependencies.push({ kind: 'resolution', resolved, present, links })
      }
    }
    return JSON.stringify({
      key: { env: reads.key.env, configKey: reads.key.configKey },
      dependencies,
    })
  }

  /**
   * A module's outcome as the loader serves it: the mock of a module that
   * is its own violation (its virtual file a dependency: a verdict rewrites
   * it, and the module is built again as it is), or its failure, thrown
   * (located: the host replaces the error with the module's records); null
   * otherwise.
   */
  private served(
    ctx: LoaderContextLike,
    outcome: ModuleOutcome,
  ): LoaderResult | null {
    if (outcome.kind === 'failed') {
      if (outcome.error) {
        const failure = new Error(outcome.error.message)
        failure.name = LOCATED_DIAGNOSTICS.errorName
        failure.stack = `${failure.name}: ${outcome.error.message}`
        throw failure
      }
      const error = new Error(
        outcome.errors
          .map((e) => locatedDiagnostic('error', e.d.message, e.at).message)
          .join('\n'),
      )
      error.name = LOCATED_DIAGNOSTICS.errorName
      throw error
    }
    if (outcome.kind !== 'mock') {
      return null
    }
    ctx.addDependency(outcome.mockId)
    return { code: outcome.code, map: null }
  }

  /** The key of a module's record: its compile environment and resource; a child compiler's module apart. */
  private recordKey(
    env: EnvState,
    ctx: LoaderContextLike,
    id: string,
  ): RecordKey {
    const child = ctx._compiler?.isChild() === true
    return {
      key: `${env.name}\0${child ? '\0' : ''}${ctx.resource}`,
      child,
      env: env.name,
      id,
    }
  }

  /**
   * The outcome of a module that dev `error` violations fail (its own
   * compile's, or an edge module's that confirms one): their reports,
   * located like compile errors, and nothing its previous build left. Gives
   * the failure to throw, which the host replaces with the located records
   * (no loader wrapper, no stack frames).
   */
  private fail(
    ctx: LoaderContextLike,
    key: RecordKey,
    error: DevViolationError,
  ): Error {
    this.record(ctx, key, {
      errors: error.reports.map((report) => ({
        severity: 'error' as const,
        message: report.message,
        ...report.at,
      })),
    })
    const failure = new Error(error.message)
    failure.name = LOCATED_DIAGNOSTICS.errorName
    failure.stack = `${failure.name}: ${error.message}`
    return failure
  }

  /**
   * The error of a build's server compilation whose last settlement run
   * finds no client publication (the client compilation did not build,
   * `rsbuild build --environment ssr`): its resolver would refuse every
   * client call and its manifest name no client file. Null otherwise.
   */
  clientOutputMissing(): Error | null {
    return this.start.opts.mode === 'build' &&
      this.start.clientPublication() === null
      ? new Error(
          'TanStack Start could not gate the server functions of the rsbuild server because the client build was unavailable',
        )
      : null
  }

  /**
   * The resolver module of an environment: the registry's manifest, of the
   * client-referenced entries in production builds whose SSR environment is
   * the provider, and their client-origin calls gated to the functions the
   * client's emitted code calls (J4.2, R182; the resolver is written again
   * once the client compiled, before the server compiles); in development every entry, with a
   * warning for a client call of a function no client module references
   * (the client compilation's replay rewrites the resolver, so the flags
   * follow the client graph). The RSC provider lists every entry in
   * development, and in a build the functions server code declares or the
   * client's emitted code calls (`resolverManifest`'s `provider-gated`), gated likewise: the
   * server compilation's last settlement run builds it again from what the
   * finished client build calls (`clientOutputMissing` before it).
   */
  resolverModule(): string {
    const { opts } = this.start
    const callable = this.start.clientPublication()?.callable ?? null
    return resolverManifest(
      this.start.registry.entries(),
      opts.mode === 'dev'
        ? { kind: 'dev', separateProvider: opts.rsc !== undefined }
        : opts.rsc !== undefined
          ? { kind: 'provider-gated', callable }
          : { kind: 'client-gated', callable: callable ?? new Set() },
    )
  }
}

/**
 * What each compiler's last compilation depended on (`fileDependencies`),
 * normalized: what the session keeps state of (`retain`).
 */
export class CompilationFiles {
  private readonly byEnv = new Map<string, { files: ReadonlySet<string> }>()

  /** Records an environment's compilation; whether its files differ from the last one's. */
  record(envName: string, files: Iterable<string>): boolean {
    const live = new Set<string>()
    for (const f of files) {
      live.add(normalizePath(f))
    }
    const before = this.byEnv.get(envName)?.files
    this.byEnv.set(envName, { files: live })
    return !(
      before?.size === live.size && [...live].every((f) => before.has(f))
    )
  }

  /** Whether an environment's compilation finished before (its first restores a persistent cache). */
  compiled(envName: string): boolean {
    return this.byEnv.has(envName)
  }

  /** Whether any environment's last compilation depended on the file (a normalized path). */
  known(path: string): boolean {
    for (const { files } of this.byEnv.values()) {
      if (files.has(path)) {
        return true
      }
    }
    return false
  }

  /** The files an environment's last compilation depended on. */
  of(envName: string): ReadonlySet<string> {
    return this.byEnv.get(envName)?.files ?? new Set()
  }

  /** How many environments compiled. */
  get size(): number {
    return this.byEnv.size
  }

  forget(envName: string): void {
    this.byEnv.delete(envName)
  }
}

/** What Rspack's type of a module is to the session (`ScriptRequest.typeOf`): a script, an asset, or a type that is no script (`json`). */
function moduleTypeOf(type: string | undefined): 'js' | 'asset' | 'other' {
  if (type === undefined || type.startsWith('javascript')) {
    return 'js'
  }
  return type.startsWith('asset') ? 'asset' : 'other'
}

/** A file event of a compilation: an edit, a creation, a removal. */

/**
 * A module resource as a compiler id. Rspack's RSC plugin requests a
 * `'use server-entry'` module's original content under its own query,
 * appended with a second `?` (`file?tss-serverfn-split?rsc-server-entry-proxy=true`):
 * the identity parser reads one query, so later `?` become `&`, and that
 * query names no other source (the same text, the same plan: the server fn
 * registry must point the resolver at `file?tss-serverfn-split`), so it is
 * dropped. So are the asset queries Rsbuild's script rules ignore on a
 * script (`x.ts?url`, `?sharedworker`: the file's code, which Vite's would
 * not be; it honours `?raw` and `?worker`).
 */
export function canonicalResource(resource: string): string {
  const normalized = webpackResourceId(resource)
  const q = normalized.indexOf('?')
  if (q === -1) {
    return normalized
  }
  const script = langFromId(normalized.slice(0, q)) !== null
  const query = normalized
    .slice(q + 1)
    .replace(/\?/g, '&')
    .split('&')
    .filter(
      (part) =>
        part !== '' &&
        !part.startsWith(RSC_PROXY_QUERY) &&
        !(script && IGNORED_SCRIPT_QUERIES.has(part)),
    )
    .join('&')
  return query.length > 0
    ? `${normalized.slice(0, q)}?${query}`
    : normalized.slice(0, q)
}

/**
 * The file of a module resource, as the plans and records spell it
 * (`identify(canonicalResource(resource)).path`: the id before its query),
 * without parsing the query: the check asks it of every module of a
 * compilation.
 */
export function resourcePath(resource: string): string {
  return pathOfId(webpackResourceId(resource))
}

/** Rspack's RSC plugin's query on a server entry's original module. */
const RSC_PROXY_QUERY = 'rsc-server-entry-proxy'

/** The asset queries (`SCRIPT_ASSET_QUERY_RE`) under which Rsbuild runs a script's code. */
const IGNORED_SCRIPT_QUERIES = new Set(['url', 'sharedworker'])

const camelToDash = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()

/** The specifier Rsbuild's `source.transformImport` turns a member import into (its documented defaults). */
function rewrittenSpecifier(rule: TransformImportRule, member: string): string {
  if (typeof rule.customName === 'function') {
    return rule.customName(member) ?? rule.libraryName
  }
  const transformed =
    rule.camelToDashComponentName === false ? member : camelToDash(member)
  if (typeof rule.customName === 'string') {
    return rule.customName.replace(
      /\{\{\s*(?:(\w+)\s+)?member\s*\}\}/g,
      (_m, helper: string | undefined) => {
        switch (helper) {
          case 'kebabCase':
            return camelToDash(member)
          case 'camelCase':
            return member.charAt(0).toLowerCase() + member.slice(1)
          case 'snakeCase':
            return camelToDash(member).replace(/-/g, '_')
          case 'upperCase':
            return member.toUpperCase()
          case 'lowerCase':
            return member.toLowerCase()
          default:
            return member
        }
      },
    )
  }
  const dir = rule.libraryDirectory ?? 'lib'
  return `${rule.libraryName}/${dir}/${transformed}`
}
