/** Host contract (see README.md, "Hosts"). */
import { stat } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { OWNED_QUERY_KEYS, identify, pathOfId } from './identity'
import { EXTERNAL_RESOLUTION, PlanCache } from './cache'
import { count } from './stats'
import type { PlanReads, Read, ReadSource } from './cache'
import type { ModuleAnalysis } from './analysis'
import type { Diagnostic } from './diagnostics'
import type { Range } from './header'
import type { Lang, PlanKey, SourceIdentity } from './identity'
import type {
  EmitPlan,
  EnvInfo,
  PlanContext,
  PlanEdges,
  PlanFacts,
} from './plan'
import type { OutputId } from './rewrite'
import type { RawFactsCache, Shape, TargetFacts } from './facts'
import type { ExportResolver } from './resolve'
import type { RawSourceMap } from './output-builder'
import type { ServerOnlyText } from './server-code'
import type { ReaderMap } from './readers'

/**
 * What each planner exchanges through the core, by planner name: `config`
 * (its `CompileConfig.perPlanner` entry, read as `ctx.config`), `prefetch`
 * (its phase A result: `PrefetchContext.set`, `PlanContext.prefetched`) and
 * `facts` (`PlanContext.setFacts`, `PlanFacts.planners`). A planner package
 * declares its planner's entry next to the planner (module augmentation):
 *
 * ```ts
 * declare module '@tanstack/router-utils/compiler' {
 *   interface PlannerData {
 *     router: { config: RouterPlannerConfig; prefetch: RouteEntryFacts | null }
 *   }
 * }
 * ```
 *
 * A member an entry leaves out is `never` (the planner has no such data); a
 * name without an entry carries `unknown`. The core joins name and data at
 * run time (`perPlanner[p.name]`, `prefetched.set(p.name, …)`): these types
 * only check the planners and hosts on both sides of it.
 */
export interface PlannerData {}

/** Member `TKey` of planner `TName`'s `PlannerData` entry. */
type PlannerDataOf<
  TName extends string,
  TKey extends 'config' | 'prefetch' | 'facts',
> = TName extends keyof PlannerData
  ? PlannerData[TName] extends Record<TKey, infer T>
    ? T
    : never
  : unknown

/** Planner `TName`'s configuration (`CompileConfig.perPlanner[TName]`, `ctx.config`). */
export type PlannerConfig<TName extends string> = PlannerDataOf<TName, 'config'>
/** Planner `TName`'s phase A result (`PrefetchContext.set`, `PlanContext.prefetched`). */
export type PlannerPrefetch<TName extends string> = PlannerDataOf<
  TName,
  'prefetch'
>
/** Planner `TName`'s facts (`PlanContext.setFacts`, `PlanFacts.planners[TName]`). */
export type PlannerFacts<TName extends string> = PlannerDataOf<TName, 'facts'>

/** `CompileConfig.perPlanner`: each planner's configuration under its name. */
export type PlannerConfigs = {
  [TName in keyof PlannerData & string]?: PlannerConfig<TName>
} & Record<string, unknown>

/** `PlanFacts.planners`: each planner's facts under its name; plain data only. */
export type PlannerFactsByName = {
  [TName in keyof PlannerData & string]?: PlannerFacts<TName>
} & Record<string, unknown>

/** `PlanContext.prefetched`: the phase A results of a compile, by planner name. */
export interface PlannerPrefetches extends ReadonlyMap<string, unknown> {
  /** Undefined when the planner stored none (it has no `prefetch`, or did not run). */
  get: <TName extends string>(
    planner: TName,
  ) => PlannerPrefetch<TName> | undefined
}

/**
 * The services a host gives its planners (`HostServices.services`),
 * declared by the planner packages (module augmentation, like
 * `PlannerData`).
 */
export interface PlannerServices {}

export interface CompileConfig {
  configKey: string
  perPlanner: PlannerConfigs
}

/** A source map another plugin produced for the input text (any number of sources). */
export interface InputSourceMap {
  version: number | string
  sources: Array<string | null>
  mappings: string
  names?: Array<string>
  sourceRoot?: string
  sourcesContent?: Array<string | null>
  file?: string
}

export interface CompileInput {
  /** Host id as received (env or derived). */
  id: string
  /** The text the bundler hands us for THIS id. */
  code: string
  /** The map of `code` to the original source (or a getter, read only when needed). */
  inputMap?: InputSourceMap | null | (() => InputSourceMap | null)
  /**
   * Language of `code` when the id itself is not JS/TS but the bundler hands
   * us JS (`.vue`, `.mdx`, custom module types). Such ids run Tier 0
   * planners only, unless `inPlace`. Must be a function of the id. Ignored
   * for JS/TS ids.
   */
  lang?: Lang
  /**
   * With `lang`: Tier 1 planners run too, in place. Their plan declares no
   * derived output (its id would load the file, which is no JS/TS): a planner
   * declaring one is a bug, and the compile throws.
   */
  inPlace?: boolean
  env: EnvInfo
  planners: ReadonlyArray<Planner>
  config: CompileConfig
  wantMap: boolean
  /**
   * How the map's consumer counts lines: ECMAScript line terminators (LF,
   * CRLF, lone CR, U+2028, U+2029; the default), or
   * LF only (`lf`: webpack-sources, the webpack family's). Both axes of the
   * map count them so.
   */
  lines?: 'ecma' | 'lf'
}

export interface CompileOutput {
  code: string
  map: RawSourceMap | null
  facts: PlanFacts
  diagnostics: Array<Diagnostic>
  /** Paths to watch / addDependency. */
  dependencies: Array<string>
  /**
   * The key and dependencies of the plan the output came from, which a
   * webpack-family host records with the module (`ModuleRecords`); null
   * without a plan (a parse error).
   */
  reads: PlanReads | null
  /** The output the request mapped to. */
  output: OutputId
}

/** `HostServices.modifiedAt` for a host whose modules are files on disk. */
export function fileModifiedAt(path: string): Promise<number | null> {
  return stat(path).then(
    (s) => s.mtimeMs,
    () => null,
  )
}

/**
 * The route registry: the router planner reads a file's entry, plans record
 * its digest (a `route-registry` read). `routerConstructor`: the file's
 * `Route` export is the router package's route constructor call, so a
 * consumer that only needs to know whether that export carries a value it
 * recognises may answer from the entry (and its digest) instead of reading
 * the file.
 */
export interface RouteRegistry {
  lookup: (path: string) => {
    routeId: string
    /** The file's kind in the route tree. */
    kind: 'root' | 'file' | 'lazy'
    routerConstructor?: boolean
  } | null
  digestFor: (path: string) => string | null
  /**
   * While the routes have never been generated (every run of the generator
   * failed): its error. `lookup` lists no file then, which says nothing of
   * whether a file is a route. Undefined once they have been.
   */
  failure?: () => unknown
}

export interface HostServices {
  /**
   * Full importer identity, passed to the bundler's resolver unchanged (a path alone would lose foreign queries and conditions).
   * Null when the resolver can't resolve the specifier, its failure included: the bundler decides on the import (a kept one fails there);
   * a rejection is a host's own error.
   */
  resolve: (
    specifier: string,
    importerCanonicalId: string,
  ) => Promise<{ id: string; external?: boolean; seen?: unknown } | null>
  rawFacts: RawFactsCache
  /** The project root: messages name a file relative to it (`displayPath`). */
  root?: string
  /** The prefix of the core's own messages (`[tanstack-router]`, `[tanstack-start]`). */
  tag?: string
  routes?: RouteRegistry
  /** When a file last changed on disk (`mtimeMs`), null when it isn't known; without it, differing input texts of one file go unreported. */
  modifiedAt?: (path: string) => Promise<number | null>
  /**
   * Every wait of the compile on the raw facts of a virtual module
   * (`isVirtualId`) goes through this, when given: a host whose virtual
   * reads settle only once the module's transforms are done (a Vite
   * build's `this.load`) fails a wait that can never end instead of
   * letting the build hang.
   */
  awaitVirtual?: <T>(canonicalId: string, read: Promise<T>) => Promise<T>
  /**
   * What a host gives particular planners beyond the core's services
   * (`PlannerServices`, declared by the planner packages). Today one key:
   * Start's `import-edges` planner reads the Rsbuild host's `importRewrite`.
   */
  services?: PlannerServices
}

/**
 * What planners get of their host: no raw facts and no resolver. A planner
 * reaches another file only through its context's reads (`FileParts`, the
 * `ExportResolver`, `resolve`), which record what it read.
 */
export type PlannerHost = Pick<HostServices, 'routes' | 'services'>

/**
 * The parts of another file a planner reads (README.md, "Values and
 * summaries"); each read records the part's key. A lookup of an export
 * (`ExportResolver`) reads the entries.
 */
export interface FileParts {
  /** The file's environment marker. */
  marker: (canonicalId: string) => Promise<TargetFacts['marker']>
  /** Whether the file has a summary (an unreadable or opaque one has none: it exports nothing to look up). */
  readable: (canonicalId: string) => Promise<boolean>
  /** Its `export *` list, whether it is an ES module, its `'use client'`. */
  shape: (canonicalId: string) => Promise<Shape>
  /** Its own export names (`default` included; sorted), also of a file without a summary. */
  names: (canonicalId: string) => Promise<ReadonlyArray<string>>
}

export interface GateContext<TName extends string = string> {
  identity: SourceIdentity
  config: PlannerConfig<TName>
}

export interface PrefetchContext<TName extends string = string> {
  identity: SourceIdentity
  host: PlannerHost
  resolver: ExportResolver
  parts: FileParts
  /** The registry entry of a route file (`RouteRegistry.lookup`), its digest recorded; null: none, or no registry. */
  route: (path: string) => ReturnType<RouteRegistry['lookup']>
  /** Resolves a specifier from this module (records the resolution); returns the canonical id or null. */
  resolve: (specifier: string) => Promise<string | null>
  /** Resolves a specifier from another module (a re-export chain's importer); records the resolution. */
  resolveFrom: (
    specifier: string,
    importerCanonicalId: string,
  ) => Promise<string | null>
  /** Stores this planner's phase A result for `PlanContext.prefetched`. */
  set: (data: PlannerPrefetch<TName>) => void
}

export interface PolicyContext<TName extends string = string> {
  identity: SourceIdentity
  env: EnvInfo
  /** The planner's configuration of this compile (`CompileConfig.perPlanner`), as the gate's. */
  config: PlannerConfig<TName>
  host: PlannerHost
  /** The input text of this compile (the plan's offsets index it). */
  code: string
  /**
   * The analysis of `code`, for a policy's rare paths (a reported edge: how
   * the importer uses its bindings). Only while the policy runs: nothing of
   * it goes into facts.
   */
  analysis: ModuleAnalysis
  /** The input text's map to the original source (read lazily; null when none). */
  inputMap: () => InputSourceMap | null
  resolve: (
    specifier: string,
    importerCanonicalId?: string,
  ) => Promise<string | null>
  parts: FileParts
  /** Replaces the specifier literal of an edge in this output's recipe. */
  substitute: (edgeKey: string, specifier: string) => void
  diagnostic: (d: Diagnostic) => void
}

/**
 * A planner named `TName`: its contexts carry `TName`'s `PlannerData`.
 * `Planner` (the default, `any` name) is what the core's arrays hold: every
 * `Planner<'router'>` is one, and the core passes it its own data by name.
 */
export interface Planner<TName extends string = any> {
  name: TName
  tier: 0 | 1
  gate: (t0: ModuleAnalysis, ctx: GateContext<TName>) => boolean
  /**
   * Phase A contributions. Resolving to `false` withdraws the planner from
   * this compile (an async refinement of `gate`); the facts it recorded stay
   * dependencies of the plan.
   */
  prefetch?: (
    t0: ModuleAnalysis,
    ctx: PrefetchContext<TName>,
  ) => Promise<void | boolean>
  /** Phase B; a planner without one leaves the module verbatim (its policy still reads the edges). */
  plan?: (ctx: PlanContext<TName>) => void
  /**
   * The server-only text the planner's recognition finds in a client
   * compile, for the server-code check (`server-code.ts`, a redundancy net
   * removable in one deletion): read-only, on the final plan, never read by
   * `plan`.
   */
  serverCode?: (ctx: PlanContext<TName>) => ReadonlyArray<ServerOnlyText>
  /**
   * The text the planner's recognition calls server code, whatever this
   * environment does with it (what Start's client erases): its part of
   * `PlanContext.serverText`. Asked during planning, at most once per
   * plan, with a context whose diagnostics are dropped and that has no
   * `serverText` of its own.
   */
  serverText?: (ctx: PlanContext<TName>) => ReadonlyArray<Range>
  /**
   * Phase C, once per output: `edges` holds this compile's edges of every
   * output (`edges[output]` are this one's; a logical edge can appear in
   * several), a working value never cached with the plan.
   */
  policy?: (
    plan: EmitPlan,
    output: OutputId,
    edges: Readonly<PlanEdges>,
    ctx: PolicyContext<TName>,
  ) => Promise<void>
}

/** The caches of a compiler session: plans per environment and raw facts. */
export interface CompilerCaches {
  plans: Map<string, PlanCache>
  rawFacts: RawFactsCache
  /**
   * The session's own records of a file go with it (its server functions,
   * import protection's records): called where a host applies a removal.
   */
  removed: ((path: string) => void) | undefined
  /**
   * A Vite dev server's reader map: a compile across a changed part runs
   * again, and file events reach the map.
   */
  readers?: ReaderMap
}

/** The plan cache of an environment (created at its first use). */
export function planCacheFor(caches: CompilerCaches, env: string): PlanCache {
  let cache = caches.plans.get(env)
  if (!cache) {
    cache = new PlanCache(env)
    caches.plans.set(env, cache)
  }
  return cache
}

/**
 * Whether the core holds anything of a key (`PlanCache.live`): a host that
 * leaves a module to the bundler without asking the core (a module it does
 * not admit) asks first, so a request in flight is overtaken and a
 * published plan's record retired through the core.
 */
export function liveKey(caches: CompilerCaches, key: PlanKey): boolean {
  return caches.plans.get(key.env)?.live(key) ?? false
}

/** A query carrying one of the compiler-owned keys (`OWNED_QUERY_KEYS`: the derived module ids). */
export const OWNED_QUERY_RE = new RegExp(
  `(?:^|[?&])(?:${Object.values(OWNED_QUERY_KEYS).join('|')})(?:=|&|$)`,
)

/** A file event, as a host reports it. */
export interface FileChange {
  path: string
  kind: 'change' | 'add' | 'unlink'
}

/**
 * A file event outside a Vite dev server (a watch build's, the webpack
 * family's compilation lists): what the caches read of the file is read
 * again, and a removed file's facts and the session's records of it go.
 * The plans that read it are the host's to drop (a watch rebuild's start,
 * the webpack family's check).
 */
export function fileChanged(caches: CompilerCaches, change: FileChange): void {
  if (change.kind === 'unlink') {
    caches.rawFacts.forget(change.path)
    caches.removed?.(change.path)
  } else {
    caches.rawFacts.markStale(change.path)
  }
}

/** A TypeScript or JavaScript project file (`tsconfig.json`, `tsconfig.app.json`, `jsconfig.json`): its `paths` decide resolutions. */
export const RESOLVER_CONFIG = /\/[jt]sconfig(?:\.[^/]*)?\.json$/

/** The files dependencies name (a known package is recognised by its specifier, never read). */
export function dependencyPaths(
  dependencies: ReadonlyArray<Read>,
  caches: CompilerCaches,
  out = new Set<string>(),
): Set<string> {
  const addModule = (canonicalId: string) => {
    if (!caches.rawFacts.isKnownSpecifier(canonicalId)) {
      out.add(pathOfId(canonicalId))
    }
  }
  for (const r of dependencies) {
    if (r.kind === 'parts') {
      addModule(r.canonicalId)
    } else if (r.kind === 'route-registry') {
      out.add(r.path)
    } else if (r.resolved !== null && r.resolved !== EXTERNAL_RESOLUTION) {
      addModule(r.resolved)
    }
  }
  return out
}

/**
 * A watch rebuild of environment `env` starts (a Vite watch build, whose
 * bundler loads and transforms every module again without telling which
 * virtual module changed): what it read of virtual modules is read again,
 * and its plans go (each module plans again against the files as they are).
 */
export function rebuildStarts(caches: CompilerCaches, env: string): void {
  caches.rawFacts.expireVirtual(env)
  caches.plans.get(env)?.clear()
}

/**
 * Releases what the caches hold for one environment: its plans and what it
 * read of virtual modules. A
 * host calls it once the environment can compile nothing more (a
 * production build of the environment is finished); everything else in the
 * caches is shared by the environments and stays. A later compile in the
 * environment starts from an empty plan cache, so a host that builds the
 * environment again gets the same output, only slower.
 */
export function releaseEnvironment(caches: CompilerCaches, env: string): void {
  caches.plans.delete(env)
  caches.rawFacts.releaseVirtual(env)
}

/** Where an entry of environment `env` is asked again (`readCurrent`). */
export function readSourceFor(
  caches: CompilerCaches,
  host: HostServices,
  env: string,
): ReadSource {
  return {
    facts: (id) => caches.rawFacts.get(id, env),
    target: (id) => caches.rawFacts.getTarget(id, env),
    marker: (id) => caches.rawFacts.marker(id, env),
    routeRegistryDigest: (path) => host.routes?.digestFor(path) ?? null,
    resolution: (importer, specifier) =>
      resolveForAnalysis(caches, host, importer, specifier),
  }
}

/** The schemes of what only a runtime loads (`node:fs`, `cloudflare:workers`, `data:…`). */
const RUNTIME_SCHEME_RE =
  /^(?:node|bun|deno|cloudflare|workerd|data|https?|file):/i

/**
 * Whether a specifier can name a module the analysis reads (a project module
 * or a package). A Node builtin and a runtime's scheme never do: the bundler
 * resolves them for the bundle, and asking it only for the analysis surfaces
 * its diagnostics for an import the output may not keep (Vite's "externalized
 * for browser compatibility" warning for a builtin a deleted handler read,
 * G16). Any other `name:` may be a plugin's or an alias's.
 */
export function isAnalyzableSpecifier(specifier: string): boolean {
  return !isBuiltin(specifier) && !RUNTIME_SCHEME_RE.test(specifier)
}

/**
 * Resolves a specifier for the analysis through the host's resolver (the
 * environment's own); returns the canonical id of the
 * target, `EXTERNAL_RESOLUTION` for an external, or null when nothing
 * readable is behind it.
 */
export async function resolveForAnalysis(
  caches: CompilerCaches,
  host: HostServices,
  importerCanonicalId: string,
  specifier: string,
  /** The read list's entry of the resolution: it keeps what the resolver looked at (`seen`). */
  entry?: { seen?: unknown },
): Promise<string | null> {
  if (caches.rawFacts.isKnownSpecifier(specifier)) {
    // known packages are recognised by specifier, never resolved
    return specifier
  }
  if (!isAnalyzableSpecifier(specifier)) {
    return null
  }
  count('resolverCalls')
  const r = await host.resolve(specifier, importerCanonicalId)
  if (!r) {
    return null
  }
  if (entry && r.seen !== undefined) {
    entry.seen = r.seen
  }
  return r.external ? EXTERNAL_RESOLUTION : identify(r.id).canonicalId
}
