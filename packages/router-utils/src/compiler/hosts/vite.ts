/** Helpers of the Vite hosts (router and Start). */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { deriveId, identify, plainId } from '../identity'
import { isVirtualId } from '../facts'
import { positionSuffix } from '../diagnostics'
import { readerPath } from '../readers'
import type { DiagnosticPosition } from '../diagnostics'
import type { CompilerCaches, HostServices } from '../host'
import type { PlanKey } from '../identity'

/** A message as a Vite plugin log (`this.warn`, `this.error`). */
interface ViteLog {
  message: string
  id: string
  frame?: string
  loc?: { file: string; line: number; column: number }
}

/**
 * A compile diagnostic as a Vite plugin log, router and Start alike, with
 * one position. In dev, `loc`: Vite maps it through the source maps of the
 * plugins that ran before (to the file as written), frames it and links it
 * in the overlay, printing the column as Rollup's contract has it
 * (0-based, `File: …:3:6`), like every Vite plugin's. A Vite build drops
 * `loc` from warnings and prints the header of an error as given: there the
 * message carries the position, 1-based (`positionSuffix`), with a code frame
 * of `code`. `file` is the module as messages name it (`displayPath`), `id`
 * the module's id, `code` the text the position is in (null when the
 * position was mapped elsewhere, a Vue SFC's: then the message carries it,
 * without a frame, in dev too).
 */
export function viteLog(
  message: string,
  at: DiagnosticPosition | undefined,
  code: string | null,
  file: string,
  id: string,
  dev: boolean,
): ViteLog {
  if (at === undefined) {
    return { message, id }
  }
  if (dev && code !== null) {
    return { message, id, loc: { file: id, line: at.line, column: at.column } }
  }
  const log: ViteLog = { message: `${message}${positionSuffix(file, at)}`, id }
  if (code !== null) {
    log.frame = codeFrame(code, at)
  }
  return log
}

const LINE_TERMINATOR = /\r\n|[\n\r\u2028\u2029]/

/** Two lines either side of the position and a caret under its column, in Vite's own frame layout. */
function codeFrame(code: string, at: DiagnosticPosition): string {
  const lines = code.split(LINE_TERMINATOR)
  const index = at.line - 1
  const first = Math.max(0, index - 2)
  const last = Math.min(lines.length - 1, index + 2)
  // the gutter fits the largest line number, with a space before the bar
  const width = Math.max(String(last + 1).length + 1, 3)
  const out: Array<string> = []
  for (let i = first; i <= last; i++) {
    const n = String(i + 1)
    out.push(`${n.padEnd(width)}|  ${lines[i]}`)
    if (i === index) {
      out.push(`${' '.repeat(width)}|  ${' '.repeat(at.column)}^`)
    }
  }
  return out.join('\n')
}

type SourcemapPathTransform = (source: string, sourcemapPath: string) => string

/**
 * The output options of a Rollup or Rolldown build with a
 * `sourcemapPathTransform` that names a derived output's source by its file
 * (a map's `sources` is the path without the compiler's query): those bundlers name a map's sources by module id
 * (`route.tsx?tsr-split=component`), so every output of one file would be
 * another file to devtools and error trackers. Only the compiler's own query
 * keys go (`identify`, `plainId`); a foreign query stays, and the transform the options
 * already have runs after, once (each plugin's hook composes onto the last).
 * The webpack family names sources by resource path already.
 */
export function withOwnSourcesNamedByFile<
  T extends { sourcemapPathTransform?: SourcemapPathTransform },
>(options: T): T {
  const next = options.sourcemapPathTransform
  return {
    ...options,
    sourcemapPathTransform: (source: string, sourcemapPath: string) => {
      // (an id without a query is its own canonical id)
      const file = source.includes('?')
        ? plainId(identify(source).canonicalId)
        : source
      return next ? next(file, sourcemapPath) : file
    },
  }
}

/**
 * Whether a Vite environment build (its `build` config) is the last one of
 * the logical build, after which `releaseEnvironment` is due: a written
 * bundle outside watch mode. A `write: false` build may be a scan that
 * builds the environment again (an RSC client scan), and a watch build
 * rebuilds it: their plans stay.
 */
export function isFinalBuild(
  build: { write?: boolean; watch?: unknown } | undefined,
): boolean {
  return build !== undefined && build.write !== false && !build.watch
}

/** What the reader map's hooks read of a Vite dev environment's module graph. */
interface ModuleGraphLike<TNode> {
  getModulesByFile: (file: string) => Set<TNode> | undefined
  getModuleById: (id: string) => TNode | undefined
  invalidateModule: (mod: TNode) => void
}

/** What the reader map's hooks read of a Vite dev environment. */
interface ReaderEnvironment<TNode> {
  name: string
  moduleGraph: ModuleGraphLike<TNode>
}

/** A module of a Vite dev environment's graph, as the hooks read it. */
interface GraphNode {
  id: string | null
  importers: ReadonlySet<unknown>
}

/**
 * The modules of environment `environment`'s readers among `keys` (each
 * reader's file, its derived modules with it; a virtual module by id),
 * invalidated with the one-argument form: a non-HMR invalidation, after
 * which Vite drops a transform of the module still in flight (a request
 * started before the event) instead of keeping its result.
 */
function invalidateReaders<TNode>(
  environment: ReaderEnvironment<TNode>,
  keys: Iterable<PlanKey>,
): Array<TNode> {
  const graph = environment.moduleGraph
  const nodes = new Set<TNode>()
  for (const key of keys) {
    if (key.env !== environment.name) {
      continue
    }
    const path = readerPath(key)
    const found = isVirtualId(path)
      ? [graph.getModuleById(key.canonicalId)]
      : (graph.getModulesByFile(path) ?? [])
    for (const node of found) {
      if (node !== undefined && !nodes.has(node)) {
        graph.invalidateModule(node)
        nodes.add(node)
      }
    }
  }
  return [...nodes]
}

/**
 * The `hotUpdate` of a Vite host (router and Start): the file event
 * compared once for every environment (`ReaderMap.event`, with the text
 * Vite read: its `read` waits out an in-place save's empty moment; `hosts`:
 * each environment's resolver, for the resolutions the event may move),
 * and the virtual modules the update names; this environment's readers
 * whose answers changed (`ReaderMap.take`: evicted by this event or one
 * whose hook here has not run yet) are invalidated and handed to Vite with
 * the event's own modules that the file's current plan still produces
 * (`liveModules`). `undefined`: Vite's own update.
 */
export async function readersHotUpdate<
  T extends GraphNode & {
    url: string
    isSelfAccepting?: boolean | undefined
  },
>(
  environment: ReaderEnvironment<T> & {
    transformRequest: (url: string) => Promise<unknown>
  },
  caches: CompilerCaches,
  change: { path: string; kind: 'change' | 'add' | 'unlink' },
  modules: Array<T>,
  event: { timestamp: number; read: () => string | Promise<string> },
  hosts: (env: string) => HostServices,
): Promise<Array<T> | undefined> {
  const readers = caches.readers!
  // (Vite runs each environment's `hotUpdate` of one file event in turn,
  // client first, with one `timestamp`: `monotonicDateNow` in Vite 8.4,
  // unique per event; Vite 6.4's `Date.now()` may repeat within a
  // millisecond, but chokidar's 50 ms change throttle keeps one file's
  // events of one kind apart. A newer event of the file may end the
  // older one's hooks early (Vite 8.4's `isStale`): the environments left
  // take their evicted keys at their next hook)
  await readers.event(
    caches,
    `${change.kind}\0${change.path}\0${event.timestamp}`,
    change,
    environment.name,
    hosts,
    () => Promise.resolve(event.read()).catch(() => null),
  )
  readers.virtualChanged(caches, updatedVirtualIds(modules, change.path))
  const nodes = invalidateReaders(environment, readers.take(environment.name))
  const live =
    (await liveModules(environment, caches, change.path, modules)) ?? modules
  const extra = nodes.filter((node) => !live.includes(node))
  return extra.length > 0 || live !== modules ? [...live, ...extra] : undefined
}

let watchEvents = 0

/**
 * Where Vite calls no `hotUpdate` (bundled dev, a dev server without HMR):
 * the file event compared once, the file read as a compile reads it, the
 * virtual modules that changed with it (each environment's importers of
 * the file, as a hot update lists them; a bundled environment has no
 * module graph: every virtual module it read), and each environment's
 * readers whose answers changed invalidated.
 */
export async function readersWatchChange<TNode extends GraphNode>(
  environments: ReadonlyArray<
    ReaderEnvironment<TNode> & { config: { isBundled?: boolean } }
  >,
  caches: CompilerCaches,
  change: { path: string; kind: 'change' | 'add' | 'unlink' },
  hosts: (env: string) => HostServices,
): Promise<void> {
  const readers = caches.readers!
  await readers.event(
    caches,
    `watch\0${++watchEvents}`,
    change,
    environments[0]?.name ?? '',
    hosts,
  )
  for (const environment of environments) {
    readers.virtualChanged(
      caches,
      environment.config.isBundled === true
        ? caches.rawFacts.expireVirtual(environment.name)
        : updatedVirtualIds(
            [...(environment.moduleGraph.getModulesByFile(change.path) ?? [])],
            change.path,
          ),
    )
  }
  for (const environment of environments) {
    invalidateReaders(environment, readers.take(environment.name))
  }
}

/**
 * Outside a hot update (a registry change, import protection's mismatches):
 * the modules of `files`, and of the readers `keys`, invalidated in the
 * environment and their updates sent (`reloadModule`; nothing is sent
 * without HMR). Not for a file that is gone (a route file the registry
 * dropped as it was removed): its removal is Vite's own event, which sends
 * what the page needs, and an update now would make the page fetch it
 * first. A virtual module's update is still sent. A failure to send one is
 * the dev server's to print (`tag`: the plugin, as messages name it); the
 * others are still sent.
 */
export function reloadFiles<TNode extends { file: string | null }>(
  environment: ReaderEnvironment<TNode> & {
    reloadModule: (node: TNode) => Promise<void>
    logger: { error: (message: string) => void }
  },
  files: Iterable<string>,
  keys: Iterable<PlanKey>,
  tag: string,
): void {
  const graph = environment.moduleGraph
  const nodes = new Set(invalidateReaders(environment, keys))
  for (const file of files) {
    for (const node of graph.getModulesByFile(file) ?? []) {
      graph.invalidateModule(node)
      nodes.add(node)
    }
  }
  for (const node of nodes) {
    if (node.file !== null && isAbsolute(node.file) && !existsSync(node.file)) {
      continue
    }
    environment.reloadModule(node).catch((error: unknown) => {
      environment.logger.error(
        `${tag} sending the update of ${node.file ?? 'a module'} failed: ${String(error)}`,
      )
    })
  }
}

/**
 * The virtual modules a hot update tells changed, by the path the caches
 * index them by: a module of the update (a plugin that regenerated one puts
 * it there), and a direct importer of one (Vite records a file a virtual
 * module's `load` watched, `addWatchFile`, as an import of the module, and
 * invalidates the module with the file). Vite's own update of a file lists
 * the file's modules only, none of them virtual; a virtual module that
 * merely imports the file reads its text again for nothing (its facts stay
 * the same, so no dependent is stale).
 */
function updatedVirtualIds(
  modules: ReadonlyArray<GraphNode>,
  file: string,
): Set<string> {
  const out = new Set<string>()
  const add = (id: string | null) => {
    if (id !== null) {
      const path = identify(id).path
      if (path !== file && isVirtualId(path)) {
        out.add(path)
      }
    }
  }
  for (const m of modules) {
    add(m.id)
    for (const importer of m.importers) {
      add((importer as { id?: string | null }).id ?? null)
    }
  }
  return out
}

/**
 * Where Rolldown builds the environment: declares the files a module's plan
 * read to its watcher (`vite build --watch`, Vite's bundled dev), so an edit
 * of one outside the module graph (a denied file its mock replaced, a marker
 * file, an import the compile erased, a factory that became a builder)
 * rebuilds the module, as the webpack-family loader's `addDependency` does.
 * Every Vite transform that compiles calls it with the output. An unbundled
 * dev server watches the project itself and invalidates through
 * `watchChange` (`watchLoadedFile`: why it is not told).
 */
export function watchDependencies(
  ctx: HookContext,
  out: { readonly dependencies: Iterable<string> },
  file: string,
): void {
  if (!rolldownWatches(ctx)) {
    return
  }
  // (a getter, computed on read: after the guard)
  for (const dep of out.dependencies) {
    if (dep !== file) {
      ctx.addWatchFile(dep)
    }
  }
}

/** What a run's sessions read of a Vite environment. */
interface RunEnvironment<TConfig> {
  name: string
  mode: string
  getTopLevelConfig: () => TConfig
}

/**
 * The sessions of a Vite plugin's runs: one per builder run (the plugin's
 * `buildApp`, order pre, before any other plugin builds an environment) or
 * per dev server (`configureServer`), shared by its environments. Each
 * builder and dev server has environment objects of its own, so plugin
 * objects a config reuses (inline plugins of a second build, of a restarted
 * dev server) keep the state of each run apart. A build outside any
 * `buildApp` (`vite.build()`, `builder.build(env)` by hand) has no run of
 * its own: its environments join the last such run, until one of a name it
 * holds builds again (another builder's, or a second `vite.build()`).
 */
export class ViteRunSessions<TSession, TConfig, TServer> {
  private readonly sessions = new WeakMap<object, TSession>()
  /** The run that environments built outside `buildApp` join, with their names. */
  private loose: { session: TSession; names: Set<string> } | null = null

  constructor(
    private readonly create: (
      config: TConfig,
      server: TServer | null,
    ) => TSession,
    /** The plugin, as an error names it (`[tanstack-start] the compiler plugin`). */
    private readonly label: string,
  ) {}

  /**
   * The session of a builder's run or of a dev server, for all of its
   * environments. An environment that built before (an app plugin's own
   * `buildApp` listed first) began the run.
   */
  ofRun(
    environments: Record<string, object>,
    config: TConfig,
    server: TServer | null,
  ): TSession {
    const all = Object.values(environments)
    let s = all.map((e) => this.sessions.get(e)).find((known) => !!known)
    if (!s) {
      s = this.create(config, server)
    }
    for (const e of all) {
      this.sessions.set(e, s)
    }
    return s
  }

  /** The session of an environment's run (a dev server's is known from `configureServer`). */
  of(environment: RunEnvironment<TConfig>): TSession {
    const known = this.sessions.get(environment)
    if (known) {
      return known
    }
    if (environment.mode !== 'build') {
      throw new Error(
        `${this.label} of the "${environment.name}" environment was not configured for this dev server`,
      )
    }
    if (!this.loose || this.loose.names.has(environment.name)) {
      this.loose = {
        session: this.create(environment.getTopLevelConfig(), null),
        names: new Set(),
      }
    }
    this.loose.names.add(environment.name)
    this.sessions.set(environment, this.loose.session)
    return this.loose.session
  }

  /** The session of an environment, if its run has one. */
  peek(environment: object): TSession | undefined {
    return this.sessions.get(environment)
  }
}

/** What `watchLoadedFile` and `watchDependencies` read of a hook's context. */
interface HookContext {
  addWatchFile: (id: string) => void
  meta: { watchMode: boolean }
  environment: { mode: string; config: { isBundled?: boolean } }
}

/**
 * A `load` whose text is a project file's (a derived id, Start's asset
 * mock) tells Rolldown to watch the file where it builds the environment (a
 * watch build, Vite's bundled dev). An unbundled dev server is not told: its
 * watcher covers the project, the loaded module's `file` is the file (each
 * event finds it), and Vite records a file a `load` watches as an import of
 * the module, which would put the module in an import cycle with its file's
 * module (Vite's client reloads the page when an update within a cycle fails
 * to import).
 */
export function watchLoadedFile(ctx: HookContext, file: string): void {
  if (rolldownWatches(ctx)) {
    ctx.addWatchFile(file)
  }
}

/**
 * Whether Rolldown builds the environment under a watcher: a watch build,
 * Vite's bundled dev (`config.isBundled`: the resolved field of Vite 8's
 * experimental `experimental.bundledDev`, seen on 8.4.0; absent before 8).
 */
function rolldownWatches(ctx: HookContext): boolean {
  return ctx.environment.mode === 'build'
    ? ctx.meta.watchMode
    : ctx.environment.config.isBundled === true
}

/**
 * The `load` of a derived id of a file of the project (`route.tsx?tsr-split=…`,
 * Start's `?tss-hydrate=…`, `?tss-serverfn-split`), or of an id import
 * protection flagged (`?tss-real`): the file's own text,
 * read here (and watched: `watchLoadedFile`). Vite's load fallback cleans
 * the id of its query and fragment, and a `#` of a project path (`C#`,
 * `project #2`) would end the path there. A derived id with a foreign query
 * (`.vue?vue&…`) or of a virtual module is its owner's to load (null).
 */
export async function loadDerivedSource(
  ctx: HookContext,
  id: string,
): Promise<string | null> {
  const identity = identify(id)
  if (
    (identity.derived === null && identity.real === null) ||
    identity.foreignQuery !== '' ||
    isVirtualId(identity.path)
  ) {
    return null
  }
  const code = await readFile(identity.path, 'utf8').catch(() => null)
  if (code === null) {
    return null
  }
  watchLoadedFile(ctx, identity.path)
  return code
}

/**
 * The modules of a file's hot update that the file's current plan still
 * produces: the file's own modules, and its derived modules
 * (`?tsr-split=…`) whose output the plan declares. A derived module of a
 * layout the file no longer has (a shared module once nothing shares, a
 * split chunk once the file stopped splitting) stays in Vite's module
 * graph, imported by the chunk or route module until those re-import: nothing
 * on the page holds its next evaluation, and an update of it either
 * dead-ends into a full reload or, as a React Refresh boundary, invalidates
 * itself ("export removed") against the route update. The file's own module
 * is transformed first, so its plan is current (Vite invalidated it before
 * the hooks ran); without a plan (the file does not parse, or is not the
 * compiler's), a derived module without importers is stale.
 * `undefined` when every module is live, or when no derived module could
 * change what Vite sends, so the file is not transformed for it: one that
 * nothing requested (the route's import analysis created it,
 * `isSelfAccepting` unset) stops Vite's propagation whether kept or dropped
 * (a route not on the page, a checkout rewriting many), and one that
 * accepts no update itself and is imported only by modules of this update
 * propagates to boundaries and dead ends those modules reach themselves
 * (the split chunks of a server environment, which has no refresh
 * runtime). The ones that can: a module accepting its own updates (a
 * refresh boundary, Start's server-function provider), and one imported by
 * nothing (a dead end) or by a module of another file.
 */
async function liveModules<
  T extends {
    id: string | null
    url: string
    importers: ReadonlySet<unknown>
    isSelfAccepting?: boolean | undefined
  },
>(
  environment: {
    name: string
    transformRequest: (url: string) => Promise<unknown>
  },
  caches: CompilerCaches,
  file: string,
  modules: Array<T>,
): Promise<Array<T> | undefined> {
  const identities = modules.map((m) => (m.id === null ? null : identify(m.id)))
  if (
    !identities.some((identity, i) => {
      const m = modules[i]!
      return (
        identity !== null &&
        identity.derived !== null &&
        m.isSelfAccepting !== undefined &&
        (m.isSelfAccepting ||
          m.importers.size === 0 ||
          [...m.importers].some((importer) => !modules.includes(importer as T)))
      )
    })
  ) {
    return undefined
  }
  for (const [i, identity] of identities.entries()) {
    if (identity !== null && identity.derived === null) {
      await environment.transformRequest(modules[i]!.url).catch(() => null)
    }
  }
  let produced: Set<string> | null = null
  for (const cache of caches.plans.values()) {
    if (cache.env !== environment.name) {
      continue
    }
    for (const key of cache.keysAt(file)) {
      const entry = cache.get(key)
      if (entry) {
        produced ??= new Set()
        for (const output of Object.keys(entry.plan.outputs)) {
          produced.add(output)
        }
      }
    }
  }
  const live = modules.filter((m, i) => {
    const identity = identities[i] ?? null
    if (identity === null || identity.derived === null) {
      return true
    }
    if (produced !== null) {
      return produced.has(
        `derived:${deriveId(identity.canonicalId, identity.derived)}`,
      )
    }
    return m.importers.size > 0
  })
  return live.length === modules.length ? undefined : live
}
