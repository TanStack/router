/**
 * The plan memo and what a plan read (README.md, "Caches and freshness"):
 * `PlanCache`, one plan per key at its latest text, never validated; the
 * read list a compile builds (`ReadList`); and `ReadCheck`, a pass that asks
 * entries of read lists again. Only plain data is retained.
 */
import { pathOfId, planKeyString } from './identity'
import { exportKeyOf } from './summary'
import { namesKey, shapeKey } from './facts'
import { isAnalyzableSpecifier, readSourceFor } from './host'
import { count } from './stats'
import type { OutputId } from './rewrite'
import type { PlanKey } from './identity'
import type { EmitPlan } from './plan'
import type { RawFacts, TargetFacts } from './facts'
import type { Diagnostic } from './diagnostics'
import type { CompilerCaches, HostServices } from './host'
import type { Part } from './readers'

/** What a compile read of one file: the key of each part it read (README.md, "Values and summaries"). */
export interface PartsRead {
  /** Its marker (null: none). Absent: not read. */
  marker?: TargetFacts['marker']
  /** Whether it has a summary. */
  readable?: boolean
  /** `shapeKey`. */
  shape?: string
  /** `namesKey`. */
  names?: string
  /**
   * The entries read, by name, with `keys` in the same order: each name's
   * `exportKeyOf` answer (null: no such export); `keys` is null when the
   * file has none of them (a star target a lookup passed through).
   */
  entries?: ReadonlyArray<string>
  keys?: ReadonlyArray<string | null> | null
}

/** An entry of a read list: an answer a compile was given. */
export type Read =
  /** The parts a plan read of one file, one entry however many it read. */
  | ({ kind: 'parts'; canonicalId: string } & PartsRead)
  | { kind: 'route-registry'; path: string; digest: string | null }
  | {
      kind: 'resolution'
      env: string
      importer: string
      specifier: string
      /** The target's canonical id; `EXTERNAL_RESOLUTION`: external; null: unresolved. */
      resolved: string | null
      /** What the host's resolver looked at (`HostServices.resolve`), kept for the host: the core never reads it. */
      seen?: unknown
    }

/** The path an entry is about (null: none, an external or failed resolution). */
export function readPath(r: Read): string | null {
  switch (r.kind) {
    case 'parts':
      return pathOfId(r.canonicalId)
    case 'route-registry':
      return r.path
    case 'resolution':
      return r.resolved === null || r.resolved === EXTERNAL_RESOLUTION
        ? null
        : pathOfId(r.resolved)
  }
}

/**
 * The `resolved` of a resolution the resolver answered `external`: an
 * answer like a found file (nothing readable behind it), which no file
 * appearing or disappearing replaces.
 */
export const EXTERNAL_RESOLUTION = '\u0000external'

/** The route registry as a file of a Vite dev server's reader map: its parts are its entries by path. */
export const ROUTE_REGISTRY = '\u0000tanstack-route-registry'

/**
 * What a plan's compile read: its key and read list, a webpack-family
 * host's record of each module of the plan (`ModuleRecords`).
 */
export interface PlanReads {
  key: PlanKey
  dependencies: ReadonlyArray<Read>
}

/** Where an entry is asked again: a file's raw facts as `RawFactsCache` answers them, the registry, the environment's resolver. */
export interface ReadSource {
  facts: (canonicalId: string) => Promise<RawFacts>
  target: (canonicalId: string) => Promise<RawFacts>
  marker: (canonicalId: string) => Promise<TargetFacts['marker']>
  routeRegistryDigest: (path: string) => string | null
  /** Resolves through the environment's own resolver (the source is per environment: aliases and conditions differ). */
  resolution: (importer: string, specifier: string) => Promise<string | null>
}

/** Whether an entry gives the answer it recorded, asked again. */
export async function readCurrent(r: Read, src: ReadSource): Promise<boolean> {
  switch (r.kind) {
    case 'parts':
      return partsCurrent(r, src)
    case 'route-registry':
      return src.routeRegistryDigest(r.path) === r.digest
    case 'resolution':
      return (await src.resolution(r.importer, r.specifier)) === r.resolved
  }
}

/** Whether every part a plan read of a file has the key it read. */
async function partsCurrent(
  r: Extract<Read, { kind: 'parts' }>,
  src: ReadSource,
): Promise<boolean> {
  const id = r.canonicalId
  if (r.marker !== undefined && (await src.marker(id)) !== r.marker) {
    return false
  }
  if (r.readable !== undefined || r.entries !== undefined) {
    const { summary } = await src.facts(id)
    if (r.readable !== undefined && (summary !== null) !== r.readable) {
      return false
    }
    // (an entry of a file without a summary reads as none: `readable` tells)
    const entries = r.entries
    if (
      entries !== undefined &&
      summary !== null &&
      !entries.every(
        (n, i) => exportKeyOf(summary, n) === (r.keys?.[i] ?? null),
      )
    ) {
      return false
    }
  }
  if (r.shape !== undefined || r.names !== undefined) {
    const { targetFacts } = await src.target(id)
    if (
      (r.shape !== undefined && shapeKey(targetFacts) !== r.shape) ||
      (r.names !== undefined && namesKey(targetFacts) !== r.names)
    ) {
      return false
    }
  }
  return true
}

/** The file an entry is about; null: none (a known package is none, nor an external or a failed resolution). */
export function fileOfRead(caches: CompilerCaches, r: Read): string | null {
  const path = readPath(r)
  const id =
    r.kind === 'parts'
      ? r.canonicalId
      : r.kind === 'resolution'
        ? r.resolved
        : null
  return path === null || (id !== null && caches.rawFacts.isKnownSpecifier(id))
    ? null
    : path
}

/** Whether an entry is a failed resolution of a specifier the analysis resolves (a builtin's never is). */
export function isFailed(
  r: Read,
): r is Read & { kind: 'resolution'; resolved: null } {
  return (
    r.kind === 'resolution' &&
    r.resolved === null &&
    isAnalyzableSpecifier(r.specifier)
  )
}

/**
 * One pass asking entries of read lists again (README.md, "Caches and
 * freshness"): the webpack family's check, and a Vite dev server's
 * resolutions after a file event. A
 * list holds another answer when an entry it is asked about gives another;
 * each failed resolution is asked once per pass, whatever lists hold it. An
 * entry that cannot be asked counts as another answer: its module compiles
 * again, and the error comes back from that compile.
 */
export class ReadCheck {
  private readonly failed = new Map<string, Promise<boolean>>()

  constructor(
    private readonly caches: CompilerCaches,
    /** The host services of an environment's compiles: its entries are asked with them. */
    private readonly services: (env: string) => HostServices,
    /**
     * Whether a resolution that found a file still gives that answer,
     * asked without the resolver (webpack family: the file is still that
     * file). Without it, the resolver is asked.
     */
    private readonly found?: (r: Read & { kind: 'resolution' }) => boolean,
  ) {}

  /** The file an entry is about (`fileOfRead`). */
  fileOf(r: Read): string | null {
    return fileOfRead(this.caches, r)
  }

  /** Whether read list `list` of environment `env` holds another answer now for an entry `asks` takes. */
  moved(
    env: string,
    list: ReadonlyArray<Read>,
    asks: (r: Read) => boolean,
  ): boolean | Promise<boolean> {
    const pending: Array<Promise<boolean>> = []
    let src: ReadSource | undefined
    for (const r of list) {
      if (!asks(r)) {
        continue
      }
      if (r.kind === 'resolution' && r.resolved !== null && this.found) {
        if (!this.found(r)) {
          return true
        }
        continue
      }
      src ??= readSourceFor(this.caches, this.services(env), env)
      const ask = (source: ReadSource) =>
        readCurrent(r, source).catch(() => false)
      if (!isFailed(r)) {
        pending.push(ask(src))
        continue
      }
      const pair = `${env}\0${r.importer}\0${r.specifier}`
      let now = this.failed.get(pair)
      if (!now) {
        now = ask(src)
        this.failed.set(pair, now)
      }
      pending.push(now)
    }
    return pending.length === 0
      ? false
      : Promise.all(pending).then((oks) => oks.includes(false))
  }
}

/**
 * The read list a compile builds as it reads (README.md, "Values and
 * summaries"): an answer is recorded once, the first read's, and what was
 * read of a file is one `parts` entry.
 */
export class ReadList {
  private readonly entries: Array<Read> = []
  private readonly byId = new Set<string>()
  /** What the compile read of each file: the key of each part, the first read's. */
  private readonly parts = new Map<string, PartReads>()

  /** A Vite dev server's reader map: notes a row before each read, while the compile owns its key's rows. */
  reads: ((id: string, part: Part) => void) | undefined
  /** The rows noted, answered or not: the list owns each from its note (`ReaderMap.end`). */
  readonly noted: Array<[id: string, part: Part]> = []

  /** Notes the row of a read before the read (`reads`). */
  note(id: string, part: Part): void {
    if (this.reads) {
      this.reads(id, part)
      this.noted.push([id, part])
    }
  }

  /** A resolution or a registry entry (`id`: one per answer). */
  record(id: string, r: Read): void {
    if (this.byId.has(id)) {
      return
    }
    if (r.kind === 'route-registry') {
      this.note(ROUTE_REGISTRY, `entry:${r.path}`)
    }
    this.byId.add(id)
    this.entries.push(r)
  }

  /** A read of one part of a file, with its key. */
  recordPart<TPart extends 'marker' | 'readable' | 'shape' | 'names'>(
    canonicalId: string,
    part: TPart,
    key: Exclude<PartsRead[TPart], undefined>,
  ): void {
    const reads: Record<string, unknown> = this.readsOf(canonicalId)
    if (reads[part] === undefined) {
      reads[part] = key
    }
  }

  /** A lookup read the entry `name` of a file (`key`: its `exportKeyOf` answer, null when it has none). */
  recordEntry(canonicalId: string, name: string, key: string | null): void {
    const keys = (this.readsOf(canonicalId).keys ??= new Map())
    if (!keys.has(name)) {
      keys.set(name, key)
    }
  }

  private readsOf(canonicalId: string): PartReads {
    let reads = this.parts.get(canonicalId)
    if (!reads) {
      reads = { keys: undefined }
      this.parts.set(canonicalId, reads)
    }
    return reads
  }

  /**
   * Every answer recorded, as a plan keeps it. Entry names are sorted, so
   * the star targets a lookup visited for the same names share one list.
   */
  list(): Array<Read> {
    const out = [...this.entries]
    const lists =
      this.parts.size > 1 ? new Map<string, ReadonlyArray<string>>() : null
    for (const [canonicalId, reads] of this.parts) {
      const r: Extract<Read, { kind: 'parts' }> = {
        kind: 'parts',
        canonicalId,
      }
      if (reads.marker !== undefined) {
        r.marker = reads.marker
      }
      if (reads.readable !== undefined) {
        r.readable = reads.readable
      }
      if (reads.shape !== undefined) {
        r.shape = reads.shape
      }
      if (reads.names !== undefined) {
        r.names = reads.names
      }
      const keys = reads.keys
      if (keys) {
        let names: ReadonlyArray<string> = [...keys.keys()].sort()
        if (lists) {
          const listId = JSON.stringify(names)
          const shared = lists.get(listId)
          if (shared) {
            names = shared
          } else {
            lists.set(listId, names)
          }
        }
        // (sized once: a pushed array keeps room it does not use)
        const read = names.map((n) => keys.get(n) ?? null)
        r.entries = names
        r.keys = read.some((k) => k !== null) ? read : null
      }
      out.push(r)
    }
    return out
  }
}

/** An entry's key as the reader map compares it (null: no such export, or no summary). */
export function entryKey(key: string | null): string {
  return key ?? '\0none'
}

type PartReads = Omit<PartsRead, 'entries' | 'keys'> & {
  keys: Map<string, string | null> | undefined
}

export interface CacheEntry {
  key: PlanKey
  revision: string
  plan: EmitPlan
  /** The output whose request compiled it, and when that compile started (`Date.now()`): see `textDiffers`. */
  compiledFor: OutputId
  compiledAt: number
}

/**
 * What compiling a key at one revision settled on: every request of that
 * revision emits its own output from it.
 */
export type Settled =
  | { kind: 'untouched' }
  | { kind: 'parse-error'; diagnostics: Array<Diagnostic> }
  /** (unpublished when a newer text, a removal or a later attempt came meanwhile: it answers its own requests) */
  | { kind: 'plan'; entry: CacheEntry }

/** The compile of a key at one revision, from its start until it settled. */
export interface InFlight {
  revision: string
  settled: Promise<Settled>
}

/**
 * What the cache keeps of one key while it is live: from a request's
 * arrival until the key has no plan and no request in progress (then it is
 * retired, and the next request starts over).
 */
interface PlanRecord {
  key: PlanKey
  /** The path of the key's canonical id (`PlanCache.keysAt`). */
  path: string
  /**
   * The key's latest known text: its last request's (none after its file's
   * removal: `PlanCache.removed`). Only a compile of it publishes.
   */
  latest: string | undefined
  /** Requests in progress (two quick saves overlap). */
  active: number
  /** The published plan. */
  entry: CacheEntry | null
  /** The compile in flight: requests at its revision wait for it instead of compiling again. */
  flight: InFlight | null
}

/**
 * The plan memo of an environment: one plan per (canonical id, config) at
 * its latest text, shared by the module's own and derived requests and
 * never validated. A host drops what an event made stale (a Vite dev
 * server's reader map, the webpack family's check, a watch rebuild).
 * Indexed by path, so a path's keys are found without a scan.
 */
export class PlanCache {
  private readonly records = new Map<string, PlanRecord>()
  /** Path → its live keys' records. */
  private readonly byPath = new Map<string, Map<string, PlanRecord>>()

  constructor(readonly env: string) {}

  /** The key's record, created live. */
  private recordOf(key: PlanKey): PlanRecord {
    const ks = planKeyString(key)
    let r = this.records.get(ks)
    if (!r) {
      const path = pathOfId(key.canonicalId)
      r = {
        key,
        path,
        latest: undefined,
        active: 0,
        entry: null,
        flight: null,
      }
      this.records.set(ks, r)
      let keys = this.byPath.get(path)
      if (!keys) {
        keys = new Map()
        this.byPath.set(path, keys)
      }
      keys.set(ks, r)
    }
    return r
  }

  /** Retires a record that holds nothing (`PlanRecord`). */
  private retire(ks: string, r: PlanRecord): void {
    if (r.entry || r.active > 0) {
      return
    }
    this.records.delete(ks)
    const keys = this.byPath.get(r.path)
    if (keys) {
      keys.delete(ks)
      if (keys.size === 0) {
        this.byPath.delete(r.path)
      }
    }
  }

  /** Whether the core holds anything of `key`: a request in progress or a published plan. */
  live(key: PlanKey): boolean {
    return this.records.has(planKeyString(key))
  }

  latestRevision(key: PlanKey): string | undefined {
    return this.records.get(planKeyString(key))?.latest
  }

  /**
   * A request of `key` arrives with the text at `revision`, once: its
   * revision becomes the key's latest, and the key stays live until `end`.
   * Noted again later (after a wait), an older text would take back the
   * latest revision from a newer one that arrived meanwhile, and its
   * compile would publish over the newer plan.
   */
  begin(key: PlanKey, revision: string): void {
    const r = this.recordOf(key)
    r.active++
    r.latest = revision
  }

  /**
   * The key's file is gone: its plan goes, and no compile publishes until a
   * request notes its text (`begin`).
   */
  removed(key: PlanKey): void {
    const r = this.records.get(planKeyString(key))
    if (r) {
      r.latest = undefined
      this.delete(key)
    }
  }

  /** A request of `key` ended (its compile published or not). */
  end(key: PlanKey): void {
    const ks = planKeyString(key)
    const r = this.records.get(ks)
    if (!r) {
      return
    }
    r.active = Math.max(0, r.active - 1)
    this.retire(ks, r)
  }

  /** The compile in flight of `key` (null: none). */
  flight(key: PlanKey): InFlight | null {
    return this.records.get(planKeyString(key))?.flight ?? null
  }

  /** A compile of `key` is in flight (its `settle` began: the key is live). */
  fly(key: PlanKey, flight: InFlight): void {
    this.recordOf(key).flight = flight
  }

  /** The compile in flight `flight` of `key` settled (a newer one may have replaced it). */
  land(key: PlanKey, flight: InFlight): void {
    const r = this.records.get(planKeyString(key))
    if (r?.flight === flight) {
      r.flight = null
    }
  }

  /** The plan of `key` at `revision` (null: none). */
  lookup(key: PlanKey, revision: string): CacheEntry | null {
    const e = this.records.get(planKeyString(key))?.entry
    return e && e.revision === revision ? e : null
  }

  get(key: PlanKey): CacheEntry | null {
    return this.records.get(planKeyString(key))?.entry ?? null
  }

  /** Publishes; refuses a plan of a text that is not the key's latest (a newer request, the file removed). */
  set(entry: CacheEntry): boolean {
    const r = this.records.get(planKeyString(entry.key))
    if (!r || r.latest !== entry.revision) {
      return false
    }
    r.entry = entry
    count('plans')
    // the compile is no longer in flight once it published: a request of its
    // text from now on is a hit
    r.flight = null
    return true
  }

  /** Evicts a key's published plan. */
  delete(key: PlanKey): void {
    const ks = planKeyString(key)
    const r = this.records.get(ks)
    if (r) {
      r.entry = null
      this.retire(ks, r)
    }
  }

  /** Evicts every published plan (a file event outside a Vite dev server). */
  clear(): void {
    for (const [ks, r] of this.records) {
      r.entry = null
      this.retire(ks, r)
    }
  }

  /** Whether the key holds a published plan that is not of text `revision`. */
  holdsOther(key: PlanKey, revision: string): boolean {
    const entry = this.records.get(planKeyString(key))?.entry
    return !!entry && entry.revision !== revision
  }

  /** The published plans. */
  plans(): Array<CacheEntry> {
    const out: Array<CacheEntry> = []
    for (const r of this.records.values()) {
      if (r.entry) {
        out.push(r.entry)
      }
    }
    return out
  }

  /** Live keys (published, or with a request or compile) whose canonical id lives at `path`. */
  keysAt(path: string): Array<PlanKey> {
    return [...(this.byPath.get(path)?.values() ?? [])].map((r) => r.key)
  }
}
