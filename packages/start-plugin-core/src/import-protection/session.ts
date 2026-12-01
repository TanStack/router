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
  judgesName,
} from './rules'
import { normalizeFilePath, relativizePath } from './utils'
import {
  IMPORT_EDGES_PLANNER,
  RSPACK_BUILD_INFO_KEY,
  RSPACK_BUILD_INFO_VERSION,
  allowImportInfo,
  dedupeKey,
  judgedEdgesOf,
  selfViolationOf,
  violationInfo,
  violationsOf,
} from './violations'
import { mockLookup } from './chunk-lists'
import { Locator } from './locate'
import { literalNaming } from './pattern-imports'
import { formatViolation } from './trace'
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
import type { NodeGraph, SourceReader, Trace } from './graph-trace'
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
   * reports and callbacks give it (default: its key).
   */
  addEnvironment(name: string, type: EnvType, publicName?: string): void {
    this.types.set(name, type)
    if (publicName !== undefined && publicName !== name) {
      this.publicNames.set(name, publicName)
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
   * the environment starts over (`env`).
   */
  release(name: string): void {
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
   * denied file's real module (`deniedItself`, `realId`). The patterns
   * name files: a virtual module is none (plugin-rsc names a server
   * chunk's client-reference group after its entry's file).
   */
  exempt(importerPath: string): boolean {
    const { exclude, ignoreImporters, root } = this.config
    if (
      (exclude.length === 0 && ignoreImporters.length === 0) ||
      importerPath.startsWith('\0')
    ) {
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
 * A registered edge, by its key (`ImportProtectionEnv.modules`): the
 * import's state, of which an edge module is one form. The names
 * (`modules`, `defineModule`) still say module for what holds edges.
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
  /** Whether its code was handed to the listeners (`defineModule`). */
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
  /** The output's violations. */
  violations: Array<EdgeViolation>
  /** The edges its plan judged; null: none (the planner did not run). */
  edges: ReturnType<typeof judgedEdgesOf>
  /** A shared module (SPEC J6.6): its own violation, served as its mock; null: it is none. */
  self: EdgeViolation | null
}

/** An edge module a judgement's code names (`defineEdges`), with `allowImport`'s decision on it (null: undecided, the mock). */
export interface EdgeDefinition {
  key: string
  content: EdgeModuleContent
  verdict: 'mock' | 'real' | null
  /** Dev `behavior: 'error'`: the violation the bundler's request of the edge decides (`RegisteredModule.deferred`); null: none. */
  deferred: EdgeViolation | null
}

/** One answer judged by import protection (`ImportProtectionEnv.judge`). */
export interface Judgement {
  record: IpRecord
  edgeModules: Array<EdgeDefinition>
  /** A shared module's code to serve instead of the output (`judgeSelf`): its mock. */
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
  /**
   * The shared modules (SPEC J6.6): a denied file's module that no import
   * vouched for (its plain id, `?tss-real=file` its marker denies, its
   * text), which the imports the compiler does not read share (a pattern
   * import, another plugin's, an uncompiled importer, the bundler's
   * client-reference handoff to SSR): its mock, whatever imports it. Its
   * own violation, by module id (`normalizePath`).
   */
  private readonly shared = new Map<string, EdgeViolation>()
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
        // (a shared module is reported by `reportShared`)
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
    for (const _ of (g.walkImporters ?? g.importers)(node) ??
      this.edges.importers(importerId)) {
      return true
    }
    return false
  }

  /** The whole trace of an importer from the graph as it is now. */
  trace(importerId: string, graph = this.graph): Trace {
    return traceOf({ env: this.name, id: importerId }, graph, (env) =>
      this.ip.edgesOf(env),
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
   * only): the importer's record (its violations, judged edges, whether
   * it is a shared module), its edge modules with `allowImport`'s decision
   * on each (`defineEdges` defines them for every answer: its code names
   * them), a shared module's code (`judgeSelf`: its mock), in dev the error
   * of `behavior: 'error'` violations `allowImport` does not allow (the
   * module must not be served, current or not), and the reports a commit
   * runs (`onViolation`, the dev reporter). A build reports a served mock
   * on survival (`surviving`), a dev compile now, as its only violation
   * (its imports reach nothing). A promise only when `allowImport` is
   * asked now.
   */
  judge(
    importerId: string,
    out: CompiledOutputLike,
  ): Judgement | Promise<Judgement> {
    const all = violationsOf(out)
    // a shared module's code is its mock: the file's own imports are its
    // real module's (`?tss-real`)
    const own = all.find((v) => v.self && v.env === this.name)
    const violations = own ? [own] : all
    const judged = own ? null : judgedEdgesOf(out)
    const record: IpRecord = {
      violations,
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
   * dev now (a build reports it on survival, `surviving`) as the file's own
   * violation, its trace naming what reached it, without asking
   * `allowImport`: no import of it is read.
   */
  private judgeSelf(judgement: Judgement, self: EdgeViolation): Judgement {
    judgement.record.self = self
    judgement.replacement = this.mockOf(self)
    if (this.ip.config.mode === 'dev' && !this.ip.reportsSharedLate) {
      judgement.error =
        self.behavior === 'error' ? this.errorOf([this.devReport(self)]) : null
      judgement.reports.push(async (current) => {
        await this.notify(self)
        if (current()) {
          this.report(self)
        }
      })
    }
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
        if (this.ip.config.allowImport) {
          for (const e of judgement.edgeModules) {
            if (e.key === v.module.key) {
              e.verdict = allowed ? 'real' : 'mock'
            }
          }
        }
        if (dev && !allowed) {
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
      const m = this.defineModule(e.key, e.content)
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
   * judged edges (the index's one writer), and whether it is a shared
   * module.
   */
  commit(importerId: string, record: IpRecord): void {
    this.register(importerId, record.violations)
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
    if (this.shared.size > 0) {
      this.shared.delete(normalizePath(importerId))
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
    // (what is not code has no module of its own an import could name:
    // its module is the file's, judged by itself, SPEC J6.7)
    if (!allowImport || (v.resolved !== null && !isCode(v.resolved))) {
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
   * (outside a judgement: an edge module about to load, `confirm`; a
   * restored record, `restoredMismatches`, `reportAgain`).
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
   * persistent cache): an importer's violations and edges, whether it is a
   * shared module, and what an edge module was served as. A module
   * compiled in this process wrote its own.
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
      const self = record.violations.find((v) => v.self)
      if (self && !this.shared.has(normalizePath(importerId))) {
        this.shared.set(normalizePath(importerId), self)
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
   * record (`IpRecord`: the violations and judged edges), plain data a
   * restore replays (`replay`). Null when there is nothing to keep.
   */
  buildInfoOf(record: IpRecord): {
    key: string
    value: RspackImportProtectionBuildInfo
  } | null {
    const edges = record.edges?.edges ?? []
    const revision = record.edges?.revision ?? null
    return record.violations.length > 0 || edges.length > 0
      ? {
          key: RSPACK_BUILD_INFO_KEY,
          value: {
            version: RSPACK_BUILD_INFO_VERSION,
            env: this.name,
            violations: record.violations,
            ...(edges.length > 0 && { edges }),
            ...(revision !== null && { revision }),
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
      this.defineModule(v.module.key, v.module.content).violations.set(
        `${v.importerId}\u0000${v.edgeKey}`,
        v,
      )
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
   * shared modules the compilation's graph reaches, reported now as their
   * own violations. `log` says how often: `'once'` drops what was reported
   * (`notify`, the reporter), `'always'` reports them in every compilation
   * bundling them. The errors of `behavior: 'error'` are returned: the
   * compilation fails with them.
   */
  async reportShared(): Promise<Array<string>> {
    if (this.ip.config.mode !== 'dev' || !this.graph) {
      return []
    }
    const errors: Array<DevReport> = []
    for (const self of this.shared.values()) {
      if (this.reachable(self.importerId)) {
        await this.notify(self)
        errors.push(...this.report(self))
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
   * emitted (the runtime first) unless `emit` is false (a module defined
   * from a restored record: Rspack's virtual file is the cache's). @internal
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
   * as they were served (an allowed edge is no mock), and its shared
   * modules (a module id that is a mock).
   */
  mocks(): MockLookup {
    const edges = mockLookup(this.ip.ids, this.name, (key) => {
      const m = this.modules.get(key)
      return m !== undefined && m.verdict !== 'real'
    })
    return (id) => {
      const key = this.shared.get(normalizePath(id))?.module.key
      return key !== undefined && this.modules.has(key) ? key : edges(id)
    }
  }

  /** A rebuild of `build --watch`: `onViolation` hears about what survives it again. */
  beginBuild(): void {
    if (this.ip.config.mode === 'build') {
      this.ip.notifiedOf(this.publicName).clear()
    }
  }

  /**
   * A build output's verdict: the edge modules in its chunks (`liveKeys`,
   * from `rolldownMocksInChunks`/`rspackMocksInChunks`: what the final
   * client bundle holds) tell which violations stayed; a mock in no chunk is
   * no report; `onViolation` hears about each with its trace in `graph`,
   * and the reports are returned, formatted (`error` behaviour: the build
   * fails with them; `mock`: warnings). A shared module's mock is the
   * file's own violation (SPEC J6.6): its trace names what reached it.
   */
  async surviving(
    liveKeys: ReadonlyArray<string>,
    graph: NodeGraph,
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
    /** The violations to report. */
    const live = new Map<string, EdgeViolation>()
    const add = (v: EdgeViolation) => {
      const key = dedupeKey(v)
      if (!live.has(key)) {
        live.set(key, v)
      }
    }
    for (const key of liveKeys) {
      for (const v of this.modules.get(key)?.violations.values() ?? []) {
        add(v)
      }
    }
    // a denied file in the output, at each module referencing it (located at
    // the literal that names it), else as its own
    for (const { self, importers } of assets) {
      for (const id of importers) {
        add(this.assetImportOf(self, id))
      }
      if (importers.length === 0) {
        add(self)
      }
    }
    // an entry's own marker: the entry runs, whatever the form of its marker
    // import or what the host's TypeScript makes of it (SWC drops
    // `export {} from`: its mock is never imported)
    const survived = new Set(liveKeys)
    for (const [key, m] of graph.kept ? this.modules : []) {
      if (survived.has(key) || m.verdict === 'real') {
        continue
      }
      for (const v of m.violations.values()) {
        if (v.ownMarker && graph.kept!({ env: this.name, id: v.importerId })) {
          add(v)
        }
      }
    }
    const reports = []
    for (const key of [...live.keys()].sort()) {
      const v = live.get(key)!
      // (read once: an event kept after the build holds no reader of it)
      const trace = this.trace(v.importerId, graph)
      await this.notify(v, trace)
      const info = violationInfo(v, this.ip.config, trace, this.publicName)
      reports.push({
        severity:
          v.behavior === 'error' ? ('error' as const) : ('warning' as const),
        message: formatViolation(v, info, this.ip.report),
        info: info as ViolationInfo,
      })
    }
    return reports
  }

  /**
   * Build: a denied file the output holds as an asset (`surviving`), at a
   * module whose code references it: located at the first string literal
   * of its raw text naming the file.
   */
  private assetImportOf(
    self: EdgeViolation,
    importerId: string,
  ): EdgeViolation {
    const importer = identify(importerId).path
    const { self: _self, ...violation } = self
    const at: EdgeViolation = {
      ...violation,
      edgeKey: `${self.edgeKey}\u0000${importerId}`,
      importer,
      importerId,
    }
    const text = this.ip.readSource(importer)
    const found =
      text === null
        ? null
        : literalNaming(
            text,
            importer,
            normalizePath(identify(self.resolved!).path),
          )
    if (text === null || found === null) {
      return at
    }
    const locator = new Locator(text, importer, () => null)
    const loc = locator.at(found.offset)
    return {
      ...at,
      loc,
      snippet: loc && locator.frame(loc),
      specifier: found.specifier,
    }
  }
}
