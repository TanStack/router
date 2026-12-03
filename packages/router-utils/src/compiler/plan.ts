/**
 * The two-layer plan: the ephemeral `AnalysisPlan` holds
 * the analysis, the rewrite set, the declared outputs and the planners'
 * facts for one compile attempt; `resolve()` runs the core phase (claims,
 * clusters, roots, homes, inclusion, glue needs: `placement.ts` over
 * `clusters.ts` and `reads.ts`)
 * and `freeze()` renders everything into a plain `EmitPlan` from which no
 * Yuku object is reachable (`freeze.ts`).
 */
import { wrappedParent } from '../syntax'
import { annotationBefore } from './header'
import { deriveId, edgeKeyOf } from './identity'
import { NameAllocator } from './names'
import { computePlacement } from './placement'
import { freezePlan } from './freeze'
import { RegionTable, RewriteSet } from './rewrite'
import { internalError } from './self-checks'
import { removeItems } from './removal/lists'
import type { Node } from 'yuku'
import type {
  HeaderPolicy,
  OutputDecl,
  OutputKind,
  Placement,
  RootRef,
  RouteModule,
  SharedWrite,
} from './placement'
import type { ModuleAnalysis, Tier1 } from './analysis'
import type { Diagnostic } from './diagnostics'
import type { Range } from './header'
import type { DerivedQuery, SourceIdentity } from './identity'
import type { SymbolId, SymbolTable } from './symbols'
import type { RegionId } from './units'
import type {
  EdgeProvenance,
  EditScope,
  Frag,
  GlueImport,
  LivenessView,
  OutputId,
  PlaceFrag,
  PlannerRewrites,
  RefTarget,
  RegionKind,
} from './rewrite'
import type { Read } from './cache'
import type {
  PlannerConfig,
  PlannerFacts,
  PlannerFactsByName,
  PlannerPrefetches,
} from './host'

export type {
  OutputDecl,
  OutputKind,
  RootRef,
  HeaderPolicy,
  Fallback,
} from './placement'

export interface EnvInfo {
  name: string
  type: 'client' | 'server'
  isProvider?: boolean
  mode: 'dev' | 'build'
}

export type EdgeForm =
  | 'static'
  | 'bare'
  | 'reexport'
  | 'star'
  | 'dynamic'
  | 'require'

export interface EdgeRecord {
  /** The output's own canonical id. */
  importerId: string
  edgeKey: string
  form: EdgeForm
  kind: 'binding' | 'evaluation'
  specifier: string
  /** The source literals of this specifier; a generated specifier has none. */
  locations: Array<{ range: Range }>
  names: Array<string>
  /** A namespace or `require()` result used other than by static member reads: it may read any name. */
  opaque?: true
  provenance: EdgeProvenance
}

export type Segment =
  | { k: 'slice'; start: number; end: number; edgeKey?: string }
  | {
      k: 'text'
      text: string
      mapTo?: number
      edgeKey?: string
      /** A generated unit's own body text: `mapTo` is where its map points, not source text this output renders. */
      gen?: true
    }

export interface OutputRecipe {
  kind: OutputKind
  /** The derived canonical id (null for env). */
  derivedId: string | null
  mapSource: string
  segments: Array<Segment>
  /**
   * No text segment breaks a line but with LF (the emitter counts their
   * lines natively; phase C's specifier literals are escaped).
   */
  plainText: boolean
}

export interface PlanFacts {
  marker: 'server-only' | 'client-only' | 'conflict' | null
  /** Planner facts by planner name; plain data only. */
  planners: PlannerFactsByName
}

export interface EmitPlan {
  revision: string
  outputs: Record<string, OutputRecipe>
  facts: PlanFacts
  dependencies: Array<Read>
  diagnostics: Array<Diagnostic>
}

/**
 * A compile's edge records by output, for the planners' policies only: a
 * working value of the compile, never part of the cached `EmitPlan`.
 */
export type PlanEdges = Record<string, Array<EdgeRecord>>

/** `freeze`'s result: the plan to cache and the edges its policies read. */
export interface FrozenPlan {
  plan: EmitPlan
  edges: PlanEdges
}

export interface FallbackRecord {
  range: Range
  kind: RegionKind
  /** The assignment the extraction would make (`Fallback.write`). */
  write: SharedWrite
}

interface OutputSpec {
  kind: Exclude<OutputKind, 'env' | 'shared'>
  key: string
  /** The owned query; the output id is `deriveId(canonicalId, derived)`. */
  derived: DerivedQuery
  roots?: Array<RootRef>
  header?: HeaderPolicy
  /** A `hydrate` output: the module bindings it imports from the module that holds them; it copies the others (`OutputDecl.imported`). */
  imported?: ReadonlySet<SymbolId>
}

/** What `PlanContext.erase` takes out: list items, or a call link (`r.m(…)` and its callee's `r.m`). */
type Erasure =
  | { items: ReadonlyArray<Node>; by: string }
  | {
      link: { call: Node; member: { object: Node } }
      scope: EditScope
      by: string
    }
/** What `PlanContext.append` puts beside an item. */
type Appended = ({ after: Node } | { before: Node }) & {
  body: ReadonlyArray<PlaceFrag>
  scope?: EditScope
  by: string
}

/** What planner `TName` sees in phase B. */
export interface PlanContext<TName extends string = string> {
  readonly analysis: ModuleAnalysis
  readonly t1: Tier1
  readonly identity: SourceIdentity
  /** The module as messages name it: relative to the project root (`displayPath`). */
  readonly displayPath: string
  readonly env: EnvInfo
  readonly config: PlannerConfig<TName>
  readonly rewrites: PlannerRewrites
  readonly names: NameAllocator
  readonly symbols: SymbolTable
  /** Phase A results, by planner name. */
  readonly prefetched: PlannerPrefetches
  /** The core's fallback of a previous round on exactly `range` (of `kind`, when given). */
  fallbackAt: (range: Range, kind?: RegionKind) => FallbackRecord | undefined
  region: (range: Range, kind: Exclude<RegionKind, 'unit'>) => RegionId
  /**
   * Typed edit 1: `items`, of one list, leave it in every output: object
   * properties, each run with one adjacent comma; JSX attributes, each with
   * the whitespace before it; a JSX element's children, as one run. A call
   * `link` (`.m(…)` of `r.m(…)`: the call and its callee's member) leaves in
   * the outputs of `scope`, with the call's text before its receiver: the
   * call renders as its receiver.
   */
  erase: (e: Erasure) => void
  /**
   * Typed edit 2: `node` (an item, or a slot's whole content) renders `body`
   * in every output, which copies text only as slices of nodes inside it.
   */
  replace: (r: { node: Node; body: ReadonlyArray<Frag>; by: string }) => void
  /**
   * Typed edit 3: generated text beside an item, `after` it (an appended
   * item) or `before` it, at its place, in the outputs of `scope`
   * (default: every output).
   */
  append: (a: Appended) => void
  /**
   * Typed edit 4: replaces the env factory call `node` with the expression it keeps,
   * or with generated text, in every output. The site is the call with
   * every parenthesis and type wrapper around it, which leave with it; the
   * site's parent picks the form: in a slot (a call argument, an object
   * property's value, a declarator's initialiser outside a `for` head, a
   * JSX expression container) the kept text bare, as an expression
   * statement `void (…)`, anywhere else `(0, …)`. `first`, a callee that
   * runs code, is evaluated before it in each form: `(first, …)`.
   */
  replaceExpression: (r: {
    node: Node
    with:
      | { k: 'kept'; node: Node }
      | { k: 'generated'; body: ReadonlyArray<Frag> }
    first?: Node
    by: string
  }) => void
  declareOutput: (spec: OutputSpec) => OutputId
  addRoot: (output: OutputId, root: RootRef) => void
  /**
   * The module is a route file: placed as the Babel splitter places
   * it (`placement.ts`). `imported`: the bindings a split chunk
   * imports from the route module when it reads them; it copies the rest.
   */
  setRouteModule: (route: RouteModule) => void
  liveness: (output: OutputId) => LivenessView
  /** The binding name a symbol renders as (after module-wide renames). */
  nameOf: (sym: SymbolId) => string
  /**
   * The name the env module exports `sym` under as glue for another output,
   * as freeze allocates it (a module export or an earlier glue name takes
   * `x`, `x$1` …); a planner naming it ahead (route HMR) may miss a glue
   * name another binding's glue took first.
   */
  glueExportName: (sym: SymbolId) => string
  /**
   * Appends `$<tag>` to the env module's glue export names. A planner whose
   * glue joins the exports of a module user code imports (an in-place
   * server-fn provider) passes a tag of the file: a barrel's `export *` of
   * two such modules would otherwise see one generated name twice. Called
   * before any `glueExportName` of the module.
   */
  tagGlueExports: (tag: string) => void
  renameRefs: (
    sym: SymbolId,
    to: RefTarget,
    by: string,
    /** References inside these ranges are left to their owner (another planner rewrites them). */
    except?: ReadonlyArray<Range>,
  ) => void
  setFacts: <TPlanner extends string>(
    planner: TPlanner,
    data: PlannerFacts<TPlanner>,
  ) => void
  diagnostic: (d: Diagnostic) => void
  /**
   * A diagnostic about the code at `d.range`, reported only if that code
   * ships: once every planner erased what it erases and the core dropped what
   * only erased code read, some output that holds the range still renders
   * its position. An edit on exactly the range (the planner rewriting the
   * value there) does not hide it; a use inside code no output keeps (a
   * server-only option, a handler a stub replaced) is none. `at` judges
   * another range instead of `d.range` (a use the planner itself erases, in a
   * declaration that ships). With `unlessLive`, it is reported only if none of
   * those ranges ships either (a parameter whose every read was erased).
   */
  liveDiagnostic: (
    d: Diagnostic & { range: Range },
    when?: { at?: Range; unlessLive?: ReadonlyArray<Range> },
  ) => void
  /** One logical edge per user dependency; glue edges of another origin hash separately. */
  edgeKey: (
    rawSpecifier: string,
    form: EdgeForm,
    origin?: EdgeProvenance['origin'],
  ) => string
  /**
   * The module's server-only text: what every planner's recognition calls
   * server code (`Planner.serverText`), the same in every environment,
   * computed on first use. One view for every planner (`reassignedServerCode`).
   */
  serverText: () => ReadonlyArray<Range>
}

export class AnalysisPlan implements PlanContext {
  readonly t1: Tier1
  /** The plan's regions and region tree (each plan its own: a fallback round starts with the units'). */
  readonly regions: RegionTable
  readonly rewrites: RewriteSet
  readonly names: NameAllocator
  readonly symbols: SymbolTable
  readonly outputs = new Map<OutputId, OutputDecl>()
  readonly diagnostics: Array<Diagnostic> = []
  /** `liveDiagnostic`s, decided in `resolve()`. */
  private readonly liveDiagnostics: Array<{
    d: Diagnostic & { range: Range }
    at: Range
    unlessLive: ReadonlyArray<Range>
  }> = []
  readonly facts: PlannerFactsByName = {}
  /** Whether the module has a value `export * from …` (`glueExportBase`). */
  private starExports: boolean | undefined
  /** `tagGlueExports` (`glueExportBase`). */
  private glueTag: string | null = null
  routeModule: RouteModule | null = null
  placement: Placement | null = null
  /**
   * Renamed directly-exported declarations (`export const a = …`, exported
   * under the binding's own name): sym → the new binding.
   */
  readonly exportedRenames = new Map<SymbolId, RefTarget>()
  /** Module-wide renames (`renameRefs`): the symbol glue and generated text name instead. */
  readonly renames = new Map<SymbolId, SymbolId>()
  config: unknown = undefined

  constructor(
    readonly analysis: ModuleAnalysis,
    readonly identity: SourceIdentity,
    readonly env: EnvInfo,
    readonly prefetched: PlannerPrefetches,
    readonly fallbacks: ReadonlyArray<FallbackRecord>,
    /** The module as messages name it (`displayPath`). */
    readonly displayPath: string = identity.path,
    /** `PlanContext.serverText` (none without planners: a test's plan). */
    readonly serverText: () => ReadonlyArray<Range> = () => [],
  ) {
    this.t1 = analysis.t1()
    this.symbols = this.t1.symbols
    this.regions = new RegionTable(analysis.source.code.length, this.t1.units)
    this.rewrites = new RewriteSet(this.regions, this.outputs)
    this.names = new NameAllocator(
      this.t1.names,
      this.t1.exportNames,
      this.symbols,
    )
    this.outputs.set('env', {
      id: 'env',
      kind: 'env',
      key: 'env',
      derivedId: null,
      roots: [],
    })
    // J2.17: the deprecated `assert` keyword of import attributes is printed
    // as `with` wherever the import lands (browsers dropped `assert`)
    const code = analysis.source.code
    for (const imp of analysis.imports) {
      if (!imp.attributesRange) {
        continue
      }
      const start = attributesKeywordStart(
        code,
        imp.specifierRange.end,
        imp.attributesRange.start,
      )
      if (code.startsWith('assert', start)) {
        this.rewrites.edit({
          range: { start, end: start + 'assert'.length },
          body: [{ k: 'text', parts: ['with'] }],
          by: 'core:attributes',
        })
      }
    }
  }

  region(range: Range, kind: Exclude<RegionKind, 'unit'>): RegionId {
    return this.regions.register(range, kind)
  }

  erase(e: Erasure): void {
    const { by } = e
    if ('link' in e) {
      const { call, member } = e.link
      for (const [start, end] of [
        [call.start, member.object.start],
        [member.object.end, call.end],
      ] as const) {
        if (end > start) {
          this.rewrites.placeholder({
            range: { start, end },
            body: [],
            scope: e.scope,
            by,
          })
        }
      }
      return
    }
    const { items } = e
    if (items.length === 0) {
      return
    }
    const erase = (range: Range) => this.rewrites.edit({ range, body: [], by })
    const holder = this.analysis.file.parentOf(items[0]!)
    switch (holder?.type) {
      case 'ObjectExpression': {
        const gone = new Set(items)
        removeItems(
          this.analysis.source.code,
          holder.properties as ReadonlyArray<Node>,
          (p) => gone.has(p),
          gone,
          erase,
        )
        return
      }
      case 'JSXOpeningElement': {
        // (the item and its separator apart: text appended after it stays)
        for (const a of items) {
          const i = holder.attributes.indexOf(a as never)
          const before =
            i > 0
              ? holder.attributes[i - 1]!.end
              : (holder.typeArguments?.end ?? holder.name.end)
          if (a.start > before) {
            erase({ start: before, end: a.start })
          }
          erase({ start: a.start, end: a.end })
        }
        return
      }
      case 'JSXElement':
        erase({ start: items[0]!.start, end: items[items.length - 1]!.end })
        return
    }
    throw internalError(`an erase of ${by} names no list's items`)
  }

  replace(r: { node: Node; body: ReadonlyArray<Frag>; by: string }): void {
    this.rewrites.edit({
      range: { start: r.node.start, end: r.node.end },
      body: r.body,
      by: r.by,
    })
  }

  append(a: Appended): void {
    const [side, node] =
      'after' in a
        ? (['after', a.after] as const)
        : (['before', a.before] as const)
    this.rewrites.append({
      ...a,
      range: { start: node.start, end: node.end },
      side,
    })
  }

  replaceExpression(r: {
    node: Node
    with:
      | { k: 'kept'; node: Node }
      | { k: 'generated'; body: ReadonlyArray<Frag> }
    first?: Node
    by: string
  }): void {
    const file = this.analysis.file
    const [site, parent] = wrappedParent(file, r.node)
    const statement = parent?.type === 'ExpressionStatement'
    const bare =
      !statement && r.first === undefined && isSlot(file, site, parent)
    const w = r.with
    const lead = w.k === 'kept' ? (r.first ?? w.node) : r.first
    const body: Array<Frag> = []
    if (!bare) {
      body.push({
        k: 'text',
        parts: [statement ? 'void (' : r.first ? '(' : '(0, '],
        ...(lead && { mapTo: lead.start }),
      })
    }
    if (r.first) {
      body.push(
        { k: 'slice', range: { start: r.first.start, end: r.first.end } },
        { k: 'text', parts: [', '] },
      )
    }
    if (w.k === 'kept') {
      body.push({ k: 'slice', range: { start: w.node.start, end: w.node.end } })
    } else {
      body.push(...w.body)
    }
    if (!bare) {
      body.push({ k: 'text', parts: [')'] })
    }
    this.rewrites.edit({
      range: { start: r.node.start, end: r.node.end },
      body,
      by: r.by,
    })
    // (the call's annotation goes with it: none for what stays)
    const annotation = annotationBefore(file, site.start)
    if (annotation !== null) {
      this.rewrites.edit({ range: annotation, body: [], by: r.by })
    }
    if (site.start !== r.node.start || site.end !== r.node.end) {
      // (the wrappers leave with the call; a `ChainExpression` on exactly its
      // range has no text of its own)
      this.rewrites.edit({
        range: { start: site.start, end: site.end },
        body: [{ k: 'slice', range: { start: r.node.start, end: r.node.end } }],
        by: r.by,
      })
    }
  }

  declareOutput(spec: OutputSpec): OutputId {
    const derivedId = deriveId(this.identity.canonicalId, spec.derived)
    const id: OutputId = `derived:${derivedId}`
    const existing = this.outputs.get(id)
    if (existing) {
      for (const r of spec.roots ?? []) {
        existing.roots.push(r)
      }
      return id
    }
    this.outputs.set(id, {
      id,
      kind: spec.kind,
      key: spec.key,
      derivedId,
      roots: [...(spec.roots ?? [])],
      header: spec.header,
      imported: spec.imported,
    })
    return id
  }

  addRoot(output: OutputId, root: RootRef): void {
    const decl = this.outputs.get(output)
    if (!decl) {
      throw internalError(`addRoot: unknown output ${output}`)
    }
    decl.roots.push(root)
  }

  setRouteModule(route: RouteModule): void {
    this.routeModule = route
  }

  liveness(output: OutputId): LivenessView {
    return this.rewrites.liveness(output)
  }

  setFacts<TPlanner extends string>(
    planner: TPlanner,
    data: PlannerFacts<TPlanner>,
  ): void {
    this.facts[planner] = data
  }

  diagnostic(d: Diagnostic): void {
    this.diagnostics.push(d)
  }

  liveDiagnostic(
    d: Diagnostic & { range: Range },
    when: { at?: Range; unlessLive?: ReadonlyArray<Range> } = {},
  ): void {
    this.liveDiagnostics.push({
      d,
      at: when.at ?? d.range,
      unlessLive: when.unlessLive ?? [],
    })
  }

  edgeKey(
    rawSpecifier: string,
    form: EdgeForm,
    origin: EdgeProvenance['origin'] = 'source',
  ): string {
    return edgeKeyOf(
      this.env.name,
      this.identity.canonicalId,
      rawSpecifier,
      form,
      origin,
    )
  }

  /** The binding name a symbol renders as (after module-wide renames). */
  nameOf(sym: SymbolId): string {
    const to = this.renames.get(sym)
    return this.symbols.name(to ?? sym)
  }

  glueExportName(sym: SymbolId): string {
    return this.names.peekExportName(this.glueExportBase(sym))
  }

  /**
   * What a glue export of `sym` is named after: its name, or in a module
   * with `export * from …`, which may export any name (its modules are not
   * read), a name of the compiler's own (`tsr$x`), so the glue never
   * shadows a re-exported binding for the module's importers.
   */
  glueExportBase(sym: SymbolId): string {
    this.starExports ??= this.analysis.exports.some(
      (e) => e.kind === 'star' && !e.typeOnly,
    )
    const base = this.starExports ? `tsr$${this.nameOf(sym)}` : this.nameOf(sym)
    return this.glueTag === null ? base : `${base}$${this.glueTag}`
  }

  tagGlueExports(tag: string): void {
    this.glueTag = tag
  }

  /** Renames every reference and declaration of `sym` (context-aware; exports keep their public names). */
  renameRefs(
    sym: SymbolId,
    to: RefTarget,
    by: string,
    except: ReadonlyArray<Range> = [],
  ): void {
    const { refs, units, declaringUnits } = this.t1
    if ('sym' in to) {
      this.renames.set(sym, to.sym)
    }
    const declared = (declaringUnits.get(sym) ?? []).flatMap(
      (u) => units[u]!.declNameRanges,
    )
    for (const ref of refs.refsOf(sym)) {
      if (
        // renamed as a declaration below (a `var` declared again is a write
        // too); an implicit read has no name to rename
        ref.ctx === 'implicit' ||
        declared.some((r) => r.start === ref.range.start)
      ) {
        continue
      }
      if (
        except.some((r) => ref.range.start >= r.start && ref.range.end <= r.end)
      ) {
        continue
      }
      this.rewrites.ref(ref, to, by)
    }
    const name = this.symbols.name(sym)
    for (const uid of declaringUnits.get(sym) ?? []) {
      const u = units[uid]!
      for (const r of u.declNameRanges) {
        const id = this.t1.nodeAt(r.start)
        if (id?.type !== 'Identifier' || id.name !== name) {
          continue // another binding of the same declarator (destructuring)
        }
        if (this.isShorthandPatternName(r)) {
          // `const { a } = …` / `{ a = d }`: the key stays, the binding is renamed
          this.rewrites.edit({
            range: r,
            body: [{ k: 'ref', range: r, to, ctx: 'shorthandPattern' }],
            by,
          })
        } else {
          this.rewrites.declName(r, to, by)
        }
      }
      // an exported declaration exports each binding under its own name
      // (`export default function a` exports `default` and keeps it; a
      // declarator's sibling bindings keep theirs)
      if (
        this.t1.items[u.item]!.exportKeyword !== null &&
        u.exported.includes(name)
      ) {
        this.exportedRenames.set(sym, to)
      }
    }
  }

  /** Whether a declaration name is the shorthand of an object pattern property (`{ a }`, `{ a = d }`). */
  private isShorthandPatternName(r: Range): boolean {
    const node = this.t1.nodeAt(r.start)
    if (!node || node.start !== r.start || node.end !== r.end) {
      return false
    }
    let parent = this.t1.parentOf(node)
    if (parent?.type === 'AssignmentPattern' && parent.left === node) {
      parent = this.t1.parentOf(parent)
    }
    return parent?.type === 'Property' && parent.shorthand === true
  }

  /** The core phase after all planners: placement over the live rewrite tree. */
  resolve(): Placement {
    const placement = computePlacement({
      t1: this.t1,
      rewrites: this.rewrites,
      outputs: this.outputs,
      canonicalId: this.identity.canonicalId,
      code: this.analysis.source.code,
      file: this.analysis.file,
      routeModule: this.routeModule,
    })
    if (placement.shared !== null) {
      this.outputs.set(placement.shared.id, placement.shared)
    }
    for (const { d, at, unlessLive } of this.liveDiagnostics) {
      if (
        this.ships(placement, at) &&
        !unlessLive.some((r) => this.ships(placement, r))
      ) {
        this.diagnostic(d)
      }
    }
    this.placement = placement
    return placement
  }

  /** Whether an output that holds the code at `range` renders its position (`liveDiagnostic`). */
  private ships(placement: Placement, range: Range): boolean {
    const region = this.regions.innermostAt(range.start, range.end)
    const cluster =
      region === null ? undefined : placement.clusterOfRegion.get(region)
    for (const [output, clusters] of placement.included) {
      if (cluster !== undefined && !clusters.has(cluster)) {
        continue
      }
      if (!this.rewrites.view(output).isErasedAround(range)) {
        return true
      }
    }
    return false
  }

  fallbackAt(range: Range, kind?: RegionKind): FallbackRecord | undefined {
    return this.fallbacks.find(
      (f) =>
        f.range.start === range.start &&
        f.range.end === range.end &&
        (kind === undefined || f.kind === kind),
    )
  }

  /** Fallbacks of the last `resolve()`, keyed by range (planners re-plan with them). */
  fallbackRecords(): Array<FallbackRecord> {
    const out: Array<FallbackRecord> = []
    for (const f of this.placement?.fallbacks ?? []) {
      const r = this.regions.get(f.region)
      out.push({ range: r.range, kind: r.kind, write: f.write })
    }
    return out
  }

  freeze(revision: string): FrozenPlan {
    return freezePlan(this, revision)
  }
}

export type { GlueImport }

/** The start of the first word between `from` and `to`, skipping whitespace and comments. */
function attributesKeywordStart(
  code: string,
  from: number,
  to: number,
): number {
  let i = from
  while (i < to) {
    const c = code.charCodeAt(i)
    if (c === 47 /* / */ && code.charCodeAt(i + 1) === 42 /* * */) {
      const end = code.indexOf('*/', i + 2)
      i = end === -1 ? to : end + 2
    } else if (c === 47 && code.charCodeAt(i + 1) === 47) {
      const end = code.indexOf('\n', i + 2)
      i = end === -1 ? to : end + 1
    } else if (/\s/.test(code[i]!)) {
      i++
    } else {
      return i
    }
  }
  return to
}

/** `replaceExpression`'s slots: where a site's kept text stands bare. */
function isSlot(
  file: { parentOf: (node: Node) => Node | null },
  site: Node,
  parent: Node | null,
): boolean {
  switch (parent?.type) {
    case 'CallExpression':
    case 'NewExpression':
      return parent.callee !== site
    case 'Property':
      return parent.value === site
    case 'JSXExpressionContainer':
      return true
    case 'VariableDeclarator': {
      const declaration = file.parentOf(parent)
      return (
        parent.init === site &&
        declaration !== null &&
        file.parentOf(declaration)?.type !== 'ForStatement'
      )
    }
    default:
      return false
  }
}
