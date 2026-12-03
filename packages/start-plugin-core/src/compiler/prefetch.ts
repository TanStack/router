/**
 * Phase A of the Start planners: the abstract value
 * of every import this module may use as a Start value, resolved through
 * the raw-domain summaries of the modules it imports (never through the
 * bundler's transform pipeline, so an upstream plugin's output never changes
 * what a module exports). Known packages answer by specifier.
 * Symbolic terms of a summary (`importRef`, `member`, `call`) are reduced
 * with the core's transfer function once their imports are known.
 */
import {
  LookupPath,
  UNKNOWN,
  applyCall,
  applyMember,
  buildSummary,
  identify,
  isBuilderKind,
  isKnownSpecifier,
  joinValues,
  ownEntry,
  propertyKeyName,
  recognizeImport,
  staticMemberName,
  unwrapExpression,
  wrappedParent,
} from '@tanstack/router-utils/compiler'
import { HYDRATE_KINDS } from './recognizer'
import type { PackageClasses } from './package-class'
import type {
  AbstractValue,
  ModuleAnalysis,
  YukuNode as Node,
  PrefetchContext,
  Range,
  RecognizerTable,
} from '@tanstack/router-utils/compiler'

/** Phase A result: `${specifier}\0${name}` → value, for this module's imports. */
export interface StartPrefetch {
  values: Map<string, AbstractValue>
  /** Whether any import carries a Start value the module can build on (the async half of the gate). */
  relevant: boolean
  /** Where a project namespace with an open builder among its exports goes where the analysis does not follow it. */
  namespaceEscapes: Array<NamespaceEscape>
  /** A late-pass module's exports of an open builder: an importer reads the file, not this output, so it can't follow them. */
  lateExports: Array<LateExport>
  /** This module's uses of imports built through a method of a builder the compiler does not know (`UnknownMethod`). */
  unknownMethodUses: Array<UnknownMethodUse>
}

/**
 * Where an unknown value comes from a call of a builder's method the
 * compiler does not know (`base.withInput(…)`): the module the call is in
 * and the method. The chain walk refuses that call in a module the compiler
 * compiles; an importer refuses its use of the result, which it reads
 * through the summaries of modules it may not compile (a dependency).
 */
export interface UnknownMethod {
  owner: string
  method: string
}

/** An import this module uses whose value an unknown method made (`UnknownMethod`), at its first use. */
export interface UnknownMethodUse extends UnknownMethod {
  range: Range
  /** The name the module reads. */
  name: string
}

/** An export of an open builder from a late-pass module (`StartPrefetch.lateExports`). */
export interface LateExport {
  range: Range
  /**
   * A re-export (`export { a } from`, `export *`, an import exported): the
   * module it comes from as written, whether it re-exports that module's
   * exports (a star, a namespace) or one of them, and the open export's
   * name there (null for a Start package's own).
   */
  reExport?: { from: string; whole: boolean; name: string | null }
}

export interface NamespaceEscape {
  range: Range
  /** The export server code can still be attached to. */
  exported: string
}

function importKey(specifier: string, name: string): string {
  return `${specifier}\u0000${name}`
}

/**
 * Whether a value can lead to a Start candidate. The import relevance test
 * uses `startsCandidate` instead: a finished server fn, middleware or
 * env-only result is a Start value but gives start-env nothing to plan.
 */
export function isStartValue(
  table: RecognizerTable,
  v: AbstractValue,
): boolean {
  switch (v.t) {
    case 'factory':
      // the `Hydrate` boundary is the hydrate planner's
      return ownEntry(HYDRATE_KINDS, v.kind) === undefined
    case 'startInstance':
    case 'builder':
    case 'serverFn':
    case 'isoFn':
    case 'envOnlyResult':
      return true
    case 'namespace':
      return isKnownSpecifier(table, v.specifier)
    case 'function':
      return isStartValue(table, v.returns)
    default:
      return false
  }
}

/**
 * Whether an import's value gives start-env something to plan: a Start
 * value but a finished one. A server fn and an env-only result are terminal
 * (a call of them, a member, passing them on adds no chain, candidate or
 * escape), so a module that only uses them stays verbatim.
 */
function startsCandidate(table: RecognizerTable, v: AbstractValue): boolean {
  switch (v.t) {
    case 'serverFn':
    case 'envOnlyResult':
      return false
    case 'function':
      return startsCandidate(table, v.returns)
    default:
      return isStartValue(table, v)
  }
}

/**
 * Whether server code can still be attached to a value (a `.handler()`,
 * `.server()`, `.validator()` to come, a factory call): wherever such a
 * value goes, the client compile must follow it, or the client keeps server
 * code it never saw. A server fn, an env-only result, a middleware with its
 * `.server()` and an isomorphic fn with its `.server()` take no more server
 * code (their types end there); they may go anywhere.
 */
export function takesServerCode(
  table: RecognizerTable,
  v: AbstractValue,
): boolean {
  switch (v.t) {
    case 'factory':
      return (
        isBuilderKind(table, v.kind) ||
        table.envOnlyKinds[v.kind] === 'server' ||
        v.kind === table.startKind ||
        v.kind.startsWith('rsc:')
      )
    case 'startInstance':
      return true
    case 'builder':
      return !(
        table.terminal[v.kind] === 'middleware' && v.links.includes('server')
      )
    case 'isoFn':
      return (
        !v.links.includes('server') ||
        (v.returns !== undefined && takesServerCode(table, v.returns))
      )
    case 'namespace': {
      const exports = ownEntry(table.factories, v.specifier)
      return exports !== undefined
        ? Object.values(exports).some((kind) =>
            takesServerCode(table, { t: 'factory', kind }),
          )
        : false
    }
    case 'function':
      return takesServerCode(table, v.returns)
    default:
      return false
  }
}

/**
 * Where a value `outer` in `p` is only read: nothing can attach code to it
 * there (a test, an operator, an unknown tag excepted, the global `console`).
 */
export function isPlainRead(
  file: ModuleAnalysis['file'],
  p: Node,
  outer: Node,
): boolean {
  switch (p.type) {
    case 'CallExpression': {
      const callee = unwrapExpression(p.callee)
      return (
        p.callee !== outer &&
        callee.type === 'MemberExpression' &&
        callee.object.type === 'Identifier' &&
        callee.object.name === 'console' &&
        !file.referenceOf(callee.object)?.binding
      )
    }
    case 'ExpressionStatement':
    case 'UnaryExpression':
    case 'BinaryExpression':
    case 'SwitchCase':
      return true
    case 'TemplateLiteral':
      return file.parentOf(p)?.type !== 'TaggedTemplateExpression'
    case 'SwitchStatement':
      return p.discriminant === outer
    case 'IfStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForStatement':
      return p.test === outer
    default:
      return false
  }
}

interface ValueReaderOptions {
  table: RecognizerTable
  /** Whether a route file's `Route` is answered from its registry entry; false: the file's summary answers. */
  answerFromRegistry: boolean
  /**
   * The modules the reader enters (default: every one): an import or a
   * re-export of any other reads as unknown.
   */
  enters?: (canonicalId: string) => boolean
}

/** Reads the Start values of other modules' exports for one compile (`startValueReader`). */
export interface StartValueReader {
  /** The value of `name` exported by `canonicalId`, reduced; cycles → unknown. */
  exportValue: (
    canonicalId: string,
    name: string,
    path: LookupPath,
  ) => Promise<AbstractValue>
  /** Resolves `specifier` as imported by `owner` and reads `name` of it (unknown when it does not resolve, or to a module the reader does not enter). */
  importedValue: (
    owner: string,
    specifier: string,
    name: string,
    path: LookupPath,
  ) => Promise<AbstractValue>
  /** Reduces a summary term of module `owner` with the transfer function. */
  reduce: (
    v: AbstractValue,
    owner: string,
    path: LookupPath,
  ) => Promise<AbstractValue>
  /** Resolves `specifier` from `importer`, within the modules the reader enters. */
  resolveFrom: (specifier: string, importer: string) => Promise<string | null>
  /** Where a value the reader gave came from an unknown method of a builder, if it did. */
  unknownMethodOf: (v: AbstractValue) => UnknownMethod | undefined
}

/**
 * The reader of other modules' Start values in one compile: the raw-domain
 * summaries through the compile's resolver (re-export chains), symbolic
 * terms reduced with the transfer function once their imports are known,
 * known packages answered by specifier. Every summary and resolution it
 * reads is a dependency of the compile.
 */
export function startValueReader(
  ctx: PrefetchContext,
  opts: ValueReaderOptions,
): StartValueReader {
  const { table, enters } = opts
  const resolver = enters ? ctx.resolver.within(enters) : ctx.resolver
  const resolveFrom = enters
    ? async (specifier: string, importer: string) => {
        const target = await ctx.resolveFrom(specifier, importer)
        return target !== null && enters(target) ? target : null
      }
    : ctx.resolveFrom
  // settled values only: two of this module's imports may lead to one export at once
  const memo = new Map<string, AbstractValue>()
  // (each such value is an unknown of its own, which the memos hand on)
  const unknownMethods = new WeakMap<AbstractValue, UnknownMethod>()

  const exportValue = async (
    canonicalId: string,
    name: string,
    path: LookupPath,
  ): Promise<AbstractValue> => {
    if (isKnownSpecifier(table, canonicalId)) {
      return recognizeImport(table, canonicalId, name)
    }
    const key = importKey(canonicalId, name)
    const hit = memo.get(key)
    if (hit) {
      return hit
    }
    // The `Route` of a route file the registry lists as made by the router
    // package's constructor (the generator checked the callee's binding) is
    // a route, never a Start value: answered from the registry entry, a
    // dependency of this plan, instead of the file's summary (the route tree
    // imports every route; reading them all gave it nothing but this).
    if (name === 'Route' && opts.answerFromRegistry) {
      const filePath = identify(canonicalId).path
      if (ctx.host.routes?.lookup(filePath)?.routerConstructor) {
        ctx.route(filePath)
        memo.set(key, UNKNOWN)
        return UNKNOWN
      }
    }
    const inner = path.enter(key)
    if (!inner) {
      return UNKNOWN
    }
    let value = UNKNOWN
    const outcome = await resolver.resolve(canonicalId, name)
    if (outcome.k === 'found') {
      const owner = outcome.origin.canonicalId
      value = await reduce(outcome.value, owner, inner)
    }
    if (!inner.tainted) {
      memo.set(key, value)
    }
    return value
  }

  const importedValue = async (
    owner: string,
    specifier: string,
    name: string,
    path: LookupPath,
  ): Promise<AbstractValue> => {
    if (isKnownSpecifier(table, specifier)) {
      return recognizeImport(table, specifier, name)
    }
    const target = await resolveFrom(specifier, owner)
    if (target === null) {
      return UNKNOWN
    }
    return exportValue(target, name, path)
  }

  /**
   * Reduces `v`, each term object once: a value used twice is one object
   * (`a = f(b, b)`), and reducing it at each use doubles at each such use.
   */
  const reduce = (
    v: AbstractValue,
    owner: string,
    path: LookupPath,
  ): Promise<AbstractValue> => {
    const memo = new Map<AbstractValue, Promise<AbstractValue>>()
    const once = (x: AbstractValue): Promise<AbstractValue> => {
      let reduced = memo.get(x)
      if (reduced === undefined) {
        reduced = reduceTerm(x, owner, path, once)
        memo.set(x, reduced)
      }
      return reduced
    }
    return once(v)
  }

  const reduceTerm = async (
    v: AbstractValue,
    owner: string,
    path: LookupPath,
    reduce: (v: AbstractValue) => Promise<AbstractValue>,
  ): Promise<AbstractValue> => {
    switch (v.t) {
      case 'importRef':
        return importedValue(owner, v.specifier, v.name, path)
      case 'namespace': {
        if (isKnownSpecifier(table, v.specifier)) {
          return v
        }
        // a namespace of a project module, named by its module: it leaves `owner`
        const target = await resolveFrom(v.specifier, owner)
        return target === null ? UNKNOWN : { t: 'namespace', specifier: target }
      }
      case 'member': {
        const obj = await reduce(v.object)
        if (obj.t === 'namespace' && !isKnownSpecifier(table, obj.specifier)) {
          return exportValue(obj.specifier, v.name, path)
        }
        return applyMember(table, obj, v.name)
      }
      case 'call': {
        const callee = await reduce(v.callee)
        const args: Array<AbstractValue | null> = []
        for (const a of v.args) {
          args.push(a === null ? null : await reduce(a))
        }
        const value = applyCall(table, callee, () => args)
        if (
          value.t === 'unknown' &&
          callee.t === 'member' &&
          (callee.object.t === 'builder' || callee.object.t === 'isoFn') &&
          takesServerCode(table, callee.object)
        ) {
          // a method the compiler does not know of a builder that still
          // takes server code (the chain walk's `member` escape)
          const unknown: AbstractValue = { t: 'unknown' }
          unknownMethods.set(unknown, { owner, method: callee.name })
          return unknown
        }
        return value
      }
      case 'join':
        return joinValues(await reduce(v.a), await reduce(v.b))
      case 'function':
        return {
          t: 'function',
          returns: await reduce(v.returns),
        }
      case 'isoFn':
        return v.returns ? { ...v, returns: await reduce(v.returns) } : v
      default:
        return v
    }
  }

  return {
    exportValue,
    importedValue,
    reduce,
    resolveFrom,
    unknownMethodOf: (v) => unknownMethods.get(v),
  }
}

interface PrefetchOptions {
  table: RecognizerTable
  late?: boolean
  /** Whether a route file's `Route` is answered from its registry entry; false: the file's summary answers. */
  answerFromRegistry: boolean
  /** Whose modules' exports are followed (`PackageClasses.readsOnDemand`). */
  classes: Pick<PackageClasses, 'readsOnDemand'>
}

/**
 * Resolves the Start values of this module's imports. Only imports with a
 * value reference are followed (a type-only or unreferenced import carries
 * nothing); namespace imports resolve the member names the module reads.
 */
export async function prefetchStartValues(
  t0: ModuleAnalysis,
  ctx: PrefetchContext,
  opts: PrefetchOptions,
): Promise<StartPrefetch> {
  const { table } = opts
  const values = new Map<string, AbstractValue>()
  const namespaceEscapes: Array<NamespaceEscape> = []
  const lateExports: Array<LateExport> = []
  const unknownMethodUses: Array<UnknownMethodUse> = []
  let relevant = false
  const file = t0.file
  const { exportValue, importedValue, reduce, unknownMethodOf } =
    startValueReader(ctx, {
      table,
      answerFromRegistry: opts.answerFromRegistry,
    })
  /** Records the value `v` of `name` this module reads at `at`, and whether it starts a candidate. */
  const read = (key: string, name: string, v: AbstractValue, at: Node) => {
    values.set(key, v)
    const via = unknownMethodOf(v)
    if (via) {
      unknownMethodUses.push({
        ...via,
        name,
        range: { start: at.start, end: at.end },
      })
      relevant = true
    } else if (startsCandidate(table, v)) {
      relevant = true
    }
  }

  /** The names `id` may export: its own and its stars' (an ordinary package's are not followed: the package class, not the summaries). */
  const exportNames = async (
    id: string,
    names: Set<string>,
    seen: Set<string>,
  ) => {
    if (seen.has(id) || !opts.classes.readsOnDemand(id)) {
      return
    }
    seen.add(id)
    if (isKnownSpecifier(table, id)) {
      for (const name of Object.keys(ownEntry(table.factories, id) ?? {})) {
        names.add(name)
      }
      return
    }
    // (a module without a summary exports nothing to follow)
    if (!(await ctx.parts.readable(id))) {
      return
    }
    for (const name of await ctx.parts.names(id)) {
      names.add(name)
    }
    for (const star of (await ctx.parts.shape(id)).stars) {
      const target = await ctx.resolveFrom(star, id)
      if (target !== null) {
        await exportNames(target, names, seen)
      }
    }
  }

  /**
   * An export of `id` that server code can still be attached to, or a
   * namespace with one. Each name is read off `id` itself, so ESM's rules
   * apply: a star carries no `default`, the module's own names shadow its
   * stars', and a name two stars export differently is none.
   */
  const openExport = async (
    id: string,
    seen: Set<string>,
  ): Promise<string | null> => {
    if (seen.has(id)) {
      return null
    }
    seen.add(id)
    const names = new Set<string>()
    await exportNames(id, names, new Set())
    for (const name of names) {
      const v = await exportValue(id, name, LookupPath.start())
      if (
        takesServerCode(table, v) ||
        (v.t === 'namespace' && (await openExport(v.specifier, seen)) !== null)
      ) {
        return name
      }
    }
    return null
  }

  /**
   * Follows the reads `nodes` of the namespace object of project module `id`,
   * whose members this module keys by `specifier`: members read by name are
   * prefetched, a namespace among them followed the same way; anywhere else,
   * what the namespace exports is beyond this compile, which refuses an open
   * builder among its exports.
   */
  const followNamespace = async (
    specifier: string,
    id: string,
    nodes: ReadonlyArray<Node>,
  ) => {
    const escapes = async (target: string, at: Node) => {
      const exported = await openExport(target, new Set())
      if (exported !== null) {
        namespaceEscapes.push({
          range: { start: at.start, end: at.end },
          exported,
        })
        relevant = true
      }
    }
    const member = async (name: string, at: Node) => {
      const v = await exportValue(id, name, LookupPath.start())
      read(importKey(specifier, name), name, v, at)
      if (v.t === 'namespace' && !startsCandidate(table, v)) {
        await (at.type === 'Property'
          ? escapes(v.specifier, at)
          : followNamespace(v.specifier, v.specifier, [at]))
      }
    }
    const reads: Array<Promise<void>> = []
    for (const node of nodes) {
      const [outer, parent] = wrappedParent(file, node)
      if (!parent) {
        continue
      }
      const name =
        (parent.type === 'MemberExpression' ||
          parent.type === 'JSXMemberExpression') &&
        parent.object === outer
          ? staticMemberName(parent)
          : null
      if (name !== null) {
        reads.push(member(name, parent))
      } else if (
        parent.type === 'VariableDeclarator' &&
        parent.init === outer &&
        parent.id.type === 'ObjectPattern'
      ) {
        // `const { a, 'b': c } = ns`: the destructured names; a rest element, a default or a nested pattern escapes
        for (const prop of parent.id.properties) {
          const key =
            prop.type === 'Property' && prop.value.type === 'Identifier'
              ? propertyKeyName(prop)
              : null
          reads.push(key !== null ? member(key, prop) : escapes(id, prop))
        }
      } else if (
        // (an exported namespace is followed by the summaries)
        parent.type !== 'ExportSpecifier' &&
        parent.type !== 'ExportDefaultDeclaration' &&
        !isPlainRead(file, parent, outer)
      ) {
        reads.push(escapes(id, outer))
      }
    }
    await Promise.all(reads)
  }

  const judgeLateExports = async () => {
    const self = ctx.identity.canonicalId
    const summary = buildSummary(t0, table)
    /** The import of a local the module exports, as written. */
    const importOf = (local: number | null) => {
      for (const imp of t0.imports) {
        for (const spec of imp.specifiers) {
          if (spec.local === local) {
            return {
              from: imp.specifier,
              imported: spec.namespace ? null : spec.imported,
            }
          }
        }
      }
      return null
    }
    for (const e of t0.exports) {
      const fact = 'name' in e ? ownEntry(summary.exports, e.name) : undefined
      const start = LookupPath.start()
      const namespace =
        fact?.kind === 'namespace'
          ? fact.specifier
          : e.kind === 'star'
            ? e.specifier
            : null
      const v =
        fact?.kind === 'local'
          ? await reduce(fact.value, self, start)
          : fact?.kind === 'reExport'
            ? await importedValue(self, fact.specifier, fact.fromName, start)
            : namespace !== null
              ? await reduce(
                  { t: 'namespace', specifier: namespace },
                  self,
                  start,
                )
              : UNKNOWN
      // the value itself is open, or a namespace with an open export
      const whole = v.t === 'namespace'
      const inNamespace = whole
        ? await openExport(v.specifier, new Set())
        : null
      if (whole ? inNamespace === null : !takesServerCode(table, v)) {
        continue
      }
      relevant = true
      const imported = e.kind === 'local' ? importOf(e.local) : null
      const from =
        e.kind === 'local'
          ? imported?.from
          : e.kind === 'expression'
            ? undefined
            : e.specifier
      // (null: a Start package's own exports)
      const name = whole
        ? isKnownSpecifier(table, v.specifier)
          ? null
          : inNamespace
        : e.kind === 'reExport'
          ? e.fromName
          : (imported?.imported ?? null)
      lateExports.push(
        from === undefined
          ? { range: e.range }
          : { range: e.range, reExport: { from, whole, name } },
      )
    }
  }

  const work: Array<Promise<void>> = []
  const prefetchImport = async (
    specifier: string,
    name: string,
    refs: ReadonlyArray<{ node: Node }>,
  ) => {
    const v = await importedValue(
      ctx.identity.canonicalId,
      specifier,
      name,
      LookupPath.start(),
    )
    read(importKey(specifier, name), name, v, refs[0]!.node)
    if (v.t === 'namespace' && !startsCandidate(table, v)) {
      await followNamespace(
        v.specifier,
        v.specifier,
        refs.map((r) => r.node),
      )
    }
  }
  const prefetchNamespace = async (
    specifier: string,
    refs: ReadonlyArray<{ node: Node }>,
  ) => {
    const id = await ctx.resolveFrom(specifier, ctx.identity.canonicalId)
    // a module without a summary (unreadable, or a host's opaque pre-bundle) exports nothing to follow: every member reads as unknown
    if (id !== null && (await ctx.parts.readable(id))) {
      await followNamespace(
        specifier,
        id,
        refs.map((r) => r.node),
      )
    }
  }
  for (const imp of t0.imports) {
    if (imp.typeOnly || imp.bare) {
      continue
    }
    const known = isKnownSpecifier(table, imp.specifier)
    for (const spec of imp.specifiers) {
      if (spec.typeOnly || spec.local < 0) {
        continue
      }
      const binding = file.bindings[spec.local]
      if (!binding) {
        continue
      }
      const refs = binding.references.filter((r) => !r.inTypePosition)
      if (refs.length === 0) {
        continue
      }
      if (spec.namespace) {
        if (known) {
          relevant = true
        } else {
          work.push(prefetchNamespace(imp.specifier, refs))
        }
        continue
      }
      if (known) {
        if (
          isStartValue(
            table,
            recognizeImport(table, imp.specifier, spec.imported),
          )
        ) {
          relevant = true
        }
        continue
      }
      work.push(prefetchImport(imp.specifier, spec.imported, refs))
    }
  }
  if (opts.late) {
    work.push(judgeLateExports())
  }
  await Promise.all(work)
  // (their order is the order the lookups settled in)
  namespaceEscapes.sort((a, b) => a.range.start - b.range.start)
  unknownMethodUses.sort((a, b) => a.range.start - b.range.start)
  return { values, relevant, namespaceEscapes, lateExports, unknownMethodUses }
}

/** The `resolveImport` callback of the local value analysis over a prefetch result. */
export function importResolverOf(
  prefetch: StartPrefetch | undefined,
): (specifier: string, name: string) => AbstractValue {
  return (specifier, name) =>
    prefetch?.values.get(importKey(specifier, name)) ?? UNKNOWN
}
