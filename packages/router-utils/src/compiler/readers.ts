/**
 * A Vite dev server's freshness: the readers of each
 * part of each module a compile reads, noted before the read, and one event
 * counter. A file event compares the parts that have readers once, for
 * every environment and every module at the file's path (`dep.ts`,
 * `dep.ts?x`): a reader whose part reads as it did is not touched, one
 * whose part changed has its plan evicted and its key queued for its
 * environment, whose hook takes it (`take`) to hand it to the host. A
 * compile across a file event (each may move a resolution) runs again
 * before it returns (`epoch`), unless its text is no longer its key's
 * latest or a later compile of its key runs.
 *
 * The map keeps one direction: what a reader read, and the key of each
 * part, is its read list: the running attempt's, which owns each row from
 * its note, answered or not (`ReadList.noted`), or its published plan's
 * once the attempt published (one owner at a time: `attempts`). Only the
 * owner publishes, so a plan and its rows are one attempt's: a displaced
 * attempt (another of its key began) answers its own request. A plan
 * whose rows go goes with them: a hit of it would follow nothing. A
 * resolution's row is of its answer (`resolutionRow`: failed, external, or
 * the file found): an event asks again, in one pass (`ReadCheck`), the
 * resolutions of the readers of the rows it may move.
 */
import { exportKeyOf } from './summary'
import { namesKey, shapeKey } from './facts'
import { pathOfId, planKeyString } from './identity'
import { RESOLVER_CONFIG, planCacheFor } from './host'
import {
  EXTERNAL_RESOLUTION,
  ROUTE_REGISTRY,
  ReadCheck,
  entryKey,
  isFailed,
} from './cache'
import type {
  CompilerCaches,
  FileChange,
  HostServices,
  RouteRegistry,
} from './host'
import type { Read, ReadList } from './cache'
import type { PlanKey } from './identity'

/**
 * A part of a file (README.md, "Values and summaries"); of the route
 * registry (`ROUTE_REGISTRY`), an entry by route file path; of a
 * resolution's row (`resolutionRow`), its resolutions.
 */
export type Part =
  | 'marker'
  | 'readable'
  | 'shape'
  | 'names'
  | 'resolution'
  | `entry:${string}`

/** The rows of resolutions that found no file, and of those that found an external. */
const FAILED_ROW = '\u0000resolve:failed'
const EXTERNAL_ROW = '\u0000resolve:external'
/** The prefix of the row of the resolutions that found a file. */
const FOUND_ROW = '\u0000resolve:'

/** The reader map's row of a resolution's answer: failed, external, or the file found. */
export function resolutionRow(resolved: string | null): string {
  return resolved === null
    ? FAILED_ROW
    : resolved === EXTERNAL_RESOLUTION
      ? EXTERNAL_ROW
      : FOUND_ROW + pathOfId(resolved)
}

/** The key of `part` of file `id` in a read list (undefined: not read yet). */
function keyIn(
  list: ReadonlyArray<Read>,
  id: string,
  part: Part,
): string | undefined {
  const name = part.startsWith('entry:') ? part.slice(6) : null
  for (const fp of list) {
    if (fp.kind === 'parts' && fp.canonicalId === id) {
      if (name === null) {
        const key = fp[part as Exclude<Part, 'resolution' | `entry:${string}`>]
        return key === undefined ? undefined : String(key)
      }
      const at = fp.entries?.indexOf(name) ?? -1
      return at >= 0 ? entryKey(fp.keys?.[at] ?? null) : undefined
    }
  }
  return undefined
}

export class ReaderMap {
  /** Moves at each file event and each eviction. */
  epoch = 0
  /** The live readers' keys: a running attempt's, or a published plan's. */
  private readonly keys = new Map<string, PlanKey>()
  /** Canonical id → part → readers. */
  private readonly byId = new Map<string, Map<Part, Set<string>>>()
  /** Path → the canonical ids of `byId` at it (`dep.ts`, `dep.ts?x`). */
  private readonly byPath = new Map<string, Set<string>>()
  /**
   * Environment → the keys evicted that its hook has not taken yet
   * (`take`): an event's hooks run one environment after another, each
   * after the comparison, which evicts the readers of every environment.
   */
  private readonly pending = new Map<string, Map<string, PlanKey>>()
  /** Reader → the read list of its running attempt, which owns its rows until it ends. */
  private readonly attempts = new Map<string, ReadList>()
  /** The comparisons running: a compile waits for them before it reads `epoch`. */
  private readonly running = new Set<Promise<unknown>>()
  /** One comparison per file event, for every environment's hook (by the event's key): it only saves work. */
  private readonly events = new Map<string, Promise<void>>()

  /**
   * An attempt of `key` begins with `list`: the reader's rows go, and its
   * plan (it notes them again as it reads), and only this attempt notes
   * rows of the key from now on (`answer` may compile two texts of one key
   * at once). Gives what notes a row, before the read.
   */
  begin(
    caches: CompilerCaches,
    key: PlanKey,
    list: ReadList,
  ): (id: string, part: Part) => void {
    const ks = planKeyString(key)
    this.drop(caches, ks, key)
    this.keys.set(ks, key)
    this.attempts.set(ks, list)
    return (id, part) => {
      if (this.attempts.get(ks) !== list) {
        return
      }
      let parts = this.byId.get(id)
      if (!parts) {
        parts = new Map()
        this.byId.set(id, parts)
        const path = pathOfId(id)
        let ids = this.byPath.get(path)
        if (!ids) {
          ids = new Set()
          this.byPath.set(path, ids)
        }
        ids.add(id)
      }
      let readers = parts.get(part)
      if (!readers) {
        readers = new Set()
        parts.set(part, readers)
      }
      readers.add(ks)
    }
  }

  /** Whether the attempt of `key` with `list` owns the key's rows: only it publishes. */
  owns(key: PlanKey, list: ReadList): boolean {
    return this.attempts.get(planKeyString(key)) === list
  }

  /** The attempt of `key` with `list` ended: its rows stay as its plan's (`published`), or go. */
  end(
    caches: CompilerCaches,
    key: PlanKey,
    list: ReadList,
    published: boolean,
  ): void {
    const ks = planKeyString(key)
    if (this.attempts.get(ks) !== list) {
      return
    }
    if (published) {
      this.attempts.delete(ks)
    } else {
      this.drop(caches, ks, key)
    }
  }

  /** Resolves once no comparison runs. */
  async idle(): Promise<void> {
    while (this.running.size > 0) {
      await Promise.allSettled([...this.running])
    }
  }

  /** A reader's read list: its running attempt's, or its published plan's. */
  private listOf(caches: CompilerCaches, ks: string): ReadonlyArray<Read> {
    const key = this.keys.get(ks)!
    return (
      this.attempts.get(ks)?.list() ??
      planCacheFor(caches, key.env).get(key)?.plan.dependencies ??
      []
    )
  }

  /**
   * Reader `key` goes: its published plan's rows and that plan, its
   * running attempt's rows (the attempt loses them).
   */
  private drop(caches: CompilerCaches, ks: string, key: PlanKey): void {
    const cache = planCacheFor(caches, key.env)
    const plan = cache.get(key)
    if (plan) {
      this.dropList(ks, plan.plan.dependencies)
      cache.delete(key)
    }
    const list = this.attempts.get(ks)
    if (list) {
      this.attempts.delete(ks)
      for (const [id, part] of list.noted) {
        this.unrow(ks, id, part)
      }
    }
    this.keys.delete(ks)
  }

  private unrow(ks: string, id: string, part: Part): void {
    const all = this.byId.get(id)
    if (all?.get(part)?.delete(ks) && all.get(part)!.size === 0) {
      all.delete(part)
      if (all.size === 0) {
        this.byId.delete(id)
        const path = pathOfId(id)
        const ids = this.byPath.get(path)!
        ids.delete(id)
        if (ids.size === 0) {
          this.byPath.delete(path)
        }
      }
    }
  }

  private dropList(ks: string, list: ReadonlyArray<Read>): void {
    const unrow = (id: string, part: Part) => this.unrow(ks, id, part)
    for (const fp of list) {
      if (fp.kind === 'route-registry') {
        unrow(ROUTE_REGISTRY, `entry:${fp.path}`)
      } else if (fp.kind === 'resolution') {
        unrow(resolutionRow(fp.resolved), 'resolution')
      } else {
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

  /** Evicts the readers (`drop`); gives their keys. */
  private evict(
    caches: CompilerCaches,
    readers: Iterable<string>,
  ): Array<PlanKey> {
    const out: Array<PlanKey> = []
    for (const ks of readers) {
      // (one gone meanwhile, while the event read: `changed`)
      const key = this.keys.get(ks)
      if (key) {
        this.drop(caches, ks, key)
        out.push(key)
      }
    }
    if (out.length > 0) {
      this.epoch++
    }
    return out
  }

  /** Evicts the readers (`evict`) and queues their keys for their environments' hooks. */
  private evictQueued(caches: CompilerCaches, readers: Iterable<string>): void {
    for (const key of this.evict(caches, readers)) {
      let keys = this.pending.get(key.env)
      if (!keys) {
        keys = new Map()
        this.pending.set(key.env, keys)
      }
      keys.set(planKeyString(key), key)
    }
  }

  /** The keys of environment `env` evicted by file events and virtual updates since its last `take`. */
  take(env: string): Array<PlanKey> {
    const keys = this.pending.get(env)
    this.pending.delete(env)
    return keys ? [...keys.values()] : []
  }

  /** The readers of every part of the modules at `path`. */
  private readersAt(path: string): Set<string> {
    const out = new Set<string>()
    for (const id of this.byPath.get(path) ?? []) {
      for (const readers of this.byId.get(id)!.values()) {
        for (const ks of readers) {
          out.add(ks)
        }
      }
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
    const lists = new Map<string, ReadonlyArray<Read>>()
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
   * the resolver of each environment): the comparison runs once, and
   * queues the readers it evicted for their environments (`take`).
   */
  event(
    caches: CompilerCaches,
    event: string,
    change: FileChange,
    env: string,
    hosts: (env: string) => HostServices,
    read?: () => Promise<string | null>,
  ): Promise<void> {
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
    change: FileChange,
    env: string,
    hosts: (env: string) => HostServices,
    read: (() => Promise<string | null>) | undefined,
  ): Promise<void> {
    const path = change.path
    // (every file event may move a resolution: one in flight across it has
    // no row yet)
    this.epoch++
    if (change.kind === 'unlink') {
      // its own rows go, then its plans: only a compile of a key's latest
      // text publishes, and a removed file has none (`removed`)
      for (const cache of caches.plans.values()) {
        for (const key of cache.keysAt(path)) {
          this.drop(caches, planKeyString(key), key)
          cache.removed(key)
        }
      }
      caches.rawFacts.forget(path)
      caches.removed?.(path)
      this.evictQueued(caches, this.readersAt(path))
    } else {
      // (every read from now on reads the file as it is, or the event's text)
      caches.rawFacts.markStale(
        path,
        this.byPath.has(path) ? read?.() : undefined,
      )
      const stale = new Set<string>()
      for (const id of [...(this.byPath.get(path) ?? [])]) {
        for (const ks of await this.changed(caches, id, (part) =>
          partKey(caches, id, part, env),
        )) {
          stale.add(ks)
        }
      }
      this.evictQueued(caches, stale)
    }
    // the resolutions the event may move, of the readers of the rows
    // it may move, asked again in one pass
    const check = new ReadCheck(caches, hosts)
    const asks = resolutionAsks(change, check)
    const readers = new Set<string>()
    const add = (row: string) => {
      for (const ks of this.byId.get(row)?.get('resolution') ?? []) {
        readers.add(ks)
      }
    }
    add(FAILED_ROW)
    if (
      change.kind === 'change' &&
      (path.endsWith('/package.json') || RESOLVER_CONFIG.test(path))
    ) {
      add(EXTERNAL_ROW)
    }
    // (every file the event may move is under its directory)
    const moves = fileMoves(change)
    const under = FOUND_ROW + path.slice(0, path.lastIndexOf('/') + 1)
    for (const row of this.byId.keys()) {
      if (row.startsWith(under) && moves(row.slice(FOUND_ROW.length))) {
        add(row)
      }
    }
    const moved: Array<Promise<void>> = []
    for (const ks of readers) {
      const key = this.keys.get(ks)!
      const cache = planCacheFor(caches, key.env)
      const plan = cache.get(key)
      const list = this.listOf(caches, ks)
      const answer = check.moved(key.env, list, asks(list))
      if (answer === false) {
        continue
      }
      // (still the reader's plan: what replaced it read the files as they are)
      const evict = (m: boolean) => {
        if (m && cache.get(key) === plan) {
          this.evictQueued(caches, [ks])
        }
      }
      if (answer === true) {
        evict(true)
      } else {
        moved.push(answer.then(evict))
      }
    }
    await Promise.all(moved)
  }

  /**
   * Virtual modules that changed, by path (their text is a plugin's
   * `load`): their readers go, unasked, queued for their environments'
   * hooks (`take`).
   */
  virtualChanged(caches: CompilerCaches, paths: Iterable<string>): void {
    const stale = new Set<string>()
    for (const path of paths) {
      caches.rawFacts.markStale(path)
      for (const ks of this.readersAt(path)) {
        stale.add(ks)
      }
    }
    this.evictQueued(caches, stale)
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
    // (each reader's entries in one pass over its read list: one reader
    // may have read every route's)
    const digests = new Map<string, Map<string, string | null>>()
    for (const [part, readers] of this.byId.get(ROUTE_REGISTRY) ?? []) {
      // (a row's readers are never empty: its last reader's drop deletes it)
      const first = readers.values().next().value!
      let read = digests.get(first)
      if (!read) {
        read = new Map()
        for (const fp of this.listOf(caches, first)) {
          if (fp.kind === 'route-registry') {
            read.set(fp.path, fp.digest)
          }
        }
        digests.set(first, read)
      }
      // (undefined: not read)
      if (read.get(part.slice(6)) !== routes.digestFor(part.slice(6))) {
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

/**
 * The resolutions of a read list a file event may move, as entries
 * to ask again: failed ones (any event of a file: one may hide a creation),
 * ones that found the file when it was added or removed, ones a new file of
 * their name may take (an add, or a change: a removal and a re-creation
 * reported as one; every resolution of a list with one under a
 * `package.json`'s directory, whose `imports` and `exports` decide more than
 * the files beside it), and externals once a resolver's config changed.
 */
function resolutionAsks(
  change: FileChange,
  check: ReadCheck,
): (list: ReadonlyArray<Read>) => (r: Read) => boolean {
  const { path, kind } = change
  const manifestAt = path.endsWith('/package.json')
  const resolverConfig =
    kind === 'change' && (manifestAt || RESOLVER_CONFIG.test(path))
  const moves = fileMoves(change)
  const found = (r: Read): boolean => {
    const file = r.kind === 'resolution' ? check.fileOf(r) : null
    return file !== null && moves(file)
  }
  const own = (r: Read): boolean =>
    r.kind === 'resolution' &&
    (r.resolved === null
      ? isFailed(r)
      : r.resolved === EXTERNAL_RESOLUTION
        ? resolverConfig
        : found(r))
  if (!manifestAt) {
    return () => own
  }
  const all = (r: Read) => r.kind === 'resolution'
  return (list) => (list.some(found) ? all : own)
}

/**
 * Whether a file event may move a resolution that found `file`: the file
 * itself when it was added or removed, or a file a new one may take.
 */
function fileMoves(change: FileChange): (file: string) => boolean {
  const { path, kind } = change
  const taken =
    kind !== 'unlink' || path.endsWith('/package.json')
      ? shadowedBy(path)
      : null
  return (file) =>
    file === path ? kind !== 'change' : taken !== null && taken(file)
}

/**
 * Whether a file created at `added` may take a resolution that found
 * `found`: a file of its directory and first name segment (`x.ts` beside
 * `x.web.ts`), any file under a directory of a name it completes (`x.ts` or
 * `x.v2.ts` beside `x/index.ts` or `x.v2/index.ts`), or any file under a
 * `package.json`'s directory.
 */
function shadowedBy(added: string): (found: string) => boolean {
  const slash = added.lastIndexOf('/')
  const dir = added.slice(0, slash)
  const base = added.slice(slash + 1)
  const dirs: Array<string> = []
  if (base === 'package.json') {
    dirs.push(`${dir}/`)
  } else {
    for (let dot = base.indexOf('.'); ; dot = base.indexOf('.', dot + 1)) {
      dirs.push(`${dir}/${dot < 0 ? base : base.slice(0, dot)}/`)
      if (dot < 0) {
        break
      }
    }
  }
  const stem = base === 'package.json' ? null : `${dir}/${base.split('.')[0]}`
  return (found) => {
    if (dirs.some((d) => found.startsWith(d))) {
      return true
    }
    const at = found.lastIndexOf('/')
    const dot = found.indexOf('.', at + 1)
    return stem !== null && dot >= 0 && found.slice(0, dot) === stem
  }
}

/** The path a reader's modules are at. */
export function readerPath(key: PlanKey): string {
  return pathOfId(key.canonicalId)
}
