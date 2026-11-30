/**
 * The webpack-family (Rspack, webpack) freshness of a compiler's modules
 * (README.md, "Hosts"), one rule:
 *
 * > A module's record lists every answer its compile was given. The
 * > bundler says which paths changed. The answers about those paths are
 * > asked again, and a module that holds another answer is rebuilt.
 *
 * The record (`ModuleRecord`, in the module's `buildInfo`, restored with
 * it) holds the key of each part its plan read of a path and each
 * resolution that failed. A path that would newly take a resolution is the
 * bundler's own dependency of the reader (the resolver's missed paths, which
 * the host forwards): no check runs for it. Ours, per compiler
 * (`RecordCheck`), are two maps: `consulted`, the parts of each path this
 * compiler last compared, and `failed`, the failed resolutions (Rspack's
 * resolver reports nothing to depend on for them). A record write adds what
 * a map does not hold; the check alone replaces a value: a reader built in
 * the same `make` as the change has the new answer before the check, so a
 * map it overwrote would compare equal and leave the unbuilt readers stale.
 */
import { EXTERNAL_RESOLUTION } from '../cache'
import { namesKey, shapeKey } from '../facts'
import { isAnalyzableSpecifier } from '../host'
import { pathOfId } from '../identity'
import { count } from '../stats'
import { exportKeyOf } from '../summary'
import { rebuildModulesWhere } from './rebuild'
import type { DependencyFingerprint } from '../cache'
import type { RawFactsCache } from '../facts'
import type { RouteRegistry } from '../host'
import type { PlanKey } from '../identity'
import type { IdleCompilerLike, RebuildCompilationLike } from './rebuild'

/**
 * One answer of a record: a part of a module (its canonical id) and the
 * key it had. The parts: `marker`, `readable`, `shape`, `names`,
 * `entry\0<name>` (`PartsRead`), `route` (its route-registry digest),
 * `present` (the real file the path of a resolution's answer leads to) and
 * `link` (a linked path the resolver went through: its real file, never a
 * consulted path).
 */
export type RecordAnswer = readonly [
  id: string,
  part: string,
  key: string | null,
]

/** What a module's compile was given (README.md, "Hosts"): kept in its `buildInfo`. */
export interface ModuleRecord {
  /** The plan's environment and configuration digest (`PlanKey`). */
  env: string
  config: string
  answers: ReadonlyArray<RecordAnswer>
  /** The resolutions that failed, `<importer>\0<specifier>`, in `env`'s resolver. */
  failed: ReadonlyArray<string>
}

/** The part of a resolution's answer: the real file its path leads to. */
export const PRESENT_PART = 'present'
/** The part of a linked path a resolution went through (`ResolutionAccount.links`). */
export const LINK_PART = 'link'
/** The part of a route file's registry entry. */
export const ROUTE_PART = 'route'
const ENTRY_PART = 'entry\0'

/** What the resolver reported of one resolution, for its readers (the host's account). */
export interface ResolutionAccount {
  /** The paths it looked for and missed: each reader's missing dependencies. */
  missing: ReadonlyArray<string>
  /** The manifests it read (`package.json`): each reader's dependencies. */
  manifests: ReadonlyArray<string>
  /** The `present` key of the file found. */
  present: string | null
  /** The other paths it went through to the file found (`link` answers), with their real file. */
  links: ReadonlyArray<string>
}

/**
 * The record of a plan's reads (`CompileOutput.reads`): each part read with
 * its key, each route-registry digest, each resolution's `present` and
 * links (`accountOf`: the host's account of the resolution; null when it
 * has none), each failed resolution. A known package (`isKnownSpecifier`)
 * is no file: nothing of it is recorded.
 */
export function recordOfReads(
  reads: { key: PlanKey; dependencies: ReadonlyArray<DependencyFingerprint> },
  rawFacts: Pick<RawFactsCache, 'isKnownSpecifier'>,
  accountOf: (
    fp: Extract<DependencyFingerprint, { kind: 'resolution' }>,
  ) => ResolutionAccount | null,
): ModuleRecord {
  const answers: Array<RecordAnswer> = []
  const failed: Array<string> = []
  for (const fp of reads.dependencies) {
    if (fp.kind === 'route-registry') {
      answers.push([fp.path, ROUTE_PART, fp.digest])
    } else if (fp.kind === 'resolution') {
      if (fp.resolved === null) {
        // (a builtin or a runtime's scheme is never resolved for the analysis)
        if (isAnalyzableSpecifier(fp.specifier)) {
          failed.push(`${fp.importer}\0${fp.specifier}`)
        }
        continue
      }
      if (
        fp.resolved === EXTERNAL_RESOLUTION ||
        rawFacts.isKnownSpecifier(fp.resolved)
      ) {
        continue
      }
      const account = accountOf(fp)
      const found = pathOfId(fp.resolved)
      answers.push([found, PRESENT_PART, account ? account.present : found])
      for (const link of account?.links ?? []) {
        answers.push([link, LINK_PART, account!.present])
      }
    } else if (!rawFacts.isKnownSpecifier(fp.canonicalId)) {
      const id = fp.canonicalId
      if (fp.marker !== undefined) {
        answers.push([id, 'marker', fp.marker])
      }
      if (fp.readable !== undefined) {
        answers.push([id, 'readable', String(fp.readable)])
      }
      if (fp.shape !== undefined) {
        answers.push([id, 'shape', fp.shape])
      }
      if (fp.names !== undefined) {
        answers.push([id, 'names', fp.names])
      }
      fp.entries?.forEach((name, i) => {
        answers.push([id, ENTRY_PART + name, fp.keys?.[i] ?? null])
      })
    }
  }
  return {
    env: reads.key.env,
    config: reads.key.configKey,
    answers,
    failed,
  }
}

/**
 * The key of a part of a module now (`RecordAnswer`), as a compile in `env`
 * reads it: its raw facts, the route registry, or `present` (`presentOf`:
 * the host's one function, also at the record).
 */
export async function partNow(
  id: string,
  part: string,
  env: string,
  sources: {
    rawFacts: RawFactsCache
    routes?: RouteRegistry
    presentOf: (path: string) => string | null
  },
): Promise<string | null> {
  switch (part) {
    case PRESENT_PART:
    case LINK_PART:
      return sources.presentOf(id)
    case ROUTE_PART:
      return sources.routes?.digestFor(id) ?? null
    case 'marker':
      return sources.rawFacts.marker(id, env)
    case 'readable':
      return String((await sources.rawFacts.get(id, env)).summary !== null)
    case 'shape':
      return shapeKey((await sources.rawFacts.getTarget(id, env)).targetFacts)
    case 'names':
      return namesKey((await sources.rawFacts.getTarget(id, env)).targetFacts)
  }
  const { summary } = await sources.rawFacts.get(id, env)
  return summary === null
    ? null
    : exportKeyOf(summary, part.slice(ENTRY_PART.length))
}

/** What the check asks of its host. */
export interface RecordCheckHost {
  /** The key of `part` of module `id` now, as a compile in `env` reads it (`partNow`). */
  ask: (id: string, part: string, env: string) => Promise<string | null>
  /** Whether the failed resolution `pair` (`<importer>\0<specifier>`) of `env` finds a file now. */
  resolves: (env: string, pair: string) => Promise<boolean>
  /** Whether `config` is this session's configuration of `env`: a restored record of another is stale. */
  configured: (env: string, config: string) => boolean
  /** Whether the compiler's cache outlives the process: only then can its first compilation restore modules. */
  restores: boolean
}

/** What a compilation tells the check of one of its modules. */
export interface CheckedModules<TModule> {
  /** The modules the compilation holds (Rspack: `rspackHolds`, not `compilation.modules`). */
  held: Iterable<TModule>
  /** The module's file, null for a module of none. */
  pathOf: (module: TModule) => string | null
  /** Whether the loader built the module in this compilation. */
  built: (module: TModule) => boolean
  recordOf: (module: TModule) => ModuleRecord | null
  /** At a restore: whether a module restored without a record is stale (a file that is a route now). */
  unrecorded?: (module: TModule) => boolean
}

interface Consulted {
  id: string
  part: string
  key: string | null
  env: string
}

/**
 * The check of one compiler (README.md, "Hosts"): its two maps, the paths
 * whose route-registry entry changed since its last check, and its
 * compilations' asks for an idle compiler.
 */
export class RecordCheck {
  /** By path: each part this compiler last compared (`<id>\0<part>`), with its key. */
  private readonly consulted = new Map<string, Map<string, Consulted>>()
  /** The failed resolutions, `<env>\0<importer>\0<specifier>`. */
  private readonly failed = new Set<string>()
  /** Route files whose registry entry changed since the last check: their modules are built again. */
  private readonly routes = new Set<string>()
  /** Whether a compilation ran the check (a compiler's first compilation is a restore or a cold build). */
  private checked = false

  constructor(
    private readonly host: RecordCheckHost,
    /**
     * The compiler, to ask an idle one for a compilation (`starter`: the
     * compiler whose compilations start this one's, Rspack's RSC
     * coordinator's server compiler).
     */
    private readonly compiler: IdleCompilerLike,
    private readonly starter: () => IdleCompilerLike = () => compiler,
  ) {}

  /** A record written (a loader run): the maps take what they do not hold. */
  wrote(record: ModuleRecord): void {
    for (const [id, part, key] of record.answers) {
      this.take({ id, part, key, env: record.env }, false)
    }
    for (const pair of record.failed) {
      this.failed.add(`${record.env}\0${pair}`)
    }
  }

  /** `consulted` takes an answer (`replace`: the check's; a record write's never replaces one). */
  private take(answer: Consulted, replace: boolean): void {
    if (answer.part === LINK_PART) {
      // (a linked path's `present` is in the records alone)
      return
    }
    const path = pathOfId(answer.id)
    let parts = this.consulted.get(path)
    if (!parts) {
      parts = new Map()
      this.consulted.set(path, parts)
    }
    const at = `${answer.id}\0${answer.part}`
    if (replace || !parts.has(at)) {
      parts.set(at, answer)
    }
  }

  /** The paths the maps hold: each compilation watches them (a file that is no module included). */
  paths(): IterableIterator<string> {
    return this.consulted.keys()
  }

  /**
   * The registry entries of `paths` changed: their modules are built again
   * at the next check, which an idle compiler is asked for.
   */
  routesChanged(paths: Iterable<string>): void {
    for (const path of paths) {
      this.routes.add(path)
    }
    this.compiled()
  }

  /** A compilation ended (`afterDone`: the compiler is idle): a registry change since its check gets another. */
  compiled(): void {
    const starter = this.starter()
    if (this.routes.size > 0 && starter.idle) {
      starter.watching?.invalidate()
    }
  }

  /**
   * The check of a compilation (`finishMake`): `changed`, the paths the
   * bundler lists (modified and removed; undefined or empty at a restore),
   * `modified` among them the files the compilation built from their own
   * event. Every compilation after a compiler's first compares the parts
   * of the listed paths with the ones it last compared and asks the failed
   * resolutions again. The first is a restore when it holds a recorded
   * module it did not build: every answer of such a record is asked again
   * (a part of a path once, a failed resolution once), except the text
   * parts of a file whose module it holds unbuilt (the bundler's snapshot
   * found the text current: the record's own key); otherwise a cold build,
   * and nothing is checked. The modules it holds unbuilt with another
   * answer (or, restored, a record of another configuration) are built
   * again in this compilation, as are those of a route file whose registry
   * entry changed.
   */
  async check<TModule extends { identifier: () => string; resource?: string }>(
    compilation: RebuildCompilationLike<TModule>,
    modules: CheckedModules<TModule>,
    changed: Iterable<string> | undefined,
    modified: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    const first = !this.checked
    this.checked = true
    const routes = new Set(
      [...this.routes].filter((path) => !first && !modified.has(path)),
    )
    this.routes.clear()
    /** The answers that differ now (`<id>\0<part>` → key) and the failed resolutions that resolve. */
    const now = new Map<string, string | null>()
    const resolved = new Set<string>()
    const asking: Array<Promise<void>> = []
    /** Asks an answer again (`last`: the key it is compared with; undefined: every record's). */
    const ask = (answer: Consulted, last: string | null | undefined) => {
      asking.push(
        this.host.ask(answer.id, answer.part, answer.env).then((key) => {
          if (last === undefined || key !== last) {
            now.set(`${answer.id}\0${answer.part}`, key)
          }
          this.take({ ...answer, key }, true)
        }),
      )
    }
    const retry = (pair: string) => {
      const at = pair.indexOf('\0')
      asking.push(
        this.host
          .resolves(pair.slice(0, at), pair.slice(at + 1))
          .then((found) => {
            if (found) {
              resolved.add(pair)
              this.failed.delete(pair)
            } else {
              this.failed.add(pair)
            }
          }),
      )
    }
    let unbuilt: Array<TModule> | undefined
    if (first && !this.host.restores) {
      return
    }
    if (first) {
      unbuilt = [...modules.held].filter((m) => !modules.built(m))
      const files = new Set(unbuilt.map(modules.pathOf))
      const asked = new Set<string>()
      const paths = new Set<string>()
      for (const m of unbuilt) {
        const record = modules.recordOf(m)
        for (const [id, part, key] of record?.answers ?? []) {
          const answer = { id, part, key, env: record!.env }
          const at = `${id}\0${part}`
          if (asked.has(at)) {
            continue
          }
          asked.add(at)
          if (
            part !== PRESENT_PART &&
            part !== LINK_PART &&
            part !== ROUTE_PART &&
            files.has(pathOfId(id))
          ) {
            this.take(answer, true)
          } else {
            paths.add(pathOfId(id))
            ask(answer, undefined)
          }
        }
        for (const pair of record?.failed ?? []) {
          const at = `${record!.env}\0${pair}`
          if (!asked.has(at)) {
            asked.add(at)
            retry(at)
          }
        }
      }
      count('restorePaths', paths.size)
    } else {
      for (const path of new Set([...(changed ?? []), ...routes])) {
        for (const last of this.consulted.get(path)?.values() ?? []) {
          ask(last, last.key)
        }
      }
      for (const pair of this.failed) {
        retry(pair)
      }
      count('failedAsked', this.failed.size)
    }
    await Promise.all(asking)
    if (!first && now.size === 0 && resolved.size === 0 && routes.size === 0) {
      return
    }
    const stale = new Set<TModule>()
    for (const m of unbuilt ?? modules.held) {
      const path = modules.pathOf(m)
      if (path !== null && routes.has(path)) {
        stale.add(m)
        continue
      }
      if (modules.built(m)) {
        continue
      }
      const record = modules.recordOf(m)
      if (
        record
          ? (first && !this.host.configured(record.env, record.config)) ||
            record.answers.some(([id, part, key]) => {
              const at = `${id}\0${part}`
              return now.has(at) && now.get(at) !== key
            }) ||
            record.failed.some((pair) => resolved.has(`${record.env}\0${pair}`))
          : first && modules.unrecorded?.(m) === true
      ) {
        stale.add(m)
      }
    }
    if (stale.size > 0) {
      await rebuildModulesWhere(compilation, (m) => stale.has(m))
    }
  }
}
