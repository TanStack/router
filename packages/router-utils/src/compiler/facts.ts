/**
 * `RawFacts`: the one owner of raw module text per canonical id (see
 * README.md, "Caches and freshness"). Serves summaries (raw domain) and J6
 * target facts (marker, export names, imports) from the same
 * read. Keyed by canonical id (not by text), lazily built, invalidated by
 * the watcher through `markStale`.
 *
 * Identity and invalidation contract. An entry holds the facts of one text,
 * and is invalidated by what can change that text:
 * - a file's text, one entry per canonical id for every environment (a file
 *   reads the same for all of them): its file events (the reader map, a
 *   host's `fileChanged`);
 * - a virtual module's text (`isVirtualId`), one entry per environment and
 *   id: each environment's bundler loads the id itself (`loadVirtual`; a
 *   plugin's `load` may answer each environment differently, and a compile
 *   must read its own environment's answer: a summary is of the exact-id
 *   load). No file event names it:
 *   the host's own update of the module does (Vite dev: a hot update
 *   listing the module or a virtual importer of the event's file, through
 *   the reader map's `virtualChanged`), which reaches the entries of every
 *   environment (`byPath`). A Vite watch rebuild tells nothing: it expires
 *   its environment's (`expireVirtual`).
 * A resolution's change is not a fact of this cache: the hosts ask the
 * resolutions concerned again (a file appearing, a file removed).
 *
 * Rule: anything that changes an answer of `RawFactsCache` goes through
 * `markStale`, `forget`, `retain`, `expireVirtual` or `releaseVirtual`.
 * That includes a file a read found missing: its facts are not kept, and the
 * host that saw the miss marks it stale when the file may have appeared. A
 * virtual module's miss is kept, as its text would be (no file event names
 * it).
 */
import { identify, isCommonJsPath } from './identity'
import { parseModule } from './source'
import { DEFAULT_MARKERS, ModuleAnalysis } from './analysis'
import { buildSummary, exportKeysOf, ownString } from './summary'
import { ownEntry } from './strings'
import { EMPTY_RECOGNIZER, isKnownSpecifier } from './values'
import { count, countFromEnv } from './stats'
import type { JsxDialect } from './analysis'
import type { Range } from './header'
import type { ModuleSummary } from './summary'
import type { ParseOptions } from '../parser'
import type { AbstractValue, RecognizerTable } from './values'

export interface TargetFacts {
  exists: boolean
  marker: 'server-only' | 'client-only' | 'conflict' | null
  /** Own export names (`default` included); `export *` targets are in `stars`. */
  exportNames: Array<string>
  /** Specifiers of `export * from` (not followed: consumers resolve them). */
  stars: Array<string>
  /** Specifiers the module evaluates when it is evaluated (non-type imports and re-exports). */
  imports: Array<string>
  /** Literal specifiers of `import()` and `require()` calls: loaded later, by a consumer following the module's whole reach. */
  lazyImports: Array<string>
  /** An ES module (false: CommonJS, script or unparseable — exports unknown). */
  esm: boolean
  /** Its directive prologue holds `'use client'`: where server components render, an import of it is a client reference. */
  useClient: boolean
}

/**
 * The parts of a file a compile reads of it (README.md, "Values and
 * summaries"): its marker, whether it has a summary, its shape, its names
 * and an entry per name. Each part has one key, computed by the same
 * function where a compile reads it and where a check asks it again.
 */
export type Shape = Pick<TargetFacts, 'stars' | 'esm' | 'useClient'>

/** The key of a file's shape: its `export *` list, whether it is an ES module, its `'use client'`. */
export const shapeKey = (t: Shape): string =>
  `${t.esm ? 1 : 0}${t.useClient ? 1 : 0}${JSON.stringify(t.stars)}`

/** The key of a file's own export names (sorted; a name may be any string: `export { x as '' }`). */
export const namesKey = (t: Pick<TargetFacts, 'exportNames'>): string =>
  JSON.stringify(t.exportNames)

export interface RawFacts {
  summary: ModuleSummary | null
  targetFacts: TargetFacts
  /**
   * Built from the text without a parse (`RawFactsOptions.opaque`): no
   * summary, and target facts that are not the module's (`getTarget` parses
   * when a consumer asks for them).
   */
  opaque?: true
}

interface RawFactsOptions {
  /** A file's text, null when it cannot be read (missing, deleted mid-read, any error): it never rejects. */
  readFile: (path: string) => Promise<string | null>
  /**
   * A virtual id's text, loaded by the environment that asks for its facts:
   * it resolved the id, while another environment's bundler may not own it
   * (asking one that runs concurrently, e.g. in `vite build --watch`, fails
   * that build). `null`: the host has no such module (a miss, kept as a
   * text would be). A load that throws is no evidence: read as missing for
   * that read, its entry kept without facts, read again at every ask.
   */
  loadVirtual: (id: string, env: string) => Promise<string | null>
  recognizer?: RecognizerTable
  markerSpecifiers?: Record<string, 'server-only' | 'client-only'>
  /** The JSX dialect every analysis of the session reads (`ModuleAnalysis`'s `jsx`). */
  jsx?: JsxDialect
  /**
   * Whether a module is opaque to the summaries, by its path (a host's
   * pre-bundled dependency). An opaque module gets no summary: it is null
   * (`unknown` to a resolver), its marker is read from the text, and its
   * target facts are parsed only when asked (`getTarget`).
   */
  opaque?: (path: string) => boolean
}

/**
 * A module's text as a read found it: null when the module is missing (a
 * file that does not exist, a virtual module its host has no text for),
 * `undefined` when its host's `loadVirtual` threw: no evidence of either,
 * read as missing for that read; its entry stays without facts, so every
 * read loads it again and an expiry or a change event finds it.
 */
type Text = string | null | undefined

/** Whether a module is virtual: its raw text is the host's `loadVirtual`, not a file's. */
export const isVirtualId = (canonicalId: string): boolean =>
  canonicalId.startsWith('\0') || canonicalId.startsWith('virtual:')

/**
 * How the summaries parse a module (null: not at all): a virtual module
 * without an extension parses as TypeScript without JSX (which reads any
 * JavaScript but JSX), a file without a language is not parsed.
 */
function summaryParse(canonicalId: string): ParseOptions | null {
  const id = identify(canonicalId)
  if (id.lang === null && !isVirtualId(canonicalId)) {
    return null
  }
  return {
    lang: id.lang ?? 'ts',
    path: id.path,
    sourceType: isCommonJsPath(id.path) ? 'commonjs' : undefined,
  }
}

/** The target facts of an opaque module before anyone asks for them: exists, no marker, otherwise unknown. */
const OPAQUE_TARGET: TargetFacts = {
  exists: true,
  marker: null,
  exportNames: [],
  stars: [],
  imports: [],
  lazyImports: [],
  esm: false,
  useClient: false,
}

const MISSING_TARGET: TargetFacts = {
  exists: false,
  marker: null,
  exportNames: [],
  stars: [],
  imports: [],
  lazyImports: [],
  esm: false,
  useClient: false,
}

/** The target facts of a module that does not parse: it exists, nothing else is known (an empty CommonJS file's too). */
const UNREADABLE_TARGET: TargetFacts = {
  exists: true,
  marker: null,
  exportNames: [],
  stars: [],
  imports: [],
  lazyImports: [],
  esm: false,
  useClient: false,
}

/** Whether facts were built from a parse of the module's text (not a missing, unparsed or unreadable module's). */
const isParsed = (f: RawFacts): boolean =>
  f.targetFacts !== MISSING_TARGET &&
  f.targetFacts !== OPAQUE_TARGET &&
  f.targetFacts !== UNREADABLE_TARGET

/**
 * `read` again for a moment while it finds the file empty: an in-place save
 * reported between the truncation and the write (Vite's `readModifiedFile`
 * waits as long).
 */
async function readNonEmpty<T extends Text>(
  read: () => Promise<T>,
): Promise<T | ''> {
  let text: T | '' = ''
  for (let n = 0; n < 10 && text === ''; n++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
    text = await read()
  }
  return text
}

interface FactsEntry {
  /** The module's canonical id (the entry's key is the id and, for a virtual module, the environment: `keyOf`). */
  readonly id: string
  stale: boolean
  facts: RawFacts | null
  pending: Promise<RawFacts> | null
  /** Whether the text since the last `markStale` holds no marker literal (`marker` answered without a parse). */
  markerless: boolean
  /** Whether the last text read was not empty, across `markStale` (`maySave`). */
  held: boolean
  /**
   * The text of the entry's next build: a read in flight, or the text a
   * file event read (`markStale`). `get` and `marker` share it, and the
   * first of them to have it takes it (`takeText`).
   */
  reading: Promise<Text> | null
}

export class RawFactsCache {
  /** Entry key (`keyOf`) → entry. */
  private readonly entries = new Map<string, FactsEntry>()
  /** Path → keys of `entries` at it (`markStale`/`forget` without a scan; every environment's entry of a virtual id). */
  private readonly byPath = new Map<string, Set<string>>()
  /** Moves whenever a fact this cache answers may change: a read across it is not published. */
  private changes = 0

  constructor(private readonly opts: RawFactsOptions) {
    countFromEnv()
  }

  /** Whether `specifier` is a known package of the recognizer: it is never read or resolved: its exports are known by name. */
  isKnownSpecifier(specifier: string): boolean {
    return isKnownSpecifier(this.opts.recognizer ?? EMPTY_RECOGNIZER, specifier)
  }

  /** The marker specifiers every analysis of this session uses (transform and raw reads agree). */
  get markerSpecifiers(): RawFactsOptions['markerSpecifiers'] {
    return this.opts.markerSpecifiers
  }

  /** The JSX dialect every analysis of this session reads. */
  get jsx(): JsxDialect | undefined {
    return this.opts.jsx
  }

  /**
   * Marks the facts at `path` stale. `read`: its text as the host read it
   * for the event (Vite's `read`, which waits out an in-place save's empty
   * moment): the path's text from now on, which the entries' next builds
   * take instead of reading the file again.
   */
  markStale(path: string, read?: Promise<string | null>): void {
    this.changes++
    for (const key of this.byPath.get(path) ?? []) {
      const e = this.entries.get(key)!
      e.stale = true
      // a read in flight may hold the text from before the event: it is not published
      e.pending = null
      e.markerless = false
      e.reading = read ?? null
    }
  }

  /**
   * Forgets the facts of a deleted file: entries are kept for files that
   * exist only (a missing file's facts are not stored either), so the cache
   * is bounded by the live files, not by every file a session saw.
   */
  forget(path: string): void {
    this.changes++
    for (const key of [...(this.byPath.get(path) ?? [])]) {
      // a read in flight is not published
      const e = this.entries.get(key)!
      e.pending = null
      e.reading = null
      this.deleteEntry(key)
    }
  }

  /**
   * The key of a module's entry: its canonical id, and the environment for
   * a virtual module (each environment loads its own text: see the
   * contract above).
   */
  private keyOf(canonicalId: string, env: string): string {
    return isVirtualId(canonicalId) ? `${env}\u0000${canonicalId}` : canonicalId
  }

  private setEntry(key: string, e: FactsEntry): void {
    if (!this.entries.has(key)) {
      const path = identify(e.id).path
      let keys = this.byPath.get(path)
      if (!keys) {
        keys = new Set()
        this.byPath.set(path, keys)
      }
      keys.add(key)
    }
    this.entries.set(key, e)
  }

  private deleteEntry(key: string): void {
    const e = this.entries.get(key)
    if (!e) {
      return
    }
    this.entries.delete(key)
    const path = identify(e.id).path
    const keys = this.byPath.get(path)
    if (keys) {
      keys.delete(key)
      if (keys.size === 0) {
        this.byPath.delete(path)
      }
    }
  }

  /**
   * Keeps the entries `keep` accepts. For hosts whose watcher reports a
   * deleted file only while something depends on it (Rspack): the entries
   * of files no compilation depends on any more are dropped.
   */
  retain(keep: (canonicalId: string) => boolean): void {
    for (const [key, e] of this.entries) {
      if (!keep(e.id)) {
        this.changes++
        e.pending = null
        e.reading = null
        this.deleteEntry(key)
      }
    }
  }

  /**
   * Marks the virtual modules environment `env` read stale (the host's
   * `expireVirtual`); returns their paths.
   */
  expireVirtual(env: string): Set<string> {
    const paths = new Set<string>()
    for (const [key, e] of this.entries) {
      if (key.startsWith(`${env}\u0000`)) {
        this.changes++
        e.stale = true
        e.pending = null
        e.markerless = false
        e.reading = null
        paths.add(identify(e.id).path)
      }
    }
    return paths
  }

  /** Drops the virtual modules environment `env` read (no other environment reads them: `keyOf`). */
  releaseVirtual(env: string): void {
    for (const [key, e] of this.entries) {
      if (key.startsWith(`${env}\u0000`)) {
        this.changes++
        e.pending = null
        e.reading = null
        this.deleteEntry(key)
      }
    }
  }

  /** The facts of a module, read (on a miss) for environment `env`. */
  get(canonicalId: string, env: string): Promise<RawFacts> {
    return this.factsOf(canonicalId, env, null)
  }

  /** `get`; `taken`: the entry's text a reader already took (`takeText`), built from on a miss. */
  private async factsOf(
    canonicalId: string,
    env: string,
    taken: Promise<Text> | null,
  ): Promise<RawFacts> {
    const key = this.keyOf(canonicalId, env)
    let e = this.entries.get(key)
    if (e && e.facts && !e.stale) {
      count('factsHits')
      return e.facts
    }
    if (this.isKnownSpecifier(canonicalId)) {
      const facts = this.knownFacts(canonicalId)
      this.setEntry(key, this.entryOf(canonicalId, facts))
      return facts
    }
    if (e?.pending) {
      return e.pending
    }
    if (!e) {
      e = this.entryOf(canonicalId, null)
      this.setEntry(key, e)
    }
    const entry = e
    const holder: { p: Promise<RawFacts> | null } = { p: null }
    holder.p = (async () => {
      const prior = entry.facts
      const text = await this.readSaved(
        canonicalId,
        env,
        entry,
        taken ?? this.takeText(entry, canonicalId, env),
      )
      const built = this.build(canonicalId, text ?? null)
      // A file that stops parsing (saved mid-edit) keeps the last facts it
      // parsed to: its importers' decisions stand until it parses again (a
      // changed part would evict their plans and hot-update modules that
      // cannot accept, e.g. a route tree, into a full reload). A file that
      // never parsed is unknown. One that still reads empty after
      // `readSaved`'s retries is empty.
      const facts =
        text != null &&
        built.targetFacts === UNREADABLE_TARGET &&
        prior !== null &&
        isParsed(prior)
          ? prior
          : built
      // a newer read may have superseded this one
      if (entry.pending === holder.p) {
        // (a load that threw is no fact: the entry stays, without facts, so
        // that every read loads it again and an expiry or a change event of
        // the module finds it)
        entry.facts = text === undefined ? null : facts
        entry.held = !!text
        entry.stale = false
        entry.pending = null
        if (
          text === null &&
          !isVirtualId(canonicalId) &&
          this.entries.get(key) === entry
        ) {
          // a missing file's facts are not kept (`forget`): its creation
          // has an event. A virtual module's miss is kept: no file event
          // names it, only its host's update or `expireVirtual` does
          this.deleteEntry(key)
        }
      }
      return facts
    })()
    entry.pending = holder.p
    return holder.p
  }

  private entryOf(canonicalId: string, facts: RawFacts | null): FactsEntry {
    return {
      id: canonicalId,
      stale: false,
      facts,
      pending: null,
      markerless: false,
      held: false,
      reading: null,
    }
  }

  /**
   * The entry's text, the one read path of its readers (`get`, `marker`):
   * a read in flight, or a change event's text (`markStale`), is shared by
   * the readers that ask meanwhile and taken once, here: the next ask reads
   * the module again.
   */
  private async takeText(
    entry: FactsEntry,
    canonicalId: string,
    env: string,
  ): Promise<Text> {
    const reading = (entry.reading ??= this.read(canonicalId, env))
    try {
      return await reading
    } finally {
      if (entry.reading === reading) {
        entry.reading = null
      }
    }
  }

  /**
   * The marker of a target, and nothing else (what every import edge asks of
   * its target): a text without a marker specifier's literal has no
   * marker import, so it is not parsed, unless the module's last
   * facts had a marker (a save that stops parsing keeps them: `factsOf`);
   * any other gets its full facts, the one authority. Served from the
   * entry's facts when they are current.
   */
  async marker(
    canonicalId: string,
    env: string,
  ): Promise<TargetFacts['marker']> {
    const key = this.keyOf(canonicalId, env)
    const e = this.entries.get(key)
    if (e) {
      if (e.facts && !e.stale) {
        return e.facts.targetFacts.marker
      }
      // (`markerless` and a build in flight are of the text since the last `markStale`)
      if (e.markerless) {
        return null
      }
      if (e.pending) {
        return (await e.pending).targetFacts.marker
      }
    }
    if (this.isKnownSpecifier(canonicalId)) {
      return null
    }
    const entry = e ?? this.entryOf(canonicalId, null)
    if (!e) {
      this.setEntry(key, entry)
    }
    // (an event meanwhile supersedes what this read concludes)
    const changes = this.changes
    const taken = this.takeText(entry, canonicalId, env)
    const text = await taken
    // (an empty read of a file that held a module goes to `get`, which
    // reads it again for a moment: `readSaved`. A file event checks the
    // importers' markers at once, maybe while an in-place save has the
    // file empty)
    if (
      text != null &&
      (this.mayHaveMarker(text) ||
        (entry.facts !== null && entry.facts.targetFacts.marker !== null) ||
        (text === '' && this.maySave(canonicalId, entry)))
    ) {
      // (the facts are built from the text taken here, one read, unless an
      // event landed meanwhile: that text may be from before it, and the
      // facts take the text current now)
      return (
        await this.factsOf(
          canonicalId,
          env,
          this.changes === changes ? taken : null,
        )
      ).targetFacts.marker
    }
    if (this.changes === changes) {
      if (text !== undefined && (text !== null || isVirtualId(canonicalId))) {
        // (a virtual module's miss is kept as its text would be: no file
        // event names it, only its host's update or `expireVirtual`. A load
        // that threw is no evidence: its entry stays, not markerless)
        entry.markerless = true
        entry.held = !!text
      } else if (
        text === null &&
        !isVirtualId(canonicalId) &&
        !entry.facts &&
        this.entries.get(key) === entry
      ) {
        // a missing file is not kept (`forget`); a load that threw keeps
        // its entry, not markerless: read again at the next ask
        this.deleteEntry(key)
      }
    }
    return null
  }

  /** Whether a text can hold a marker import: it contains a marker specifier's literal. */
  private mayHaveMarker(text: string): boolean {
    for (const spec of Object.keys(
      this.opts.markerSpecifiers ?? DEFAULT_MARKERS,
    )) {
      if (text.includes(spec)) {
        return true
      }
    }
    return false
  }

  /** The facts J6 target facts are taken from: `get`'s, parsed in full for an opaque module. */
  getTarget(canonicalId: string, env: string): Promise<RawFacts> {
    return this.targetOf(canonicalId, env, null)
  }

  /** `getTarget`; `taken`: as `factsOf`'s. */
  private async targetOf(
    canonicalId: string,
    env: string,
    taken: Promise<Text> | null,
  ): Promise<RawFacts> {
    const facts = await this.factsOf(canonicalId, env, taken)
    if (!facts.opaque) {
      return facts
    }
    // an opaque module's target facts are asked for (a mock of it): parsed
    // now, once. Its summary stays null (`build`): the module is opaque to
    // the summaries whether or not a mock asked about it, so its `readable`
    // part stays the same and nothing is evicted by the question
    const key = this.keyOf(canonicalId, env)
    const e = this.entries.get(key)
    const text = await (taken ?? this.read(canonicalId, env))
    const full = this.build(canonicalId, text ?? null, true)
    if (e && this.entries.get(key) === e && e.facts === facts) {
      e.facts = full
    }
    return full
  }

  /** The synthetic facts of a known package specifier: its factory exports, side-effect free. */
  private knownFacts(specifier: string): RawFacts {
    const table = this.opts.recognizer ?? EMPTY_RECOGNIZER
    const exportFacts: ModuleSummary['exports'] = Object.create(null)
    for (const [name, kind] of Object.entries(
      ownEntry(table.factories, specifier) ?? {},
    )) {
      const value: AbstractValue = { t: 'factory', kind }
      exportFacts[name] = { kind: 'local', local: name, value }
    }
    const exportNames = Object.keys(exportFacts).sort()
    const targetFacts: TargetFacts = {
      exists: true,
      marker: null,
      exportNames,
      stars: [],
      imports: [],
      lazyImports: [],
      esm: true,
      useClient: false,
    }
    return {
      summary: {
        exports: exportFacts,
        exportKeyMemo: exportKeysOf(exportFacts),
      },
      targetFacts,
    }
  }

  /**
   * The module's text; '' for a file that is no JavaScript (an asset,
   * `?url`): never read, `build` describes it unanalysed. A virtual
   * module's load that threw is `undefined`: no evidence (`Text`).
   */
  private async read(canonicalId: string, env: string): Promise<Text> {
    if (isVirtualId(canonicalId)) {
      count('factsReads')
      try {
        return await this.opts.loadVirtual(canonicalId, env)
      } catch {
        return undefined
      }
    }
    const id = identify(canonicalId)
    if (id.lang === null) {
      return ''
    }
    count('factsReads')
    return this.opts.readFile(id.path)
  }

  /**
   * `read`, for a file whose last facts were `prior`. An editor that saves
   * in place truncates the file, then writes it, and the watcher may report
   * the change in between, once (chokidar drops another change of a file
   * within a moment of the last one): a file that held a module and reads
   * empty is read again for a moment, until the text is there (as Vite's
   * `readModifiedFile` reads a changed file for its own hot updates). Still
   * empty after that, it is empty (a later write gets an event of its own).
   */
  private async readSaved(
    canonicalId: string,
    env: string,
    entry: FactsEntry,
    first: Promise<Text>,
  ): Promise<Text> {
    const text = await first
    if (text !== '' || !this.maySave(canonicalId, entry)) {
      return text
    }
    return readNonEmpty(() => this.read(canonicalId, env))
  }

  /**
   * Whether an empty read of a module may be its in-place save between the
   * truncation and the write (`readSaved` reads it again for a moment): the
   * last text read of its file was not empty (`held`). A file the compiler
   * does not read (an asset, `?raw`: no language) reads as `''` and never
   * waits.
   */
  private maySave(canonicalId: string, entry: FactsEntry): boolean {
    return (
      !isVirtualId(canonicalId) &&
      identify(canonicalId).lang !== null &&
      entry.held
    )
  }

  /**
   * The facts of a text; `full` parses an opaque module too (its target
   * facts are asked for). An opaque module has no summary, parsed or not.
   */
  private build(
    canonicalId: string,
    text: string | null,
    full = false,
  ): RawFacts {
    if (text === null) {
      return { summary: null, targetFacts: MISSING_TARGET }
    }
    const id = identify(canonicalId)
    const parse = summaryParse(canonicalId)
    const opaque = this.opts.opaque?.(id.path) === true
    if (opaque && !full && !this.mayHaveMarker(text)) {
      return { summary: null, targetFacts: OPAQUE_TARGET, opaque: true }
    }
    // (a module whose analysis cannot be built, e.g. a chain too deep for
    // the value analysis' recursion, is read as one that does not parse:
    // its importer's compile is not its to fail)
    try {
      if (parse !== null) {
        count('factsParses')
      }
      const parsed = parse === null ? null : parseModule(text, parse)
      if (parsed?.ok) {
        const analysis = new ModuleAnalysis(parsed.file, parsed.source, {
          path: id.path,
          markerSpecifiers: this.opts.markerSpecifiers,
          jsx: this.opts.jsx,
        })
        const facts = this.fromAnalysis(analysis)
        return opaque ? { ...facts, summary: null } : facts
      }
    } catch {
      // read below as a module without facts
    }
    return { summary: null, targetFacts: UNREADABLE_TARGET }
  }

  private fromAnalysis(analysis: ModuleAnalysis): RawFacts {
    const summary = buildSummary(
      analysis,
      this.opts.recognizer ?? EMPTY_RECOGNIZER,
    )
    const exportNames = Object.keys(summary.exports).sort()
    // a marker import (`import '@tanstack/react-start/server-only'`) declares
    // the module's environment: it evaluates nothing (`markerOf`, the
    // analysis' reading)
    const ordinary = (e: { specifier: string; specifierRange: Range }) =>
      analysis.markerOf(e.specifier, e.specifierRange) === null
    const evaluated = new Set<string>()
    for (const i of analysis.imports) {
      if (
        !i.typeOnly &&
        (i.bare || i.specifiers.some((s) => !s.typeOnly)) &&
        ordinary(i)
      ) {
        evaluated.add(i.specifier)
      }
    }
    for (const r of analysis.reexports) {
      if (!r.typeOnly && ordinary(r)) {
        evaluated.add(r.specifier)
      }
    }
    const imports = [...evaluated]
    const lazyImports = [
      ...new Set(
        analysis.dynamicEdges.filter(ordinary).map((e) => e.specifier),
      ),
    ]
    const targetFacts: TargetFacts = {
      exists: true,
      marker: analysis.markers,
      exportNames,
      stars: analysis.exports.flatMap((e) =>
        e.kind === 'star' && !e.typeOnly ? [ownString(e.specifier)] : [],
      ),
      imports,
      lazyImports,
      esm: analysis.sourceType === 'module' && !commonJs(analysis),
      useClient: analysis.header.directives.some(
        (d) => d.value === 'use client',
      ),
    }
    return { summary, targetFacts }
  }
}

/**
 * Whether a file parsed as a module is CommonJS: no import or export, and
 * it reads `module` or `exports` (a `.js` file parses as a module).
 */
function commonJs(analysis: ModuleAnalysis): boolean {
  const { file } = analysis
  return (
    !analysis.hasImportOrExport &&
    file.module.importMetas.length === 0 &&
    file.references.some(
      ({ node, binding, isType }) =>
        (node.name === 'module' || node.name === 'exports') &&
        binding === null &&
        !isType,
    )
  )
}
