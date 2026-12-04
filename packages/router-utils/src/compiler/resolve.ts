/**
 * Cross-module export resolution over summaries: DFS
 * with a lookup path; explicit exports beat stars; two stars resolving to
 * different origins are ambiguous; results computed across a cut cycle edge
 * are tainted and not memoised; untainted results are memoised per resolver,
 * and every result is reused within its top-level lookup.
 */
import type { ExportFact } from './summary'
import type { AbstractValue } from './values'

/**
 * The keys a recursive lookup is computing, innermost first. Each top-level
 * lookup starts its own path, so concurrent lookups never read each other's
 * unfinished work as a cycle. Memoise settled results only: waiting on an
 * unfinished lookup deadlocks on a real cycle.
 */
export class LookupPath {
  /** A lookup on this path met a cut cycle: its result may differ from another entry point's and must not be memoised. */
  tainted = false

  private constructor(
    private readonly key: string | null,
    private readonly parent: LookupPath | null,
    /**
     * The results the top-level lookup settled, tainted ones too (as
     * ECMAScript's ResolveExport visits a module and name once per query):
     * without them, a dense `export *` graph with a cycle is walked once
     * per path through it.
     */
    readonly settled: Map<
      string,
      { outcome: ResolveOutcome; tainted: boolean }
    >,
  ) {}

  static start(): LookupPath {
    return new LookupPath(null, null, new Map())
  }

  /** This path extended by `key`, or null when `key` is on it already: a cycle, cut here, which taints every lookup on the path. */
  enter(key: string): LookupPath | null {
    for (let p: LookupPath | null = this; p; p = p.parent) {
      if (p.key === key) {
        this.taint()
        return null
      }
    }
    return new LookupPath(key, this, this.settled)
  }

  /** Taints every lookup on the path (its result depends on a cut cycle). */
  taint(): void {
    for (let q: LookupPath | null = this; q; q = q.parent) {
      q.tainted = true
    }
  }
}

type ResolveOutcome =
  | {
      k: 'found'
      /**
       * `canonicalId`: the module holding the value (its specifiers resolve
       * from there); `binding`: the binding it is, which two stars must
       * share to export one name (ECMAScript ResolveExport: module and
       * binding name, a namespace object being its module's).
       */
      origin: { canonicalId: string; binding: string }
      value: AbstractValue
    }
  | { k: 'absent' }
  | { k: 'ambiguous' }
  | { k: 'cycleUnknown' }

interface ResolverDeps {
  /** The module's own entry `name` (null: none; undefined: the module has no summary), recorded as read. */
  entryOf: (
    canonicalId: string,
    name: string,
  ) => Promise<ExportFact | null | undefined>
  /** The module's `export *` list (its shape), recorded as read. */
  starsOf: (canonicalId: string) => Promise<ReadonlyArray<string>>
  /** Resolves a specifier from an importer to a canonical id (null when unresolvable/external). */
  resolveSpecifier: (
    specifier: string,
    importerCanonicalId: string,
  ) => Promise<string | null>
}

export class ExportResolver {
  private readonly memo = new Map<string, ResolveOutcome>()

  constructor(private readonly deps: ResolverDeps) {}

  resolve(canonicalId: string, name: string): Promise<ResolveOutcome> {
    return this.walk(canonicalId, name, LookupPath.start())
  }

  /**
   * A resolver over the same summaries and resolutions that enters only the
   * modules `enters` accepts: a re-export of another module stays a symbolic
   * `importRef`, an `export *` of one is skipped. Its answers are memoised
   * apart from this resolver's.
   */
  within(enters: (canonicalId: string) => boolean): ExportResolver {
    const { resolveSpecifier } = this.deps
    return new ExportResolver({
      ...this.deps,
      resolveSpecifier: async (specifier, importer) => {
        const target = await resolveSpecifier(specifier, importer)
        return target !== null && enters(target) ? target : null
      },
    })
  }

  private async walk(
    canonicalId: string,
    name: string,
    path: LookupPath,
  ): Promise<ResolveOutcome> {
    const key = `${canonicalId}\u0000${name}`
    const hit = this.memo.get(key)
    if (hit) {
      return hit
    }
    const settled = path.settled.get(key)
    if (settled) {
      if (settled.tainted) {
        path.taint()
      }
      return settled.outcome
    }
    // (the module and the name, as the spec's ResolveExport: a star cycle may
    // pass a module again for another name)
    const inner = path.enter(key)
    if (!inner) {
      return { k: 'cycleUnknown' }
    }
    const fact = await this.deps.entryOf(canonicalId, name)
    if (fact === undefined) {
      return { k: 'absent' }
    }
    if (fact) {
      if (fact.kind === 'local') {
        return this.settle(key, inner, {
          k: 'found',
          origin: { canonicalId, binding: `${canonicalId}\u0000${fact.local}` },
          value: fact.value,
        })
      }
      const target = await this.deps.resolveSpecifier(
        fact.specifier,
        canonicalId,
      )
      if (fact.kind === 'namespace') {
        // (one module's namespace object, however many names export it)
        return this.settle(key, inner, {
          k: 'found',
          origin: {
            canonicalId,
            binding: `${target ?? `${canonicalId}\u0000${fact.specifier}`}\u0000*namespace*`,
          },
          value: { t: 'namespace', specifier: fact.specifier },
        })
      }
      if (target === null) {
        return this.settle(key, inner, {
          k: 'found',
          origin: {
            canonicalId,
            binding: `${canonicalId}\u0000${fact.specifier}\u0000${fact.fromName}`,
          },
          value: {
            t: 'importRef',
            specifier: fact.specifier,
            name: fact.fromName,
          },
        })
      }
      return this.settle(
        key,
        inner,
        await this.walk(target, fact.fromName, inner),
      )
    }
    if (name === 'default') {
      return { k: 'absent' }
    }
    let found: Extract<ResolveOutcome, { k: 'found' }> | null = null
    let ambiguous = false
    for (const star of await this.deps.starsOf(canonicalId)) {
      const target = await this.deps.resolveSpecifier(star, canonicalId)
      if (target === null) {
        continue
      }
      const r = await this.walk(target, name, inner)
      if (r.k === 'found') {
        if (found && found.origin.binding !== r.origin.binding) {
          ambiguous = true
        } else {
          found = r
        }
      } else if (r.k === 'ambiguous') {
        ambiguous = true
      }
    }
    return this.settle(
      key,
      inner,
      ambiguous
        ? { k: 'ambiguous' }
        : (found ?? (inner.tainted ? { k: 'cycleUnknown' } : { k: 'absent' })),
    )
  }

  private settle(
    key: string,
    path: LookupPath,
    outcome: ResolveOutcome,
  ): ResolveOutcome {
    if (!path.tainted) {
      this.memo.set(key, outcome)
    }
    path.settled.set(key, { outcome, tainted: path.tainted })
    return outcome
  }
}
