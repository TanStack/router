/**
 * The import-protection facade a Start host owns for one session (a dev
 * server or a build): the resolved config, the `import-edges` planner, one
 * `ImportProtectionEnv` per Start environment (edge modules, the
 * `allowImport` decision, dev and build reports, traces), and the edge modules' code. Host-agnostic: the
 * Vite and Rspack hosts call it from their hooks.
 */
import path from 'node:path'
import {
  deriveId,
  identify,
  invariantDiagnostic,
  invariantViolated,
  normalizePath,
  plainId,
  realId,
  realSpecifier,
} from '@tanstack/router-utils/compiler'
import { importEdgesPlanner } from '../planners/edges'
import { resolveImportProtectionConfig } from './config'
import {
  allowedModuleCode,
  mockModuleCode,
  mockRuntimeCode,
  viteEdgeModuleIds,
} from './edge-modules'
import {
  EdgeIndex,
  IdsByFile,
  readSourceFile,
  traceFile,
  traceOf,
} from './graph-trace'
import { matchesAny } from './matchers'
import { DevReporter, devViolationError } from './report'
import {
  ASSET_FILE_RE,
  bytesRule,
  fileOrMarkerRule,
  importerInScope,
  isCode,
  isUrlForm,
  judgesName,
} from './rules'
import { normalizeFilePath, relativizePath } from './utils'
import {
  IMPORT_EDGES_PLANNER,
  RSPACK_BUILD_INFO_KEY,
  RSPACK_BUILD_INFO_VERSION,
  allowImportInfo,
  clientReferencesOf,
  dedupeKey,
  judgedEdgesOf,
  selfViolationOf,
  violationInfo,
  violationsOf,
} from './violations'
import { mockLookup } from './chunk-lists'
import { Locator } from './locate'
import {
  findPatternImport,
  literalNaming,
  stringLiterals,
} from './pattern-imports'
import { formatUncheckedImporters, formatViolation } from './trace'
import type { Planner } from '@tanstack/router-utils/compiler'
import type {
  ImportProtectionConfig,
  ImportProtectionMode,
  MarkerKind,
} from './config'
import type {
  EdgeModuleContent,
  EdgeModuleIds,
  EdgeModuleRef,
  ProductionMock,
} from './edge-modules'
import type { GraphNode, NodeGraph, SourceReader, Trace } from './graph-trace'
import type { DevReport, DevReporterOptions, ReportSink } from './report'
import type { EnvType, RuleRef } from './rules'
import type {
  EdgeViolation,
  RspackImportProtectionBuildInfo,
} from './violations'
import type { MockLookup } from './chunk-lists'
import type { ReportContext, ViolationInfo } from './trace'
import type { ImportProtectionOptions } from '../schema'
import type { CompileStartFrameworkOptions } from '../types'

export interface CreateImportProtectionOptions {
  /** The user's `importProtection` option. */
  options: ImportProtectionOptions | undefined
  root: string
  srcDirectory: string
  /** From the bundler's command/mode (never `process.env.NODE_ENV`). */
  mode: ImportProtectionMode
  /** How the host names edge modules (default: Vite ids). */
  ids?: EdgeModuleIds
  /** Reads a source file's raw text, synchronously (trace positions, `EdgeIndex`); default `node:fs`. */
  readSource?: SourceReader
  /**
   * Whether a path is an entry of the app (router, start, client and server
   * entries): a marked entry compiled in the env its marker denies is its
   * own violation (nothing else explains its presence). Default: none.
   */
  isEntry?: (path: string) => boolean
  /** The app's framework: the package reports name for `<ClientOnly>` (default `react`). */
  framework?: CompileStartFrameworkOptions
  /** Whether the app renders React Server Components (`ReportContext.rsc`). */
  rsc?: boolean
  /**
   * Development: whether the host reports a shared module once the
   * compilation's graph is final (Rsbuild's `finishModules`,
   * `ImportProtectionEnv.reportShared`), not at its compile (an importer an
   * edit plans again may drop it). Default: at its compile.
   */
  reportsSharedLate?: boolean
}

/** The code of one of our modules, for a host's `load` (or virtual file). */
interface EdgeModuleLoad {
  code: string
  /** Vite `moduleSideEffects`: false for the runtime, true for an evaluated mock (`EdgeModuleContent.evaluated`), else analysed (null). */
  moduleSideEffects: boolean | null
}

export type EdgeModuleListener = (
  specifier: string,
  load: EdgeModuleLoad,
  ref: EdgeModuleRef,
) => void

/** Creates the session's import protection; null when `enabled: false` (register nothing). */
export function createImportProtection(
  opts: CreateImportProtectionOptions,
): ImportProtection | null {
  const config = resolveImportProtectionConfig(opts.options, {
    root: opts.root,
    srcDirectory: opts.srcDirectory,
    mode: opts.mode,
  })
  return config
    ? new ImportProtection(
        config,
        opts.ids ?? viteEdgeModuleIds,
        opts.isEntry ?? (() => false),
        opts.readSource,
        opts.framework,
        opts.rsc ?? false,
        opts.reportsSharedLate ?? false,
      )
    : null
}

/**
 * Whether a module id is one of `ids` (a compilation's modules): as given
 * (most ids are already in the form the hosts record), else compared as the
 * compiler keys an output, `key` (default: its canonical id with its owned
 * query for a derived one; a host passes its own canonical form first)
 * (`ImportProtectionEnv.hold`). The second form is built on the first miss
 * only: an id that left the compilation is rare.
 */
export function heldIn(
  ids: Iterable<string>,
  key: (id: string) => string = outputKey,
): (id: string) => boolean {
  const held = new Set(ids)
  let keys: Set<string> | null = null
  return (id) => {
    if (held.has(id)) {
      return true
    }
    keys ??= new Set([...held].map(key))
    return keys.has(key(id))
  }
}

/** An output's key: its canonical id, with its owned query for a derived output. */
export function outputKey(id: string): string {
  const identity = identify(normalizePath(id))
  return identity.derived
    ? deriveId(identity.canonicalId, identity.derived)
    : identity.canonicalId
}

export class ImportProtection {
  readonly planner: Planner
  private readonly envs = new Map<string, ImportProtectionEnv>()
  private readonly listeners = new Set<EdgeModuleListener>()
  private readonly scopeCache = new Map<string, boolean>()
  private warnedOnViolationFalse = false
  /** The type of each compile environment (`addEnvironment`): a released one starts over with it. */
  private readonly types = new Map<string, EnvType>()
  /** The name reports give an environment whose key is not it (`addEnvironment`). */
  private readonly publicNames = new Map<string, string>()
  /**
   * The client-reference handoff (`addEnvironment`): by environment that
   * renders server components, the one that renders their client
   * references on the server.
   */
  private readonly clientReferencesInto = new Map<string, string>()
  /** Environments whose release waits for their handoff's destination's (`release`). */
  private readonly releaseWithInto = new Set<string>()
  /**
   * By the environment name reports give, `allowImport`'s answers: one per
   * import (`dedupeKey`) for its session or build, shared by the compile
   * environments of one name (an Rsbuild user layer and its compiler's).
   */
  private readonly answers = new Map<string, Map<string, Promise<boolean>>>()
  /** By the environment name reports give, the imports `onViolation` was told about (`dedupeKey`): per dev session with `log: 'once'`, per build. */
  private readonly notified = new Map<string, Set<string>>()
  /** How reports are formatted. */
  readonly report: ReportContext

  constructor(
    readonly config: ImportProtectionConfig,
    readonly ids: EdgeModuleIds,
    /** Whether a path is an app entry (`CreateImportProtectionOptions.isEntry`). */
    readonly isEntry: (path: string) => boolean,
    /** Raw source text for trace positions (`CreateImportProtectionOptions.readSource`). */
    readonly readSource: SourceReader = readSourceFile,
    readonly framework: CompileStartFrameworkOptions = 'react',
    rsc = false,
    /** Whether the host reports shared modules from its final graph (`CreateImportProtectionOptions.reportsSharedLate`). */
    readonly reportsSharedLate = false,
  ) {
    this.planner = importEdgesPlanner(this)
    this.report = { config, readSource, framework, rsc }
  }

  /** The marker specifiers to give the session's `RawFactsCache` (every analysis must agree on markers). */
  get markerSpecifiers(): Record<string, MarkerKind> {
    return this.config.markerSpecifiers
  }

  /**
   * A compile environment (by key) and its type; `publicName`: the name
   * reports and callbacks give it (default: its key);
   * `clientReferencesInto`: where it renders server components, the
   * environment the bundler brings the `'use client'` files they import to
   * (the client-reference handoff: `EdgeViolation.handoff`).
   */
  addEnvironment(
    name: string,
    type: EnvType,
    publicName?: string,
    clientReferencesInto?: string,
  ): void {
    this.types.set(name, type)
    if (publicName !== undefined && publicName !== name) {
      this.publicNames.set(name, publicName)
    }
    if (clientReferencesInto !== undefined) {
      this.clientReferencesInto.set(name, clientReferencesInto)
    }
  }

  /** The state of a compile environment (`addEnvironment`), by key. */
  env(name: string): ImportProtectionEnv {
    let env = this.envs.get(name)
    if (!env) {
      const type = this.types.get(name)
      if (!type) {
        throw new Error(`[import-protection] unknown environment "${name}"`)
      }
      env = new ImportProtectionEnv(this, name, type)
      this.envs.set(name, env)
    }
    return env
  }

  /**
   * Releases an environment's state once its build is finished (edges,
   * edge modules, verdicts): nothing later reads it, and a later compile in
   * the environment starts over (`env`). An environment whose client
   * references another one renders is released with it: that one's
   * verdicts read its handoff records (a Vite build builds `rsc` first).
   */
  release(name: string): void {
    const into = this.clientReferencesInto.get(name)
    if (into !== undefined && this.envs.has(into)) {
      this.releaseWithInto.add(name)
      return
    }
    this.releaseNow(name)
    for (const [source, dest] of this.clientReferencesInto) {
      if (dest === name && this.releaseWithInto.delete(source)) {
        this.releaseNow(source)
      }
    }
  }

  private releaseNow(name: string): void {
    this.envs.delete(name)
    const publicName = this.publicNameOf(name)
    if (
      ![...this.envs.keys()].some((k) => this.publicNameOf(k) === publicName)
    ) {
      // (another build of the name asks again)
      this.answers.delete(publicName)
      this.notified.delete(publicName)
    }
  }

  /** A live compile environment's state, by key (none: not created yet, or released). @internal */
  liveEnv(name: string): ImportProtectionEnv | undefined {
    return this.envs.get(name)
  }

  /** The edges import protection recorded in an environment (traces). @internal */
  edgesOf(name: string): EdgeIndex | null {
    return this.envs.get(name)?.edges ?? null
  }

  /**
   * The environments whose client references environment `dest` renders,
   * of which `target` is one (`addEnvironment`'s `clientReferencesInto`).
   * @internal
   */
  handoffSources(dest: string, target: string): Array<ImportProtectionEnv> {
    const out: Array<ImportProtectionEnv> = []
    for (const [source, into] of this.clientReferencesInto) {
      const env = into === dest ? this.envs.get(source) : undefined
      if (env?.clientReferences.has(normalizePath(target))) {
        out.push(env)
      }
    }
    return out
  }

  /**
   * The importers of a module through the client-reference handoff: of
   * the module of its file in each environment whose client references it
   * is (`handoffSources`), from `graph`, else from that environment's
   * records. @internal
   */
  *handoffImporters(
    node: GraphNode,
    graph: NodeGraph | null,
  ): Generator<GraphNode> {
    for (const source of this.handoffSources(node.env, node.id)) {
      yield* graph?.importers({ env: source.name, id: node.id }) ??
        [...source.edges.importers(node.id)].map((id) => ({
          env: source.name,
          id,
        }))
    }
  }

  /** The name reports and callbacks give a compile environment. @internal */
  publicNameOf(name: string): string {
    return this.publicNames.get(name) ?? name
  }

  /** `allowImport`'s answers of an environment name (`answers`). @internal */
  answersOf(publicName: string): Map<string, Promise<boolean>> {
    let answers = this.answers.get(publicName)
    if (!answers) {
      answers = new Map()
      this.answers.set(publicName, answers)
    }
    return answers
  }

  /** The imports `onViolation` was told about, of an environment name (`notified`). @internal */
  notifiedOf(publicName: string): Set<string> {
    let notified = this.notified.get(publicName)
    if (!notified) {
      notified = new Set()
      this.notified.set(publicName, notified)
    }
    return notified
  }

  /** `onViolation` returned `false`, which meant "allow" once. @internal */
  warnOnViolationFalse(): void {
    if (!this.warnedOnViolationFalse) {
      this.warnedOnViolationFalse = true
      console.warn(
        '[import-protection] onViolation returned false, which no longer does anything: onViolation only reports. To give an import the real module, return true from importProtection.allowImport.',
      )
    }
  }

  /**
   * A file was deleted (dev): forget what was recorded of it as an importer,
   * so the session's records stay bounded by the live files.
   */
  forget(path: string): void {
    this.scopeCache.delete(path)
    for (const env of this.envs.values()) {
      env.forget(path)
    }
  }

  /**
   * Keeps the scope-cache entries of the paths `keep` accepts (see
   * `RawFactsCache.retain`); an environment's importer records follow what
   * its compilations hold (`ImportProtectionEnv.hold`).
   */
  retain(keep: (path: string) => boolean): void {
    for (const path of [...this.scopeCache.keys()]) {
      if (!keep(path)) {
        this.scopeCache.delete(path)
      }
    }
  }

  /** Whether an importer path is checked (cached per path). */
  inScope(importerPath: string): boolean {
    return importerInScope(this.config, importerPath, this.scopeCache)
  }

  /**
   * The rule by which an environment of `envType` denies a file by itself,
   * whoever imports it (SPEC J6.7): its marker (`marker` reads the module's),
   * else its file rule where file names are judged (the scope; on a client,
   * an app file outside it too; `excludeFiles` skips it). The id lifts what
   * an import vouched for (`realId`): `?tss-real` everything,
   * `?tss-real=file` the file rule. One function: the file's own compile
   * and every importer's plan ask it, so they name one module of it.
   */
  deniedItself(
    envType: EnvType,
    id: string,
    marker: (
      id: string,
    ) =>
      | MarkerKind
      | 'conflict'
      | null
      | Promise<MarkerKind | 'conflict' | null>,
  ): Promise<RuleRef | null> {
    const { path, real } = identify(id)
    if (real === 'all') {
      return Promise.resolve(null)
    }
    return fileOrMarkerRule(this.config, envType, plainId(id), marker, {
      markerFirst: true,
      files:
        real === null &&
        judgesName(this.config, envType, path, this.scopeCache),
    })
  }

  /** `bytesRule` of this session's configuration (the scope cached). */
  bytesRule(envType: EnvType, id: string, text: string | null): RuleRef | null {
    return bytesRule(this.config, envType, id, text, this.scopeCache)
  }

  /**
   * Whether an importer is exempt by `exclude` or `ignoreImporters` (SPEC
   * J6.7): its imports are not checked, and one the planner reads names a
   * denied file's real module (`deniedItself`, `realId`).
   */
  exempt(importerPath: string): boolean {
    const { exclude, ignoreImporters, root } = this.config
    if (exclude.length === 0 && ignoreImporters.length === 0) {
      return false
    }
    const rel = relativizePath(normalizeFilePath(importerPath), root)
    return (
      matchesAny(rel, exclude) !== undefined ||
      matchesAny(rel, ignoreImporters) !== undefined
    )
  }

  /** Called with the code of every edge module (and runtime) when it is defined or changes state (Rspack: write the virtual file). */
  onEdgeModule(listener: EdgeModuleListener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The code of one of our modules by any id form; null when it is not ours. */
  load(id: string): EdgeModuleLoad | null {
    const ref = this.ids.parse(id)
    if (!ref) {
      return null
    }
    if (ref.kind === 'runtime') {
      return this.runtimeLoad(ref.env)
    }
    const env = this.envs.get(ref.env)
    return env
      ? env.edgeLoad(ref.key)
      : unknownEdgeLoad(
          ref.env,
          ref.key,
          this.ids,
          this.productionMock,
          this.publicNameOf(ref.env),
        )
  }

  /**
   * Rspack: defines the module a request names before it resolves, when its
   * environment does not know it (an importer restored from the persistent
   * cache in a new process: nothing compiled it). The runtime, or an edge
   * module from the content its request carries (`EdgeModuleIds.content`),
   * in its current state; its violations come with the importer's replayed
   * record. Emits what it defines (`onEdgeModule`).
   */
  define(request: string): void {
    const ref = this.ids.parse(request)
    const env = ref && this.envs.get(ref.env)
    if (!env) {
      return
    }
    if (ref.kind === 'runtime') {
      env.defineRuntime()
      return
    }
    const content = this.ids.content?.(request)
    if (content) {
      env.defineModule(ref.key, content)
    }
  }

  /**
   * Whether the mocks and their runtime are production's: a build's carry
   * only what the runtime's one-line report reads; a dev server's carry the
   * importer and the longer text. @internal
   */
  get production(): boolean {
    return this.config.mode === 'build'
  }

  /** What a production mock's metadata is made of; null in dev. @internal */
  get productionMock(): ProductionMock | null {
    return this.production ? this.config : null
  }

  /** The mock runtime of the environment `env`. @internal */
  runtimeLoad(env: string): EdgeModuleLoad {
    return {
      code: mockRuntimeCode(
        this.config.mockAccess,
        this.framework,
        this.production,
        env,
      ),
      moduleSideEffects: false,
    }
  }

  /** Hands a module's code to the listeners; computed only when one listens (Vite loads it on request). @internal */
  emit(ref: EdgeModuleRef, load: () => EdgeModuleLoad): void {
    if (this.listeners.size === 0) {
      return
    }
    const specifier = this.ids.specifier(ref)
    const code = load()
    for (const l of this.listeners) {
      l(specifier, code, ref)
    }
  }
}

/** An edge module nothing registered (a stale importer after a restart): a mock with a default export only. */
function unknownEdgeLoad(
  env: string,
  key: string,
  ids: EdgeModuleIds,
  production: ProductionMock | null,
  publicName: string,
): EdgeModuleLoad {
  const edgeKey = key.split('.')[0] ?? key
  return {
    code: mockModuleCode(
      {
        env,
        edgeKey,
        specifier: edgeKey,
        importer: '',
        file: null,
        names: [],
        resolved: null,
        hasDefault: true,
        bare: false,
        rule: { type: 'marker' },
      },
      ids.specifier({ env, kind: 'runtime' }),
      production,
      publicName,
    ),
    moduleSideEffects: null,
  }
}

/**
 * A shared module (SPEC J6.6): a denied file's module that no import
 * vouched for (its plain id, `?tss-real=file` its marker denies, its text),
 * which the imports the compiler does not read share (a pattern import,
 * another plugin's, an uncompiled importer): its mock, whatever imports it.
 * One kind of import is read: a server component's import of a `'use
 * client'` file, which hands the file's module to the environment that
 * renders client references (`EdgeViolation.handoff`, `handoffsTo`). By
 * its module id (`ImportProtectionEnv.shared`).
 */
interface Shared {
  /** What the module was served as: its mock, or real when `allowImport` allowed each handoff of it. */
  state: 'mock' | 'real'
  self: EdgeViolation
}

/** A module a build's graph holds as importing a shared module (`importersIn`): what its report names. */
interface Importer {
  /** The importer's file. */
  importer: string
  importerId: string
  /** The importer's compile environment. */
  env: string
  /** Whether a report of the import is a violation at the importer (else R89's warning). */
  checked: boolean
  /** The module is an entry: no import accounts for it. */
  entry?: true
}

/**
 * A registered edge, by its key (`ImportProtectionEnv.modules`): the
 * import's state, of which an edge module is one form; a client-reference
 * handoff has none until its target stops being one (`emitted`). The
 * names (`modules`, `defineModule`) still say module for what holds edges.
 */
interface RegisteredModule {
  content: EdgeModuleContent
  /**
   * The edge's state, owned by its definition, not by an importer
   * (`defineEdges`, `decide`): `real`, `allowImport` allowed its import (the
   * edge module re-exports the target). Absent: undecided, the mock.
   */
  verdict?: 'mock' | 'real'
  /**
   * The verdict was read from a restored module's record (Rspack's
   * persistent cache: another session's answer), until this session's
   * `allowImport` answer replaces it (`restoredMismatches`). Any other was
   * written from this session's answer on the edge's one import
   * (`dedupeKey`), asked once and remembered: it never differs.
   */
  restored?: true
  /** Violations importing it, by `${importerId}\0${edgeKey}`. */
  violations: Map<string, EdgeViolation>
  /** Whether its code was handed to the listeners (a handoff's key has no module: `EdgeViolation.handoff`). */
  emitted: boolean
  /**
   * Dev `behavior: 'error'`: the violations of answers that defer it to the
   * bundler's request (`EdgeViolation.pending`), every answer's, by
   * `${importerId}\0${edgeKey}`. A request of the edge by an answer no
   * commit recorded (overtaken) fails its caller with the error, reported
   * nowhere else (`confirm`). An entry is per edge, not per answer: every
   * overtaken caller that names the edge fails, whenever it requests it.
   * It lives until its importer's file is removed (`forget`) or a watch
   * build no longer holds the importer (`hold`); no request and no other
   * answer's commit or retirement releases it. Its memory is bounded by
   * those two (dev: an entry per deferred edge of a file still there).
   */
  deferred?: Map<string, EdgeViolation>
}

/** A compile output, as `compileModule` returns it (structural). */
export interface CompiledOutputLike {
  output: string
  facts: { planners: Record<string, unknown> }
}

/**
 * An importer's record of one answer (`ImportProtectionEnv.judge`), which
 * `commit` writes for a current answer: plain data.
 */
export interface IpRecord {
  /** The output's violations (every environment's: a handoff's are another's). */
  violations: Array<EdgeViolation>
  clientReferences: boolean
  /** The output is the env module (its client references are decided by it). */
  envOutput: boolean
  /** The edges its plan judged; null: none (the planner did not run). */
  edges: ReturnType<typeof judgedEdgesOf>
  /** A shared module (its own violation): what it was served as; null: it is none. */
  self: { state: 'mock' | 'real'; self: EdgeViolation } | null
}

/** An edge module a judgement's code names (`defineEdges`), with `allowImport`'s decision on it (null: undecided, the mock). */
export interface EdgeDefinition {
  key: string
  content: EdgeModuleContent
  /** Its code is handed to the listeners (a handoff's key has none: `EdgeViolation.handoff`). */
  emit: boolean
  verdict: 'mock' | 'real' | null
  /** Dev `behavior: 'error'`: the violation the bundler's request of the edge decides (`RegisteredModule.deferred`); null: none. */
  deferred: EdgeViolation | null
}

/** One answer judged by import protection (`ImportProtectionEnv.judge`). */
export interface Judgement {
  record: IpRecord
  edgeModules: Array<EdgeDefinition>
  /** A shared module's code to serve instead of the output (`judgeSelf`): its mock, or a re-export of the real file. */
  replacement?: { code: string; id: string }
  /** Fails the module, current or not (dev `behavior: 'error'`). */
  error: Error | null
  /**
   * What a commit tells (`onViolation`, the dev reporter), in order; each
   * asks `current()` again after it waited (a callback can outlast its
   * answer: a newer one overtook it).
   */
  reports: Array<Report>
}

/** One report of a commit (`Judgement.reports`). */
export type Report = (current: () => boolean) => Promise<void>

/** Runs a commit's reports in order, each while its answer is current. */
export async function runReports(
  reports: ReadonlyArray<Report>,
  current: () => boolean = () => true,
): Promise<void> {
  for (const report of reports) {
    if (!current()) {
      return
    }
    await report(current)
  }
}

/** The trace of a report that prints none (each `violationInfo` copies it). */
const NO_TRACE: Trace = { steps: [], fromEntry: false }

/**
 * One compile environment's import protection: its edges, edge modules,
 * shared modules and importer records (an Rsbuild layer's module of a file
 * is the layer environment's).
 */
export class ImportProtectionEnv {
  /** Resolved edges of every judged importer (trace steps). */
  readonly edges: EdgeIndex
  /**
   * The bundler's graph (dev: the dev server's module graphs; a build's
   * finished one, set by `surviving`).
   */
  graph: NodeGraph | null = null
  /** The modules (canonical ids) that are client references here (`ImportEdgesFacts.clientReferences`). @internal */
  readonly clientReferences = new Set<string>()
  /** Dev report queue (`useDevReporter`). */
  reporter: DevReporter | null = null
  readonly modules = new Map<string, RegisteredModule>()
  /** The edge modules of each importer's last compile, by importer id. */
  private readonly byImporter = new Map<
    string,
    { importerId: string; keys: Set<string> }
  >()
  private readonly importersByFile = new IdsByFile()
  /** The edge keys holding a deferred violation (`RegisteredModule.deferred`), by its importer's file: what `forget` and `hold` release. */
  private readonly deferredByFile = new Map<string, Set<string>>()
  /** The shared modules (`Shared`), by module id (`normalizePath`). */
  private readonly shared = new Map<string, Shared>()
  /** Dev: pending violations confirmed by the bundler's request (`${importerId}\0${edgeKey}`). */
  private readonly confirmed = new Set<string>()
  private runtimeEmitted = false

  constructor(
    private readonly ip: ImportProtection,
    readonly name: string,
    readonly type: EnvType,
  ) {
    this.edges = new EdgeIndex(ip.readSource)
  }

  /** What reports and callbacks call this environment (`info.env`). */
  get publicName(): string {
    return this.ip.publicNameOf(this.name)
  }

  /** Dev: print reports through `sink` once the graph knows the importer (`reachable`). */
  useDevReporter(
    sink: ReportSink,
    options?: Pick<DevReporterOptions, 'setTimer' | 'clearTimer'>,
  ): DevReporter {
    this.reporter?.close()
    this.reporter = new DevReporter({
      config: this.ip.config,
      report: this.ip.report,
      sink,
      reachable: (id) => this.reachable(id),
      ...options,
    })
    return this.reporter
  }

  /**
   * Dev `log: 'always'` on a host whose compilation keeps modules it did not
   * compile again (Rspack): the violations of such an importer's record are
   * reported again, as every compilation bundling them reports them.
   */
  async reportAgain(info: unknown): Promise<void> {
    const record = info as RspackImportProtectionBuildInfo | undefined
    if (
      record?.version !== RSPACK_BUILD_INFO_VERSION ||
      record.env !== this.name ||
      this.ip.config.mode !== 'dev' ||
      this.ip.config.log !== 'always'
    ) {
      return
    }
    for (const v of record.violations) {
      if (
        v.env !== this.name ||
        v.behavior !== 'mock' ||
        v.pending ||
        // (a denied handoff is reported with the module it brings, and a
        // shared module by `reportShared`)
        v.handoff ||
        v.self ||
        (await this.decide(v))
      ) {
        continue
      }
      await this.notify(v)
      this.report(v)
    }
  }

  /** Whether the graph knows how `importerId` is reached. */
  reachable(importerId: string): boolean {
    const g = this.graph
    if (!g) {
      return false
    }
    const node = { env: this.name, id: importerId }
    if (g.isEntry(node)) {
      return true
    }
    for (const importers of [
      (g.walkImporters ?? g.importers)(node) ??
        this.edges.importers(importerId),
      this.ip.handoffImporters(node, g),
    ]) {
      for (const _ of importers) {
        return true
      }
    }
    return false
  }

  /** The whole trace of an importer from the graph as it is now. */
  trace(importerId: string, graph = this.graph): Trace {
    return traceOf(
      { env: this.name, id: importerId },
      graph,
      (env) => this.ip.edgesOf(env),
      (node) => this.ip.handoffImporters(node, graph),
    )
  }

  /**
   * An asset id (`isAssetId`: `x.ts?raw`, `x.svg?url`, `?inline`, `?worker`)
   * is the file's bytes and never compiled, so the planner cannot make it its
   * own violation: the same verdict, by its bytes (`bytesViolation`), as the
   * output of a compile, for the host to judge (`judge`, through
   * `StartCompilerSession.transform`). Null when nothing can deny it here.
   * On a server only the static edge is judged: the text or URL of a
   * client-only file runs nothing of it there.
   */
  assetOutput(id: string): CompiledOutputLike | null {
    if (this.type !== 'client' || id.startsWith('\0')) {
      return null
    }
    const own = this.bytesViolation(id)
    return {
      output: id,
      facts: {
        planners: {
          [IMPORT_EDGES_PLANNER]: { violations: { [id]: own ? [own] : [] } },
        },
      },
    }
  }

  /**
   * The violation a file is of its own in this environment as its bytes
   * reach it (an asset query, an asset of the output): its file rule, or a
   * denying marker its text mentions (`ImportProtection.bytesRule`): `text`
   * when the host has the bytes it emits (else the file's). Null when
   * nothing denies it.
   */
  bytesViolation(id: string, text?: string): EdgeViolation | null {
    const { path } = identify(id)
    const rule = this.ip.bytesRule(
      this.type,
      id,
      ASSET_FILE_RE.test(path) ? null : (text ?? this.ip.readSource(path)),
    )
    return (
      rule &&
      selfViolationOf(this.ip.config, this, id, rule, {
        names: [],
        hasDefault: true,
      })
    )
  }

  /**
   * Judges a compile of an id of this environment (fresh or cached) and
   * writes nothing an importer owns (`commit` does, for a current answer
   * only): the importer's record (its violations, judged edges, client
   * references, what a shared module was served as), its edge modules with
   * `allowImport`'s decision on each (`defineEdges` defines them for every
   * answer: its code names them), a shared module's code (`judgeSelf`:
   * its importers in the graph now), in dev the error of `behavior: 'error'` violations
   * `allowImport` does not allow (the module must not be served, current or
   * not), and the reports a commit runs (`onViolation`, the dev reporter).
   * A build reports a served mock on survival (`surviving`), a dev compile
   * now, as its only violation (its imports reach nothing). A promise only
   * when something is asked now (`allowImport`; a module's own violation).
   */
  judge(
    importerId: string,
    out: CompiledOutputLike,
  ): Judgement | Promise<Judgement> {
    const all = violationsOf(out)
    // a shared module's code is its mock or a re-export of the real file:
    // the file's own imports are its real module's (`?tss-real`)
    const own = all.find((v) => v.self && v.env === this.name)
    const violations = own ? [own] : all
    const judged = own ? null : judgedEdgesOf(out)
    const record: IpRecord = {
      violations,
      clientReferences: clientReferencesOf(out),
      envOutput: out.output === 'env',
      // the edges its plan judged, a cached plan's as a fresh one's; none
      // (the planner did not run: the module imports nothing now): what it
      // imported before is no edge any more
      edges: judged,
      self: null,
    }
    const defers =
      this.ip.config.mode === 'dev' && this.ip.config.behavior === 'error'
    const edgeModules: Array<EdgeDefinition> = []
    for (const v of violations) {
      if (v.env === this.name) {
        edgeModules.push({
          key: v.module.key,
          content: v.module.content,
          emit: !v.handoff,
          verdict: null,
          deferred: defers && v.pending && v.behavior === 'error' ? v : null,
        })
      }
    }
    const judgement: Judgement = {
      record,
      edgeModules,
      error: null,
      reports: [],
    }
    if (!own) {
      return violations.length > 0
        ? this.judgeImports(judgement, violations)
        : judgement
    }
    return this.judgeSelf(judgement, own)
  }

  /**
   * `judge` of a shared module (its own violation): its mock, reported in
   * dev now (a build reports it on survival, `surviving`), without asking
   * `allowImport`: no import of it is read. A `'use client'` file a server
   * component hands over is real when `allowImport` allows each such
   * import (`handoffsTo`): a re-export of the real file.
   */
  private async judgeSelf(
    judgement: Judgement,
    self: EdgeViolation,
  ): Promise<Judgement> {
    const real = await this.handedReal(self)
    judgement.record.self = { state: real ? 'real' : 'mock', self }
    if (real) {
      judgement.replacement = this.realOf(self)
      return judgement
    }
    judgement.replacement = this.mockOf(self)
    if (this.ip.config.mode !== 'dev') {
      return judgement
    }
    const errors: Array<DevReport> = []
    for (const { v, owner } of this.ip.reportsSharedLate
      ? []
      : this.reportsOf(self, null)) {
      if (v.behavior === 'error') {
        errors.push(owner.devReport(v))
      }
      judgement.reports.push(async (current) => {
        await owner.notify(v)
        if (current()) {
          owner.report(v)
        }
      })
    }
    judgement.error = this.errorOf(errors)
    return judgement
  }

  /**
   * `judge` of a compile's imports: `allowImport`'s answer on each, asked at
   * the compile (a denied file compiled before the bundler resolves the
   * import then finds it allowed) and carried by its edge module's
   * definition; in dev, the violations it does not allow are reported.
   */
  private judgeImports(
    judgement: Judgement,
    violations: Array<EdgeViolation>,
  ): Judgement | Promise<Judgement> {
    const dev = this.ip.config.mode === 'dev'
    if (!dev && !this.ip.config.allowImport) {
      return judgement
    }
    return (async () => {
      const errors: Array<DevReport> = []
      for (const v of violations) {
        if (v.env !== this.name || v.pending) {
          continue
        }
        const allowed = await this.allows(v)
        // (no `allowImport`: no decision, the edge stays undecided)
        if (!v.self && this.ip.config.allowImport) {
          for (const e of judgement.edgeModules) {
            if (e.key === v.module.key) {
              e.verdict = allowed ? 'real' : 'mock'
            }
          }
        }
        // (a denied handoff is reported when the module it brings compiles
        // as its mock: `devReportsOf`)
        if (dev && !allowed && !v.handoff) {
          if (v.behavior === 'error') {
            errors.push(this.devReport(v))
          }
          judgement.reports.push(async (current) => {
            await this.notify(v)
            if (current()) {
              this.report(v)
            }
          })
        }
      }
      judgement.error ??= this.errorOf(errors)
      return judgement
    })()
  }

  /**
   * Defines a judgement's edge modules (`judge`), for every answer, current
   * or not: the answer's code names them, and the bundler loads what its
   * caller's code names. Content-addressed and idempotent (Rspack: their
   * virtual files are written through `onEdgeModule` before the importer's
   * dependencies resolve); `allowImport`'s decision on an edge is the
   * memo's answer, the same for every answer that asks it.
   */
  defineEdges(edgeModules: ReadonlyArray<EdgeDefinition>): void {
    for (const e of edgeModules) {
      const m = this.defineModule(e.key, e.content, e.emit)
      if (e.verdict) {
        m.verdict = e.verdict
        delete m.restored
      }
      if (e.deferred) {
        ;(m.deferred ??= new Map()).set(
          `${e.deferred.importerId}\u0000${e.deferred.edgeKey}`,
          e.deferred,
        )
        const file = traceFile(e.deferred.importerId)
        let keys = this.deferredByFile.get(file)
        if (!keys) {
          keys = new Set()
          this.deferredByFile.set(file, keys)
        }
        keys.add(e.key)
      }
    }
  }

  /**
   * Writes a current answer's importer record (`judge`): its violations
   * (and releases the edges of its previous record it no longer has), its
   * judged edges (the index's one writer), its client references, and the
   * verdict on a module that is its own violation.
   */
  commit(importerId: string, record: IpRecord): void {
    this.register(importerId, record.violations)
    if (record.clientReferences) {
      this.clientReferences.add(normalizePath(importerId))
    } else if (this.clientReferences.size > 0 && record.envOutput) {
      this.clientReferences.delete(normalizePath(importerId))
    }
    if (record.edges) {
      this.edges.set(importerId, record.edges.edges, record.edges.revision)
    } else {
      this.edges.delete(importerId)
    }
    if (record.self) {
      this.shared.set(normalizePath(importerId), record.self)
    } else if (this.shared.size > 0) {
      this.shared.delete(normalizePath(importerId))
    }
  }

  /**
   * Retires an id's importer record: a current answer that compiled nothing
   * of it (untouched, or no longer admitted) holds no import. A failed answer
   * keeps the record (a compile error) or commits its judged one (an
   * import-protection error).
   */
  retire(importerId: string): void {
    if (this.byImporter.has(importerId)) {
      this.importersByFile.delete(importerId, traceFile(importerId))
      this.forgetImporter(importerId)
    }
    this.edges.delete(importerId)
    if (this.clientReferences.size > 0) {
      this.clientReferences.delete(normalizePath(importerId))
    }
    if (this.shared.size > 0) {
      this.shared.delete(normalizePath(importerId))
    }
  }

  /**
   * What a shared module served as its mock is reported as (SPEC J6.6):
   * the denied handoffs that bring it (each of its own environment, at its
   * position: `handoffsTo`), else itself (no import of it is read: its
   * trace names how it was reached).
   */
  private reportsOf(
    self: EdgeViolation,
    graph: NodeGraph | null,
  ): Array<{ v: EdgeViolation; owner: ImportProtectionEnv }> {
    const out = this.deniedHandoffsTo(self, graph)
    return out.length > 0 ? out : [{ v: self, owner: this }]
  }

  /** The handoffs of a shared module `allowImport` does not allow (`handoffsTo`). */
  private deniedHandoffsTo(
    self: EdgeViolation,
    graph: NodeGraph | null,
  ): Array<{ v: EdgeViolation; owner: ImportProtectionEnv }> {
    return this.handoffsTo(self, graph).filter(
      ({ v, owner }) => owner.modules.get(v.module.key)?.verdict !== 'real',
    )
  }

  /** Whether the handoffs of a shared module make it real: it has some, and `allowImport` allows each (`handoffsTo`). */
  private async handedReal(self: EdgeViolation): Promise<boolean> {
    const handoffs = this.handoffsTo(self, this.graph)
    let real = this.ip.config.allowImport !== undefined && handoffs.length > 0
    for (const { v, owner } of real ? handoffs : []) {
      real &&= await owner.decide(v)
    }
    return real
  }

  /**
   * Rsbuild, at the close of a compilation (after every module of it built
   * or was restored): the shared modules whose handoffs now make them
   * otherwise than they were served (one an Rspack compilation built before
   * the server components' records were known: a build on the persistent
   * cache), by id, to build again. A rebuild reads the same records: it
   * serves what they make it.
   */
  async handoffMismatches(): Promise<Array<string>> {
    const out: Array<string> = []
    for (const [id, { state, self }] of this.shared) {
      if (
        this.ip.handoffSources(this.name, self.resolved!).length > 0 &&
        (await this.handedReal(self)) !== (state === 'real')
      ) {
        out.push(id)
      }
    }
    return out
  }

  /**
   * The server components' imports that hand a `'use client'` file's
   * module to this environment (`EdgeViolation.handoff`): the denied
   * imports of the file recorded in each environment whose client
   * references this one renders, by the importers `graph` names there,
   * else those its records name. One per import (a specifier).
   */
  private handoffsTo(
    self: EdgeViolation,
    graph: NodeGraph | null,
  ): Array<{ v: EdgeViolation; owner: ImportProtectionEnv }> {
    const target = self.resolved!
    const out: Array<{ v: EdgeViolation; owner: ImportProtectionEnv }> = []
    for (const source of this.ip.handoffSources(this.name, target)) {
      const importers =
        graph?.importers({ env: source.name, id: target }) ??
        [...source.edges.importers(target)].map((id) => ({
          env: source.name,
          id,
        }))
      for (const from of importers) {
        for (const v of source.handoffsOf(from.id, target)) {
          out.push({ v, owner: source })
        }
      }
    }
    return out
  }

  /** A shared module's real state: a re-export of the file's module lifting what denied it (`realId`); what is not code passes through (no replacement). */
  private realOf(
    self: EdgeViolation,
  ): { code: string; id: string } | undefined {
    const id = self.importerId
    // (no second id: an asset's bytes, a virtual module, passed through)
    if (!isCode(id)) {
      return undefined
    }
    const c = self.module.content
    return {
      code: allowedModuleCode(
        c,
        realSpecifier(realId(id, c.lift ?? 'all'), id),
      ),
      id: this.ip.ids.specifier({
        env: this.name,
        kind: 'edge',
        key: self.module.key,
      }),
    }
  }

  /** The mock a shared module is served as, rendered from the judged violation (no registered edge read). */
  private mockOf(self: EdgeViolation): { code: string; id: string } {
    const key = self.module.key
    return {
      code: mockModuleCode(
        self.module.content,
        this.ip.ids.specifier({ env: this.name, kind: 'runtime' }),
        this.ip.productionMock,
        this.publicName,
      ),
      id: this.ip.ids.specifier({ env: this.name, kind: 'edge', key }),
    }
  }

  /**
   * `allowImport`'s answer on an import: the one owner of the decision, asked
   * once per import (`dedupeKey`) before anything depends on it; it writes
   * nothing (a judgement's answer can be overtaken). The answer is the
   * state of its edge module (`served`, written by its definition:
   * `defineEdges`, `decide`), which brings the module into environments of
   * this type while the import is there (`allowedImporters`); `false` or
   * nothing is the normal outcome under `behavior`.
   */
  private async allows(v: EdgeViolation): Promise<boolean> {
    const { allowImport } = this.ip.config
    // (a URL is never opened: no bundler tells which module it came from)
    if (!allowImport || (v.resolved !== null && isUrlForm(v.resolved))) {
      return false
    }
    const { publicName } = this
    const answers = this.ip.answersOf(publicName)
    const key = dedupeKey(v, publicName)
    let answer = answers.get(key)
    if (!answer) {
      answer = (async () =>
        (await allowImport(allowImportInfo(v, this.ip.config, publicName))) ===
        true)()
      answers.set(key, answer)
    }
    return answer
  }

  /**
   * `allows`, its answer written as the state of the import's edge module
   * or handoff (outside a judgement: an edge module about to load,
   * `confirm`; a restored record, `restoredMismatches`, `reportAgain`; a
   * handoff of a shared module, `judgeSelf`).
   */
  private async decide(v: EdgeViolation): Promise<boolean> {
    const allowed = await this.allows(v)
    // (no `allowImport`: no decision, the edge stays undecided)
    if (!v.self && this.ip.config.allowImport) {
      const m =
        this.modules.get(v.module.key) ??
        this.defineModule(v.module.key, v.module.content, false)
      m.verdict = allowed ? 'real' : 'mock'
      delete m.restored
    }
    return allowed
  }

  /** The denied client-reference imports of `target` by `importerId` recorded here, one per import (a specifier: `EdgeViolation.handoff`). @internal */
  handoffsOf(importerId: string, target: string): Array<EdgeViolation> {
    const out: Array<EdgeViolation> = []
    for (const m of this.modules.values()) {
      if (m.content.resolved !== target) {
        continue
      }
      for (const v of m.violations.values()) {
        if (v.handoff && v.importerId === importerId) {
          out.push(v)
        }
      }
    }
    return out
  }

  /**
   * Tells `onViolation` about an import that stayed a violation: once with
   * `log: 'once'` and in a build. `trace`: the trace when the caller has it
   * (a build's, read once from its finished graph); otherwise read from the
   * graph when the event's trace is first read.
   */
  private async notify(v: EdgeViolation, trace?: Trace): Promise<void> {
    const { onViolation, log, mode } = this.ip.config
    if (!onViolation) {
      return
    }
    if (mode === 'build' || log === 'once') {
      const notified = this.ip.notifiedOf(this.publicName)
      const key = dedupeKey(v, this.publicName)
      if (notified.has(key)) {
        return
      }
      notified.add(key)
    }
    const returned: unknown = await onViolation(
      violationInfo(
        v,
        this.ip.config,
        trace ?? (() => this.trace(v.importerId)),
        this.publicName,
      ),
    )
    if (returned === false) {
      this.ip.warnOnViolationFalse()
    }
  }

  /**
   * Replays an Rspack module's `buildInfo` record (a module restored from the
   * persistent cache): an importer's violations and edges, and what a
   * shared module was served as. A module compiled in this process wrote
   * its own.
   */
  replay(importerId: string, info: unknown): void {
    const record = info as RspackImportProtectionBuildInfo | undefined
    if (
      record?.version === RSPACK_BUILD_INFO_VERSION &&
      record.env === this.name
    ) {
      const ref = this.ip.ids.parse(importerId)
      if (ref?.kind === 'edge') {
        // (its resource carries its content: defined before its importer's record)
        const content = this.ip.ids.content?.(importerId)
        const m =
          this.modules.get(ref.key) ??
          (content && this.defineModule(ref.key, content, false))
        if (record.served && m && !m.verdict) {
          m.verdict = record.served
          m.restored = true
        }
        return
      }
      this.register(importerId, record.violations)
      if (record.clientReferences) {
        this.clientReferences.add(normalizePath(importerId))
      }
      const self = record.violations.find((v) => v.self)
      if (self && !this.shared.has(normalizePath(importerId))) {
        this.shared.set(normalizePath(importerId), {
          state: record.served ?? 'mock',
          self,
        })
      }
      // a module compiled in this process indexed its edges itself
      if (record.edges && !this.edges.has(importerId)) {
        this.edges.set(importerId, record.edges, record.revision ?? null)
      }
    }
  }

  /**
   * The restored edge modules (`RegisteredModule.restored`: Rspack's persistent
   * cache) whose `allowImport` answer (asked once per import, now if not
   * yet) differs from the state their record says was served: the ids to
   * build again (by their id among our modules), the state their rebuild
   * loads written.
   */
  async restoredMismatches(): Promise<Array<string>> {
    const out: Array<string> = []
    for (const [key, m] of this.modules) {
      if (!m.restored) {
        continue
      }
      const served = m.verdict
      const [first] = m.violations.values()
      // (`decide` writes the state its rebuild loads)
      const real = await this.decide(
        first ?? this.violationOfContent(key, m.content),
      )
      if (real !== (served === 'real')) {
        out.push(this.ip.ids.specifier({ env: this.name, kind: 'edge', key }))
      }
    }
    return out
  }

  /**
   * Whether a module restored from the persistent cache with this record must
   * be built again: a record of another version is not restorable (an
   * earlier build wrote the cache; `replay` skips it), and in development a
   * record's violations are this session's to report (another session
   * reported them).
   */
  unjudged(importerId: string, info: unknown): boolean {
    if ((info as { version?: unknown }).version !== RSPACK_BUILD_INFO_VERSION) {
      return true
    }
    const record = info as RspackImportProtectionBuildInfo
    return (
      this.ip.config.mode === 'dev' &&
      record.env === this.name &&
      record.violations.length > 0 &&
      !this.byImporter.has(importerId)
    )
  }

  /**
   * Development: whether an edge module of the compilation must be built
   * again by this session: pending violations it never confirmed were another
   * session's to report.
   */
  unconfirmed(resource: string): boolean {
    if (this.ip.config.mode !== 'dev') {
      return false
    }
    const ref = this.ip.ids.parse(resource)
    const m =
      ref?.kind === 'edge' && ref.env === this.name
        ? this.modules.get(ref.key)
        : undefined
    if (!m) {
      return false
    }
    for (const [key, v] of m.violations) {
      if (v.pending && !this.confirmed.has(key)) {
        return true
      }
    }
    return false
  }

  /**
   * What the Rspack loader stores in an importer's `buildInfo`: its judged
   * record (`IpRecord`: the violations, judged edges, client references,
   * and the verdict it was served in), plain data a restore replays
   * (`replay`). Null when there is nothing to keep.
   */
  buildInfoOf(record: IpRecord): {
    key: string
    value: RspackImportProtectionBuildInfo
  } | null {
    const edges = record.edges?.edges ?? []
    const revision = record.edges?.revision ?? null
    const served = record.self?.state
    return record.violations.length > 0 ||
      edges.length > 0 ||
      record.clientReferences
      ? {
          key: RSPACK_BUILD_INFO_KEY,
          value: {
            version: RSPACK_BUILD_INFO_VERSION,
            env: this.name,
            violations: record.violations,
            ...(edges.length > 0 && { edges }),
            ...(revision !== null && { revision }),
            ...(served && { served }),
            ...(record.clientReferences && { clientReferences: true as const }),
          },
        }
      : null
  }

  /** What the Rspack loader stores in an edge module's `buildInfo`: the state it was served in (null: never decided, the mock). */
  edgeBuildInfo(
    id: string,
  ): { key: string; value: RspackImportProtectionBuildInfo } | null {
    const ref = this.ip.ids.parse(id)
    const served = ref?.kind === 'edge' && this.modules.get(ref.key)?.verdict
    return served
      ? {
          key: RSPACK_BUILD_INFO_KEY,
          value: {
            version: RSPACK_BUILD_INFO_VERSION,
            env: this.name,
            violations: [],
            served,
          },
        }
      : null
  }

  private register(importerId: string, violations: Array<EdgeViolation>): void {
    const keys = new Set<string>()
    for (const v of violations) {
      if (v.env !== this.name) {
        continue
      }
      keys.add(v.module.key)
      this.defineModule(
        v.module.key,
        v.module.content,
        !v.handoff,
      ).violations.set(`${v.importerId}\u0000${v.edgeKey}`, v)
    }

    const previous = this.byImporter.get(importerId)?.keys
    if (!previous) {
      this.importersByFile.add(importerId, traceFile(importerId))
    }
    this.byImporter.set(importerId, { importerId, keys })
    if (previous) {
      for (const key of previous) {
        if (!keys.has(key)) {
          this.release(importerId, key)
        }
      }
    }
  }

  /** Dev: queues a mock report; returns the report of an `error` violation (the importer must fail). */
  private report(v: EdgeViolation): Array<DevReport> {
    const report = this.devReport(v)
    if (v.behavior === 'error') {
      return [report]
    }
    this.reporter?.enqueue(report)
    return []
  }

  /** Dev: the report of a violation (its trace read from the graph when first read). */
  private devReport(v: EdgeViolation): DevReport {
    return {
      violation: v,
      info: violationInfo(
        v,
        this.ip.config,
        () => this.trace(v.importerId),
        this.publicName,
      ),
    }
  }

  /**
   * Development, on a host that reports shared modules from its final graph
   * (`ImportProtection.reportsSharedLate`: Rsbuild's `finishModules`): the
   * shared modules the compilation's graph reaches, served as their mock,
   * reported now (`reportsOf`). `log` says how often: `'once'` drops what
   * was reported (`notify`, the reporter), `'always'` reports them in every
   * compilation bundling them. The errors of `behavior: 'error'` are
   * returned: the compilation fails with them.
   */
  async reportShared(): Promise<Array<string>> {
    const { graph } = this
    if (this.ip.config.mode !== 'dev' || !graph) {
      return []
    }
    const errors: Array<DevReport> = []
    for (const { state, self } of this.shared.values()) {
      if (state !== 'mock' || !this.reachable(self.importerId)) {
        continue
      }
      for (const { v, owner } of this.reportsOf(self, graph)) {
        await owner.notify(v)
        errors.push(...owner.report(v))
      }
    }
    const error = this.errorOf(errors)
    return error ? [error.message] : []
  }

  private errorOf(errors: Array<DevReport>): Error | null {
    return errors.length === 0
      ? null
      : devViolationError(errors, this.ip.report)
  }

  /** The module an edge module `allowImport` allowed re-exports (`realId`: what its import lifts); null for any other id. */
  allowedTarget(id: string): string | null {
    const ref = this.ip.ids.parse(id)
    const m = ref?.kind === 'edge' ? this.modules.get(ref.key) : undefined
    const content = m?.verdict === 'real' ? m.content : undefined
    return content?.resolved
      ? realId(content.resolved, content.lift ?? null)
      : null
  }

  /**
   * The bundler requested an edge module from the transformed importer, so
   * the import survived its TypeScript transform, and the module is about to
   * load: `allowImport` decides now (its transparent state or the mock). In
   * dev, the pending violations of a module it does not allow are reported,
   * or returned as the error the importer fails with (`behavior: 'error'`).
   * Null, synchronously, when there is nothing to do (the common case).
   */
  confirm(id: string): Promise<Error | null> | null {
    const ref = this.ip.ids.parse(id)
    if (ref?.kind !== 'edge') {
      return null
    }
    const m = this.modules.get(ref.key)
    if (!m) {
      return null
    }
    const pending: Array<[string, EdgeViolation]> = []
    if (this.ip.config.mode === 'dev') {
      for (const [key, v] of m.violations) {
        // an `error` violation fails every request (its importer is not cached)
        if (
          v.pending &&
          (v.behavior === 'error' ||
            this.ip.config.log === 'always' ||
            !this.confirmed.has(key))
        ) {
          pending.push([key, v])
        }
      }
    }
    // an answer no commit recorded (overtaken) still fails its own caller,
    // which requests the edge its code names; nothing reports it
    const overtaken: Array<EdgeViolation> = []
    for (const [key, v] of m.deferred ?? []) {
      if (!m.violations.has(key)) {
        overtaken.push(v)
      }
    }
    if (
      pending.length === 0 &&
      overtaken.length === 0 &&
      !this.ip.config.allowImport
    ) {
      return null
    }
    return (async () => {
      const [first] = m.violations.values()
      // (a shared module is not asked here: `judgeSelf` chose its code)
      if (
        !first?.self &&
        (await this.decide(
          first ?? this.violationOfContent(ref.key, m.content),
        ))
      ) {
        for (const [key] of pending) {
          this.confirmed.add(key)
        }
        return null
      }
      const errors: Array<DevReport> = []
      for (const [key, v] of pending) {
        this.confirmed.add(key)
        await this.notify(v)
        errors.push(...this.report(v))
      }
      for (const v of overtaken) {
        errors.push(this.devReport(v))
      }
      return this.errorOf(errors)
    })()
  }

  /**
   * Rspack: the violations a request of an import-protection module in a
   * child compiler of this environment (a worker or service-worker
   * plugin's) stands for: an edge module's, of its importer; the
   * runtime's, of the module that is its own violation. The modules are
   * virtual files of the environment's compiler, which a child compiler
   * cannot load, so each fails the build (`childCompilerReports`). Null for
   * any other request, or when no violation is known.
   */
  childCompilerViolations(
    request: string,
    issuer: string | undefined,
  ): Array<EdgeViolation> | null {
    const ref = this.ip.ids.parse(request)
    if (ref?.env !== this.name || !issuer) {
      return null
    }
    const file = normalizePath(issuer)
    const ofImporter = (v: EdgeViolation) => traceFile(v.importerId) === file
    let violations: Array<EdgeViolation>
    if (ref.kind === 'edge') {
      const m = this.modules.get(ref.key)
      violations = m
        ? [...m.violations.values()].filter((v) => !v.self && ofImporter(v))
        : []
      if (m && violations.length === 0) {
        violations.push(this.violationOfContent(ref.key, m.content))
      }
    } else {
      violations = [...this.modules.values()].flatMap((one) =>
        [...one.violations.values()].filter((v) => v.self && ofImporter(v)),
      )
    }
    return violations.length > 0 ? violations : null
  }

  /**
   * The reports of a child compiler's violations (`childCompilerViolations`),
   * each told to `onViolation` with its trace in the child compilation's
   * `graph` (null: the records' trace): errors, whatever the behavior.
   */
  async childCompilerReports(
    violations: ReadonlyArray<EdgeViolation>,
    graph: NodeGraph | null,
  ): Promise<Array<string>> {
    const reports: Array<string> = []
    for (const v of violations) {
      const denied = { ...v, behavior: 'error' as const }
      const trace = this.trace(v.importerId, graph)
      await this.notify(denied, trace)
      const info = violationInfo(denied, this.ip.config, trace, this.publicName)
      reports.push(
        formatViolation(denied, info, this.ip.report, {
          childCompiler: true,
        }),
      )
    }
    return reports
  }

  /** The violation an edge module stands for when no record of it was read: an importer restored from a persistent cache. */
  private violationOfContent(
    key: string,
    content: EdgeModuleContent,
  ): EdgeViolation {
    const importer = path.resolve(this.ip.config.root, content.importer)
    return {
      edgeKey: content.edgeKey,
      env: this.name,
      envType: this.type,
      rule: content.rule,
      specifier: content.specifier,
      importer,
      importerId: importer,
      resolved: content.resolved,
      loc: null,
      snippet: null,
      behavior: this.ip.config.behavior,
      module: { key, content },
    }
  }

  /**
   * An edge module of this environment: registered unless it is known, and
   * emitted (the runtime first) unless it is a handoff's key only (`emit`:
   * `EdgeViolation.handoff`). @internal
   */
  defineModule(
    key: string,
    content: EdgeModuleContent,
    emit = true,
  ): RegisteredModule {
    let m = this.modules.get(key)
    if (!m) {
      m = { content, violations: new Map(), emitted: false }
      this.modules.set(key, m)
    }
    if (emit && !m.emitted) {
      m.emitted = true
      this.defineRuntime()
      this.ip.emit(
        { env: this.name, kind: 'edge', key },
        () => this.edgeLoad(key)!,
      )
    }
    return m
  }

  /** The environment's mock runtime, emitted once. @internal */
  defineRuntime(): void {
    if (!this.runtimeEmitted) {
      this.runtimeEmitted = true
      this.ip.emit({ env: this.name, kind: 'runtime' }, () =>
        this.ip.runtimeLoad(this.name),
      )
    }
  }

  /**
   * Forgets the importer records (edges, violations, shared state) of the
   * module ids a compilation that just finished building does not hold
   * (`holds`, by module id: one file has an id per output): an importer the
   * app no longer imports, or a split-out part of a file that no longer
   * exists, asks for nothing (an allowed import). A module that comes back
   * is compiled or restored again, with its records.
   */
  hold(holds: (id: string) => boolean): void {
    for (const importerId of [...this.edges.ids()]) {
      if (!holds(importerId)) {
        this.edges.delete(importerId)
      }
    }
    for (const id of [...this.clientReferences]) {
      if (!holds(id)) {
        this.clientReferences.delete(id)
      }
    }
    for (const [id, { importerId }] of [...this.byImporter]) {
      if (!holds(importerId)) {
        this.importersByFile.delete(id, traceFile(importerId))
        this.forgetImporter(id)
      }
    }
    for (const file of [...this.deferredByFile.keys()]) {
      this.releaseDeferred(file, (importerId) => !holds(importerId))
    }
  }

  /** Forgets a deleted file's importer records (edges, violations of its ids). `allowImport` is asked once per import for the session: its answers stay. */
  forget(path: string): void {
    this.edges.forget(path)
    for (const id of this.importersByFile.take(path)) {
      this.forgetImporter(id)
    }
    for (const id of [...this.clientReferences]) {
      if (traceFile(id) === path) {
        this.clientReferences.delete(id)
      }
    }
    this.releaseDeferred(path, () => true)
  }

  /** Releases the deferred violations of importers of `file` that `gone` says are gone (`RegisteredModule.deferred`). */
  private releaseDeferred(
    file: string,
    gone: (importerId: string) => boolean,
  ): void {
    const keys = this.deferredByFile.get(file)
    if (!keys) {
      return
    }
    for (const key of keys) {
      const deferred = this.modules.get(key)?.deferred
      // (the key stays indexed under the file while one of its importers
      // still defers there)
      let remains = false
      for (const [k, v] of deferred ?? []) {
        if (traceFile(v.importerId) !== file) {
          continue
        }
        if (gone(v.importerId)) {
          deferred!.delete(k)
        } else {
          remains = true
        }
      }
      if (!remains) {
        keys.delete(key)
      }
    }
    if (keys.size === 0) {
      this.deferredByFile.delete(file)
    }
  }

  /** Forgets an importer's records (by importer id). */
  private forgetImporter(id: string): void {
    const { importerId, keys } = this.byImporter.get(id)!
    this.byImporter.delete(id)
    this.shared.delete(normalizePath(importerId))
    for (const key of keys) {
      this.release(importerId, key)
    }
  }

  private release(importerId: string, key: string): void {
    const m = this.modules.get(key)
    if (!m) {
      return
    }
    for (const k of [...m.violations.keys()]) {
      if (k.startsWith(`${importerId}\u0000`)) {
        m.violations.delete(k)
      }
    }
    // dev keeps an unreferenced module servable for a stale importer until it is reloaded
    if (m.violations.size === 0 && this.modules.size > 2048) {
      this.modules.delete(key)
    }
  }

  /** The code of an edge module of this environment in its current state (the mock unless `allowImport` allowed its edge). */
  edgeLoad(key: string): EdgeModuleLoad | null {
    const m = this.modules.get(key)
    if (!m) {
      return unknownEdgeLoad(
        this.name,
        key,
        this.ip.ids,
        this.ip.productionMock,
        this.publicName,
      )
    }
    const runtime = this.ip.ids.specifier({ env: this.name, kind: 'runtime' })
    const c = m.content
    if (m.verdict === 'real') {
      return {
        code: allowedModuleCode(
          c,
          c.resolved === null
            ? c.specifier
            : (c.loaders ?? '') +
                realSpecifier(
                  realId(c.resolved, c.lift ?? null),
                  this.ip.ids.specifier({ env: this.name, kind: 'edge', key }),
                ),
        ),
        moduleSideEffects: null,
      }
    }
    return {
      code: mockModuleCode(c, runtime, this.ip.productionMock, this.publicName),
      moduleSideEffects: c.evaluated ? true : null,
    }
  }

  /** Whether this environment registered a mock (an edge module, a module that is its own violation): a build with none reads no chunk. */
  hasMocks(): boolean {
    return this.modules.size > 0
  }

  /**
   * The chunk readers' view of this environment's mocks: its edge modules
   * and its shared modules, as they were served (an allowed edge, a shared
   * module every handoff of which is allowed, is no mock).
   */
  mocks(): MockLookup {
    const edges = mockLookup(this.ip.ids, this.name, (key) => {
      const m = this.modules.get(key)
      return m !== undefined && m.verdict !== 'real'
    })
    return (id) => {
      const shared = this.shared.get(normalizePath(id))
      if (shared && shared.state === 'mock') {
        const key = shared.self.module.key
        if (this.modules.has(key)) {
          return key
        }
      }
      return edges(id)
    }
  }

  /** A rebuild of `build --watch`: `onViolation` hears about what survives it again. */
  beginBuild(): void {
    if (this.ip.config.mode === 'build') {
      this.ip.notifiedOf(this.publicName).clear()
    }
  }

  /**
   * Whether anything imports the module that is its own violation `self`
   * in the bundler's `graph` (`NodeGraph.built`: an importer outside the
   * app included, one a file-less module holds or the file-less module
   * itself: a provide-shared module's, a container's, whose mock nothing
   * reports, as in dev), else, where the graph cannot read the
   * environment, in its records. Not the records where the graph reads it:
   * they keep an import the bundler dropped.
   */
  private imported(self: EdgeViolation, graph: NodeGraph): boolean {
    const node = { env: this.name, id: self.importerId }
    if (graph.imported) {
      return graph.imported(node)
    }
    for (const _ of graph.importers(node) ??
      this.edges.importers(self.resolved!)) {
      return true
    }
    return false
  }

  /** A shared module's violation at one of its importers (`importersIn`): what a build's report names. */
  private atImporter(
    self: EdgeViolation,
    c: Pick<Importer, 'importer' | 'importerId'>,
  ): EdgeViolation {
    const { self: _self, ...violation } = self
    return {
      ...violation,
      env: this.name,
      envType: this.type,
      edgeKey: `${self.edgeKey}\u0000${c.importerId}`,
      importer: c.importer,
      importerId: c.importerId,
    }
  }

  /**
   * Build: the modules `graph` holds as importing a shared module, for its
   * report (no verdict reads them): each the nearest module of another
   * file (an SFC's block stands for the SFC's importers), and the module
   * itself when it is an entry. An importer is checked when it is in the
   * scope, or the file's marker denies it and nothing exempts it (else:
   * R89's warning).
   */
  private importersIn(self: EdgeViolation, graph: NodeGraph): Array<Importer> {
    const target = self.resolved!
    const node = { env: this.name, id: self.importerId }
    const byMarker = self.rule.type === 'marker'
    // (the bundler's module loading a server chunk's client references:
    // plugin-rsc's in `ssr`; the handoffs are the imports, `handoffsTo`)
    const hands = this.ip.handoffSources(this.name, target).length > 0
    const out: Array<Importer> = []
    const seen = new Set<string>()
    const queue = [
      ...(graph.importers(node) ??
        [...this.edges.importers(target)].map((id) => ({
          env: this.name,
          id,
        }))),
    ]
    for (const from of queue) {
      const key = `${from.env}\0${from.id}`
      // (our modules: an allowed edge module imports `?tss-real`, a mock nothing)
      if (
        seen.has(key) ||
        (hands && from.id.startsWith('\0')) ||
        this.ip.ids.parse(from.id)
      ) {
        continue
      }
      seen.add(key)
      const importer = traceFile(from.id)
      if (importer === self.importer && from.id !== node.id) {
        // (an SFC's module imports its own blocks: its importers import it)
        queue.push(...(graph.importers(from) ?? []))
        continue
      }
      out.push({
        importer,
        importerId: from.id,
        env: from.env,
        checked:
          this.ip.inScope(importer) || (byMarker && !this.ip.exempt(importer)),
      })
    }
    if (!hands && graph.isEntry(node)) {
      out.push({
        importer: self.importer,
        importerId: self.importerId,
        env: this.name,
        checked: true,
        entry: true,
      })
    }
    return out
  }

  /**
   * A build output's verdict: the edge modules in its chunks (`liveKeys`,
   * from `rolldownMocksInChunks`/`rspackMocksInChunks`: what the final
   * client bundle holds) tell which violations stayed; a mock in no chunk is
   * no report; `onViolation` hears about each with its trace in `graph`,
   * and the reports are returned, formatted (`error` behaviour: the build
   * fails with them; `mock`: warnings). A shared module's mock is reported
   * at the denied handoffs bringing it, else at each checked import of it
   * the graph holds (`importersIn`), with R89's warning for the unchecked
   * ones.
   */
  async surviving(
    liveKeys: ReadonlyArray<string>,
    graph: NodeGraph,
    /**
     * The environment's resolver (a specifier from an importer to the id it
     * resolves to, or null): where an importer the compiler does not compile
     * imports a marked file by a name that is not the file's (a package's
     * name, an export map).
     */
    resolve?: (specifier: string, importer: string) => Promise<string | null>,
    /**
     * Vite: the denied files the output holds as assets (`bytesViolation`),
     * with the modules whose code references each: a file another plugin
     * read from disk past every import (`new URL(…, import.meta.url)`).
     */
    assets: ReadonlyArray<{
      self: EdgeViolation
      importers: ReadonlyArray<string>
    }> = [],
  ): Promise<
    Array<{
      severity: 'error' | 'warning'
      message: string
      info: ViolationInfo
    }>
  > {
    this.graph = graph
    // the shared modules whose every import is unchecked (R89), with those importers
    const unchecked = new Map<string, [EdgeViolation, Array<string>]>()
    // those nothing imports in the build's graph (`imported`): no supported
    // configuration has one (one entry per environment; a dev server reports
    // the file when it compiles it), so no report accounts for it (design 4,
    // I5)
    const unaccounted: Array<EdgeViolation> = []
    const host = graph
    /** The violations to report, each with the environment it is of. */
    const live = new Map<
      string,
      { v: EdgeViolation; owner: ImportProtectionEnv }
    >()
    const add = (v: EdgeViolation, owner: ImportProtectionEnv = this) => {
      const key = dedupeKey(v)
      if (!live.has(key)) {
        live.set(key, { v, owner })
      }
    }
    for (const key of liveKeys) {
      for (const v of this.modules.get(key)?.violations.values() ?? []) {
        if (!v.self) {
          add(v)
          continue
        }
        // (the chunk reader finds a served mock; the key may stand for other ids too)
        if (this.shared.get(normalizePath(v.importerId))?.state !== 'mock') {
          continue
        }
        const handoffs = this.deniedHandoffsTo(v, graph)
        for (const r of handoffs) {
          add(r.v, r.owner)
        }
        if (handoffs.length > 0) {
          continue
        }
        // one report per checked import that reaches it, by its importer:
        // those of the importers the output has, else every one (a barrel
        // that only re-exports it leaves no module of its own in a chunk)
        const importers = this.importersIn(v, graph)
        // (an entry: no import accounts for it, `unaccounted`)
        const checked = importers.filter((c) => c.checked && !c.entry)
        const inChunks = checked.filter(
          (c) => !host.kept || host.kept({ env: c.env, id: c.importerId }),
        )
        for (const c of inChunks.length > 0 ? inChunks : checked) {
          const owner = this.ip.liveEnv(c.env) ?? this
          add(await owner.importOf(v, c, resolve), owner)
        }
        const others = importers.filter((c) => !c.checked && !c.entry)
        if (checked.length === 0 && others.length > 0) {
          unchecked.set(v.edgeKey, [
            v,
            [...new Set(others.map((c) => c.importer))],
          ])
        } else if (checked.length === 0 && !this.imported(v, host)) {
          unaccounted.push(v)
        }
      }
    }
    // a denied file in the output, at each module referencing it (located at
    // the literal that names it), else as its own
    for (const { self, importers } of assets) {
      for (const id of importers) {
        add(
          await this.importOf(
            self,
            { importer: identify(id).path, importerId: id, env: this.name },
            resolve,
          ),
        )
      }
      if (importers.length === 0) {
        add(self)
      }
    }
    // an entry's own marker: the entry runs, whatever the form of its marker
    // import or what the host's TypeScript makes of it (SWC drops
    // `export {} from`: its mock is never imported)
    const survived = new Set(liveKeys)
    for (const [key, m] of host.kept ? this.modules : []) {
      if (survived.has(key) || m.verdict === 'real') {
        continue
      }
      for (const v of m.violations.values()) {
        if (v.ownMarker && host.kept!({ env: this.name, id: v.importerId })) {
          add(v)
        }
      }
    }
    const reports = []
    for (const key of [...live.keys()].sort()) {
      const { v, owner } = live.get(key)!
      // (read once: an event kept after the build holds no reader of it)
      const trace = owner.trace(v.importerId, graph)
      await owner.notify(v, trace)
      const info = violationInfo(v, this.ip.config, trace, owner.publicName)
      reports.push({
        severity:
          v.behavior === 'error' ? ('error' as const) : ('warning' as const),
        message: formatViolation(v, info, this.ip.report),
        info: info as ViolationInfo,
      })
    }
    // not violations (no `onViolation`, no failure): a warning per module
    for (const [v, importers] of unchecked.values()) {
      const info = violationInfo(v, this.ip.config, NO_TRACE, this.publicName)
      const message = formatUncheckedImporters(info, importers, this.ip.report)
      reports.push({
        severity: 'warning' as const,
        message,
        info: info as ViolationInfo,
      })
    }
    for (const v of unaccounted) {
      const iv = invariantViolated({
        effect: 'a denied file was replaced by its mock, which nothing reports',
        detail: `import protection: the mock of ${v.importerId} survived with no importer in the build's graph`,
      })
      reports.push({
        severity: 'warning' as const,
        message: invariantDiagnostic(
          '[tanstack-start] ',
          relativizePath(v.importer, this.ip.config.root),
          iv,
        ).message,
        info: violationInfo(
          v,
          this.ip.config,
          NO_TRACE,
          this.publicName,
        ) as ViolationInfo,
      })
    }
    return reports
  }

  /**
   * Build: the violation a shared module stands for at a checked importer
   * of this environment whose import the compiler does not read
   * (`importersIn`), found by the pattern import in its text, or, for a marked
   * file, by the literal that names the file (a package module the compiler
   * does not compile).
   */
  private async importOf(
    self: EdgeViolation,
    c: Pick<Importer, 'importer' | 'importerId' | 'env'>,
    resolve?: (specifier: string, importer: string) => Promise<string | null>,
  ): Promise<EdgeViolation> {
    const found = this.patternImportOf(c.importer, self.resolved!)
    return {
      ...this.atImporter(self, c),
      ...found,
      ...(found.pattern === null &&
        (await this.literalImportOf(c.importer, self.resolved!, resolve))),
    }
  }

  /**
   * Where an importer imports a denied file by an import the compiler does
   * not read (a package module, another plugin's import, a declaration the
   * compiler reads as a type that the host's TypeScript keeps): the first
   * string literal of its raw text naming the file, its position and code
   * frame. Read once the violation survived (a report).
   */
  private async literalImportOf(
    importer: string,
    resolved: string,
    resolve?: (specifier: string, importer: string) => Promise<string | null>,
  ): Promise<Pick<EdgeViolation, 'loc' | 'snippet' | 'specifier'> | null> {
    const text = this.ip.readSource(importer)
    if (text === null) {
      return null
    }
    const file = normalizePath(identify(resolved).path)
    let found = literalNaming(text, importer, file)
    // (a name that is not the file's: the one the resolver takes to it)
    for (const literal of resolve && !found
      ? stringLiterals(text, importer)
      : []) {
      const id = /^[^\s]+$/.test(literal.specifier)
        ? await resolve!(literal.specifier, importer)
        : null
      if (id !== null && normalizePath(identify(id).path) === file) {
        found = literal
        break
      }
    }
    if (found === null) {
      return null
    }
    const locator = new Locator(text, importer, () => null)
    const loc = locator.at(found.offset)
    return {
      loc,
      snippet: loc && locator.frame(loc),
      specifier: found.specifier,
    }
  }

  /**
   * Where an importer's pattern import reached a module that is its own
   * violation: the call in its raw text (`import.meta.glob`, …), its
   * position and code frame. Read once the violation survived (a report).
   */
  private patternImportOf(
    importer: string,
    resolved: string,
  ): Pick<EdgeViolation, 'pattern' | 'loc' | 'snippet'> {
    const text = this.ip.readSource(importer)
    const found =
      text === null
        ? null
        : findPatternImport(
            text,
            importer,
            identify(resolved).path,
            this.ip.config.root,
          )
    if (text === null || found === null) {
      return { pattern: found, loc: null, snippet: null }
    }
    const locator = new Locator(text, importer, () => null)
    const loc = locator.at(found.offset)
    return { pattern: found, loc, snippet: loc && locator.frame(loc) }
  }
}
