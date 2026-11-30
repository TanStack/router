/**
 * A Vite dev server's freshness (arch-merged-v3 §4, M): the readers of each
 * part of each file a compile reads, noted before the read, and one event
 * counter. A file event compares the parts that have readers once, for
 * every environment: a reader whose part reads as it did is not touched,
 * one whose part changed has its plan evicted and its key handed to the
 * host. A compile across an event that evicted a reader runs again before
 * it returns (`epoch`), unless its text is no longer its key's latest.
 *
 * The map keeps one direction: what a reader read, and the key of each
 * part, is its read list: the running attempt's ledger, or its published
 * plan's dependencies once the attempt published (one owner at a time:
 * `attempts`). Resolutions are not rows: an event asks the ones it may move
 * again through the dependents index, as `invalidate` does (R47).
 */
import { exportKeyOf } from './summary'
import { namesKey, shapeKey } from './facts'
import { pathOfId, planKeyString } from './identity'
import { planCacheFor, revalidateDependents } from './host'
import { ROUTE_REGISTRY, entryKey } from './cache'
import type { CompilerCaches, HostServices, RouteRegistry } from './host'
import type { DependencyFingerprint, DependencyLedger } from './cache'
import type { PlanKey } from './identity'

/**
 * A part of a file (README.md, "Values and summaries"); of the route
 * registry (`ROUTE_REGISTRY`), an entry by route file path.
 */
export type Part = 'marker' | 'readable' | 'shape' | 'names' | `entry:${string}`

/** The key of `part` of `id` in a read list (undefined: not read yet). */
function keyIn(
  list: ReadonlyArray<DependencyFingerprint>,
  id: string,
  part: Part,
): string | undefined {
  const name = part.startsWith('entry:') ? part.slice(6) : null
  for (const fp of list) {
    if (fp.kind === 'route-registry') {
      if (id === ROUTE_REGISTRY && fp.path === name) {
        return entryKey(fp.digest)
      }
    } else if (fp.kind === 'parts' && fp.canonicalId === id) {
      if (name === null) {
        const key = fp[part as Exclude<Part, `entry:${string}`>]
        return key === undefined ? undefined : String(key)
      }
      const at = fp.entries?.indexOf(name) ?? -1
      // (a file read as unreadable has no entry: each reads as none)
      return at >= 0
        ? entryKey(fp.keys?.[at] ?? null)
        : fp.readable === false
          ? entryKey(null)
          : undefined
    }
  }
  return undefined
}

export class ReaderMap {
  /** Moves at each event that evicted a reader, a file's creation or removal. */
  epoch = 0
  private readonly keys = new Map<string, PlanKey>()
  /** Canonical id → part → readers. */
  private readonly byId = new Map<string, Map<Part, Set<string>>>()
  /** Reader → the ledger of its running attempt, which owns its rows until it ends. */
  private readonly attempts = new Map<string, DependencyLedger>()
  /** The comparisons running: a compile waits for them before it reads `epoch`. */
  private readonly running = new Set<Promise<unknown>>()
  /** One comparison per file event, for every environment's hook (by the event's key). */
  private readonly events = new Map<string, Promise<Array<PlanKey>>>()

  /**
   * An attempt of `key` begins with `ledger`: the reader's rows go (it notes
   * them again as it reads), and only this attempt notes rows of the key
   * from now on (`answer` may compile two texts of one key at once). Gives
   * what notes a row, before the read.
   */
  begin(
    caches: CompilerCaches,
    key: PlanKey,
    ledger: DependencyLedger,
  ): (id: string, part: Part) => void {
    const ks = planKeyString(key)
    this.keys.set(ks, key)
    this.drop(caches, ks, key)
    this.attempts.set(ks, ledger)
    return (id, part) => {
      if (this.attempts.get(ks) !== ledger) {
        return
      }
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
  }

  /** The attempt of `key` with `ledger` ended: its rows stay as its plan's (`published`), or go. */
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

  /** A reader's read list: its running attempt's, or its published plan's. */
  private listOf(
    caches: CompilerCaches,
    ks: string,
  ): ReadonlyArray<DependencyFingerprint> {
    const key = this.keys.get(ks)!
    return (
      this.attempts.get(ks)?.published() ??
      planCacheFor(caches, key.env).get(key)?.plan.dependencies ??
      []
    )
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
      if (all?.get(part)?.delete(ks) && all.get(part)!.size === 0) {
        all.delete(part)
        if (all.size === 0) {
          this.byId.delete(id)
        }
      }
    }
    for (const fp of list) {
      if (fp.kind === 'route-registry') {
        unrow(ROUTE_REGISTRY, `entry:${fp.path}`)
      } else if (fp.kind === 'parts') {
        for (const part of ['marker', 'readable', 'shape', 'names'] as const) {
          if (fp[part] !== undefined) {
            unrow(fp.canonicalId, part)
          }
        }
        for (const name of fp.entries ?? []) {
          unrow(fp.canonicalId, `entry:${name}`)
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

  /** The readers of `id` whose key of a part differs from what `now` gives. */
  private async changed(
    caches: CompilerCaches,
    id: string,
    now: (part: Part) => Promise<string>,
  ): Promise<Set<string>> {
    const stale = new Set<string>()
    const lists = new Map<string, ReadonlyArray<DependencyFingerprint>>()
    for (const [part, readers] of this.byId.get(id) ?? []) {
      const key = await now(part)
      for (const ks of readers) {
        let list = lists.get(ks)
        if (!list) {
          list = this.listOf(caches, ks)
          lists.set(ks, list)
        }
        if (keyIn(list, id, part) !== key) {
          stale.add(ks)
        }
      }
    }
    return stale
  }

  /**
   * A file event (`event`: its key, the same in each environment's hook of
   * the event; `read`: its text as the host read it, if it did; `hosts`:
   * the resolver of each environment): the comparison runs once, and every
   * call gives the readers it evicted, of every environment.
   */
  event(
    caches: CompilerCaches,
    event: string,
    change: { path: string; kind: 'change' | 'add' | 'unlink' },
    env: string,
    hosts: (key: PlanKey) => HostServices,
    read?: () => Promise<string | null>,
  ): Promise<Array<PlanKey>> {
    let run = this.events.get(event)
    if (!run) {
      run = this.compare(caches, change, env, hosts, read)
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
    hosts: (key: PlanKey) => HostServices,
    read: (() => Promise<string | null>) | undefined,
  ): Promise<Array<PlanKey>> {
    const id = change.path
    // (a creation or a removal moves the counter: a resolution in flight
    // across it may name what changed)
    caches.fileSetVersion++
    if (change.kind !== 'change') {
      this.epoch++
    }
    const out: Array<PlanKey> = []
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
      const readers = [...(this.byId.get(id)?.values() ?? [])]
      out.push(...this.evict(caches, new Set(readers.flatMap((r) => [...r]))))
    } else {
      // (every read from now on reads the file as it is, or the event's text)
      caches.rawFacts.markStale(id, this.byId.has(id) ? read?.() : undefined)
      const stale = await this.changed(caches, id, (part) =>
        partKey(caches, id, part, env),
      )
      out.push(...this.evict(caches, stale))
    }
    // the resolutions the event may move (R47): failed ones, ones a new
    // file may take, ones that found the removed file
    await revalidateDependents(caches, change, hosts, (_cache, key) =>
      out.push(...this.evict(caches, [planKeyString(key)])),
    )
    return out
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

  /**
   * A publication of the route registry: the readers of each entry whose
   * digest changed go. A registry read notes its row in its own turn, and
   * each publication is compared in its own: every reader of an entry read
   * the same digest, so one reader's tells.
   */
  registryChanged(
    caches: CompilerCaches,
    routes: RouteRegistry,
  ): Array<PlanKey> {
    const stale = new Set<string>()
    for (const [part, readers] of this.byId.get(ROUTE_REGISTRY) ?? []) {
      const [first] = readers
      if (
        first !== undefined &&
        keyIn(this.listOf(caches, first), ROUTE_REGISTRY, part) !==
          entryKey(routes.digestFor(part.slice(6)))
      ) {
        for (const ks of readers) {
          stale.add(ks)
        }
      }
    }
    return this.evict(caches, stale)
  }
}

/** The key of a part of a file as it reads now, as a read list records it. */
async function partKey(
  caches: CompilerCaches,
  id: string,
  part: Part,
  env: string,
): Promise<string> {
  const facts = caches.rawFacts
  switch (part) {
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
