/**
 * A Vite dev server's freshness (arch-merged-v3 §4, M): the readers of each
 * part of each file a compile reads, noted before the read; the key each
 * part's readers were given; and one event counter. A file event compares
 * the parts that have readers once, for every environment: equal parts touch
 * no reader, a changed one evicts its readers' plans and hands their keys to
 * the host. A compile across an event that changed a part runs again before
 * it returns (`epoch`), unless its text is no longer its key's latest.
 *
 * The map keeps one direction: a reader's own rows are its read list, the
 * running attempt's ledger, or its published plan's dependencies once the
 * attempt published (one owner at a time: `attempts`).
 */
import { exportKeyOf } from './summary'
import { namesKey, shapeKey } from './facts'
import { pathOfId, planKeyString } from './identity'
import { isAnalyzableSpecifier, planCacheFor } from './host'
import { EXTERNAL_RESOLUTION, entryKey } from './cache'
import type { CompilerCaches, RouteRegistry } from './host'
import type { DependencyFingerprint, DependencyLedger } from './cache'
import type { PlanKey } from './identity'

/** A part of a file (README.md, "Values and summaries"). */
export type Part =
  | 'present'
  | 'marker'
  | 'readable'
  | 'shape'
  | 'names'
  | `entry:${string}`

/**
 * The route registry as a file of the map: its parts are its entries by
 * route file path, keyed by `RouteRegistry.digestFor`; each publication is
 * its change event (`registryChanged`).
 */
export const ROUTE_REGISTRY = '\0tanstack-route-registry'

/** What one attempt of a compile tells the map, while it owns its key's rows. */
export interface AttemptReads {
  /** Before the read of a part of a file (`id`: its canonical id). */
  row: (id: string, part: Part) => void
  /** The key of the part the read answered. */
  gave: (id: string, part: Part, key: string) => void
  /** A fact recorded in the ledger: a resolution or a registry entry. */
  fact: (fp: DependencyFingerprint) => void
}

/** The rows of a fact a ledger records, with the key each was given (none: a failed or external resolution). */
function rowOf(fp: DependencyFingerprint): [string, Part, string] | null {
  if (fp.kind === 'route-registry') {
    return [ROUTE_REGISTRY, `entry:${fp.path}`, entryKey(fp.digest)]
  }
  if (fp.kind === 'resolution') {
    const found = fp.resolved
    return found === null || found === EXTERNAL_RESOLUTION
      ? null
      : [found, 'present', '1']
  }
  return null
}

const PLAIN_PARTS = ['marker', 'readable', 'shape', 'names'] as const

export class ReaderMap {
  /** Moves at each event that changed what a reader was given, a file's creation or removal. */
  epoch = 0
  private readonly keys = new Map<string, PlanKey>()
  /** Canonical id → part → readers. */
  private readonly byId = new Map<string, Map<Part, Set<string>>>()
  /** Canonical id → part → the key its readers were given. */
  private readonly given = new Map<string, Map<Part, string>>()
  /** Environment → `importer\0specifier` → the readers of that failed resolution. */
  private readonly failures = new Map<string, Map<string, Set<string>>>()
  /** Reader → the ledger of its running attempt, which owns its rows until it ends. */
  private readonly attempts = new Map<string, DependencyLedger>()
  /** The comparisons running: a compile waits for them before it reads `epoch`. */
  private readonly running = new Set<Promise<unknown>>()
  /** One comparison per file event, for every environment's hook (by the event's key). */
  private readonly events = new Map<string, Promise<Array<PlanKey>>>()

  /**
   * An attempt of `key` begins with `ledger`: the reader's rows go (it notes
   * them again as it reads), and only this attempt notes rows of the key
   * from now on (`answer` may compile two texts of one key at once).
   */
  begin(
    caches: CompilerCaches,
    key: PlanKey,
    ledger: DependencyLedger,
  ): AttemptReads {
    const ks = planKeyString(key)
    this.keys.set(ks, key)
    this.drop(caches, ks, key)
    this.attempts.set(ks, ledger)
    const epoch = this.epoch
    const owns = () => this.attempts.get(ks) === ledger
    const gave = (id: string, part: Part, k: string) => {
      // (an attempt overtaken runs again: what it was given is of before)
      if (this.epoch !== epoch || !owns()) {
        return
      }
      let parts = this.given.get(id)
      if (!parts) {
        parts = new Map()
        this.given.set(id, parts)
      }
      if (!parts.has(part)) {
        parts.set(part, k)
      }
    }
    return {
      row: (id, part) => {
        if (owns()) {
          this.row(ks, id, part)
        }
      },
      gave,
      fact: (fp) => {
        if (!owns()) {
          return
        }
        if (fp.kind === 'resolution' && fp.resolved === null) {
          // (never asked: a builtin's, a runtime scheme's)
          if (isAnalyzableSpecifier(fp.specifier)) {
            this.failed(ks, fp, true)
          }
          return
        }
        const row = rowOf(fp)
        if (row) {
          this.row(ks, row[0], row[1])
          gave(...row)
        }
      },
    }
  }

  /**
   * The attempt of `key` with `ledger` ended: its rows stay as its plan's
   * (`published`), or go.
   */
  end(key: PlanKey, ledger: DependencyLedger, published: boolean): void {
    const ks = planKeyString(key)
    if (this.attempts.get(ks) !== ledger) {
      return
    }
    this.attempts.delete(ks)
    if (!published) {
      this.dropList(ks, ledger.published())
    }
  }

  /** Resolves once no comparison runs. */
  async idle(): Promise<void> {
    while (this.running.size > 0) {
      await Promise.allSettled([...this.running])
    }
  }

  private row(ks: string, id: string, part: Part): void {
    let parts = this.byId.get(id)
    if (!parts) {
      parts = new Map()
      this.byId.set(id, parts)
    }
    let readers = parts.get(part)
    if (!readers) {
      readers = new Set()
      parts.set(part, readers)
    }
    readers.add(ks)
  }

  private failed(
    ks: string,
    fp: Extract<DependencyFingerprint, { kind: 'resolution' }>,
    add: boolean,
  ): void {
    let pairs = this.failures.get(fp.env)
    if (!pairs) {
      pairs = new Map()
      this.failures.set(fp.env, pairs)
    }
    const pair = `${fp.importer}\0${fp.specifier}`
    let readers = pairs.get(pair)
    if (add) {
      if (!readers) {
        readers = new Set()
        pairs.set(pair, readers)
      }
      readers.add(ks)
    } else if (readers?.delete(ks) && readers.size === 0) {
      pairs.delete(pair)
    }
  }

  /** The rows of reader `key`: its published plan's and its running attempt's (which loses them). */
  private drop(caches: CompilerCaches, ks: string, key: PlanKey): void {
    const plan = planCacheFor(caches, key.env).get(key)
    if (plan) {
      this.dropList(ks, plan.plan.dependencies)
    }
    const ledger = this.attempts.get(ks)
    if (ledger) {
      this.attempts.delete(ks)
      this.dropList(ks, ledger.published())
    }
  }

  private dropList(
    ks: string,
    list: ReadonlyArray<DependencyFingerprint>,
  ): void {
    const unrow = (id: string, part: Part) => {
      const all = this.byId.get(id)
      const readers = all?.get(part)
      if (readers?.delete(ks) && readers.size === 0) {
        all!.delete(part)
        this.given.get(id)?.delete(part)
        if (all!.size === 0) {
          this.byId.delete(id)
          this.given.delete(id)
        }
      }
    }
    for (const fp of list) {
      if (fp.kind === 'parts') {
        for (const part of PLAIN_PARTS) {
          if (fp[part] !== undefined) {
            unrow(fp.canonicalId, part)
          }
        }
        for (const name of fp.entries ?? []) {
          unrow(fp.canonicalId, `entry:${name}`)
        }
      } else if (fp.kind === 'resolution' && fp.resolved === null) {
        this.failed(ks, fp, false)
      } else {
        const row = rowOf(fp)
        if (row) {
          unrow(row[0], row[1])
        }
      }
    }
  }

  /** Evicts the readers' plans, their rows first; gives their keys. */
  private evict(
    caches: CompilerCaches,
    readers: Iterable<string>,
  ): Array<PlanKey> {
    const out: Array<PlanKey> = []
    for (const ks of readers) {
      const key = this.keys.get(ks)!
      this.drop(caches, ks, key)
      planCacheFor(caches, key.env).delete(key)
      out.push(key)
    }
    if (out.length > 0) {
      this.epoch++
    }
    return out
  }

  /**
   * A file event (`event`: its key, the same in each environment's hook of
   * the event; `read`: its text as the host read it, if it did): the
   * comparison runs once, and every call gives the readers it evicted, of
   * every environment.
   */
  event(
    caches: CompilerCaches,
    event: string,
    change: { path: string; kind: 'change' | 'add' | 'unlink' },
    env: string,
    read?: () => Promise<string | null>,
  ): Promise<Array<PlanKey>> {
    let run = this.events.get(event)
    if (!run) {
      run = this.compare(caches, change, env, read)
      this.events.set(event, run)
      if (this.events.size > 32) {
        this.events.delete(this.events.keys().next().value!)
      }
      this.running.add(run)
      const done = () => this.running.delete(run!)
      run.then(done, done)
    }
    return run
  }

  private async compare(
    caches: CompilerCaches,
    change: { path: string; kind: 'change' | 'add' | 'unlink' },
    env: string,
    read: (() => Promise<string | null>) | undefined,
  ): Promise<Array<PlanKey>> {
    const id = change.path
    // (any event clears the resolution memo; a creation or a removal moves
    // the counter: a resolution in flight across it may name what changed)
    caches.fileSetVersion++
    if (change.kind !== 'change') {
      this.epoch++
    }
    const parts = this.byId.get(id)
    const stale = new Set<string>()
    if (change.kind === 'unlink') {
      // its own rows go, then its plans: only a compile of a key's latest
      // text publishes, and a removed file has none (`removed`)
      for (const cache of caches.plans.values()) {
        for (const key of cache.keysAt(id)) {
          this.drop(caches, planKeyString(key), key)
          cache.removed(key)
        }
      }
      caches.rawFacts.forget(id)
      caches.removed?.(id)
      for (const readers of parts?.values() ?? []) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
      return this.evict(caches, stale)
    }
    // (every read from now on reads the file as it is, or the event's text)
    caches.rawFacts.markStale(id, parts && read?.())
    const given = this.given.get(id)
    for (const [part, readers] of parts ?? []) {
      const now = await partKey(caches, id, part, env)
      if (given?.get(part) !== now) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
    }
    return this.evict(caches, stale)
  }

  /** Virtual modules a hot update names (their text is a plugin's `load`): their readers go, unasked. */
  virtualChanged(
    caches: CompilerCaches,
    ids: Iterable<string>,
  ): Array<PlanKey> {
    const stale = new Set<string>()
    for (const id of ids) {
      caches.rawFacts.markStale(id)
      for (const readers of this.byId.get(id)?.values() ?? []) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
    }
    return this.evict(caches, stale)
  }

  /** A publication of the route registry: the readers of each entry whose digest changed go. */
  registryChanged(
    caches: CompilerCaches,
    routes: RouteRegistry,
  ): Array<PlanKey> {
    const stale = new Set<string>()
    const given = this.given.get(ROUTE_REGISTRY)
    for (const [part, readers] of this.byId.get(ROUTE_REGISTRY) ?? []) {
      const now = entryKey(routes.digestFor(part.slice(6)))
      if (given?.get(part) !== now) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
    }
    return this.evict(caches, stale)
  }

  /** A file was created: environment `env`'s failed resolutions that now find a file give their readers. */
  async created(
    caches: CompilerCaches,
    env: string,
    resolve: (importer: string, specifier: string) => Promise<unknown>,
  ): Promise<Array<PlanKey>> {
    const stale = new Set<string>()
    for (const [pair, readers] of [...(this.failures.get(env) ?? [])]) {
      const [importer, specifier] = pair.split('\0') as [string, string]
      if ((await resolve(importer, specifier).catch(() => null)) !== null) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
    }
    return this.evict(caches, stale)
  }
}

/** The key of a part of a file as it reads now (`AttemptReads.gave` takes the same). */
async function partKey(
  caches: CompilerCaches,
  id: string,
  part: Part,
  env: string,
): Promise<string> {
  const facts = caches.rawFacts
  switch (part) {
    case 'present':
      // (a change: the file is there)
      return '1'
    case 'marker':
      return String(await facts.marker(id, env))
    case 'readable':
      return String((await facts.get(id, env)).summary !== null)
    case 'shape':
      return shapeKey((await facts.getTarget(id, env)).targetFacts)
    case 'names':
      return namesKey((await facts.getTarget(id, env)).targetFacts)
    default: {
      const summary = (await facts.get(id, env)).summary
      return entryKey(summary && exportKeyOf(summary, part.slice(6)))
    }
  }
}

/** The path a reader's modules are at. */
export function readerPath(key: PlanKey): string {
  return pathOfId(key.canonicalId)
}
