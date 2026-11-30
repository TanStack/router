/**
 * The webpack-family (Rspack, webpack) freshness of a compiler's modules
 * (README.md, "Hosts"), one rule:
 *
 * > A module's record is its plan's read list. The bundler says which
 * > paths changed. The entries about those paths are asked again, and a
 * > module whose list holds another answer is rebuilt.
 *
 * The lists are the compiler's (`ModuleRecords`, by module, by reference).
 * A compiler whose cache outlives the process also keeps each in its
 * module's `buildInfo`, which its first compilation reads back: a restore
 * asks the entries of the modules it did not build. A path that would
 * newly take a resolution is the bundler's own dependency of each reader
 * (the host forwards the paths its resolver missed); a failed resolution is
 * asked again at every compilation (Rspack's resolver reports nothing to
 * depend on for it).
 */
import { fingerprintCurrent, fingerprintPath } from '../cache'
import { fingerprintSourceFor, isAnalyzableSpecifier } from '../host'
import { rebuildModulesWhere } from './rebuild'
import type { DependencyFingerprint, PlanReads } from '../cache'
import type { CompilerCaches, HostServices } from '../host'
import type { PlanKey } from '../identity'
import type { IdleCompilerLike, RebuildCompilationLike } from './rebuild'

/** What the check asks of its host. */
export interface ModuleRecordsHost {
  caches: CompilerCaches
  /** The host services of a compile environment's compiles: an entry of its lists is asked with them (`fingerprintCurrent`). */
  services: (env: string) => HostServices
  /**
   * Whether a resolution that found a file holds the answer it would be
   * given now, asked without the resolver: the file is still that file.
   * Without it, the resolver is asked.
   */
  found?: (fp: DependencyFingerprint & { kind: 'resolution' }) => boolean
  /** Whether a restored list's key is this session's configuration of its environment: a list of another is stale. */
  configured: (key: PlanKey) => boolean
  /** Whether the compiler's cache outlives the process: only then can its first compilation restore modules. */
  restores: boolean
}

/** What a compilation tells the check of its modules. */
export interface HeldModules<TModule> {
  /** The modules the compilation holds (Rspack: `rspackHolds`, not `compilation.modules`), read once. */
  held: Iterable<TModule>
  /** The module's record key (`ModuleRecords.set`), null for a module of no file. */
  keyOf: (module: TModule) => string | null
  /** The module's file, null for a module of none. */
  pathOf: (module: TModule) => string | null
  /** Whether the loader built the module in this compilation. */
  built: (module: TModule) => boolean
  /** At a restore: the list a module holds (its `buildInfo`), null for none. */
  restored: (module: TModule) => PlanReads | null
  /** At a restore: whether a module restored without a list is stale (a file that is a route now). */
  unrecorded?: (module: TModule) => boolean
}

/** Whether an entry is a failed resolution of a specifier the analysis resolves (a builtin's never is). */
function failed(
  fp: DependencyFingerprint,
): fp is DependencyFingerprint & { kind: 'resolution' } {
  return (
    fp.kind === 'resolution' &&
    fp.resolved === null &&
    isAnalyzableSpecifier(fp.specifier)
  )
}

/**
 * The records of one compiler (README.md, "Hosts"): each module's read
 * list, the route files whose registry entry changed since its last check,
 * and its compilations' asks for an idle compiler.
 */
export class ModuleRecords {
  /** By module key: the read list of the module's latest compile. */
  private readonly lists = new Map<string, PlanReads>()
  /** Route files whose registry entry changed since the last check: their modules are built again. */
  private readonly routes = new Set<string>()
  /** Whether a compilation ran the check (a compiler's first compilation is a restore or a cold build). */
  private checked = false

  constructor(
    private readonly host: ModuleRecordsHost,
    /**
     * The compiler, to ask an idle one for a compilation (`starter`: the
     * compiler whose compilations start this one's, Rspack's RSC
     * coordinator's server compiler).
     */
    private readonly compiler: IdleCompilerLike,
    private readonly starter: () => IdleCompilerLike = () => compiler,
  ) {}

  /** A module's compile (a loader run) read `reads`; null: nothing (no plan). */
  set(key: string, reads: PlanReads | null): void {
    if (reads) {
      this.lists.set(key, reads)
    } else {
      this.lists.delete(key)
    }
  }

  /** Drops the lists of the modules `keep` does not take (the compiler no longer depends on their files). */
  retain(keep: (key: string) => boolean): void {
    for (const key of this.lists.keys()) {
      if (!keep(key)) {
        this.lists.delete(key)
      }
    }
  }

  /** The file an entry is about; null: none (a known package is none, nor an external or a failed resolution). */
  fileOf(fp: DependencyFingerprint): string | null {
    const path = fingerprintPath(fp)
    const id =
      fp.kind === 'parts'
        ? fp.canonicalId
        : fp.kind === 'resolution'
          ? fp.resolved
          : null
    return path === null ||
      (id !== null && this.host.caches.rawFacts.isKnownSpecifier(id))
      ? null
      : path
  }

  /** The files the lists name: each compilation watches them (a file that is no module included). */
  paths(): Set<string> {
    const out = new Set<string>()
    const seen = new Set<ReadonlyArray<DependencyFingerprint>>()
    for (const { dependencies } of this.lists.values()) {
      if (seen.has(dependencies)) {
        continue
      }
      seen.add(dependencies)
      for (const fp of dependencies) {
        const path = this.fileOf(fp)
        if (path !== null) {
          out.add(path)
        }
      }
    }
    return out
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
   * The check of a compilation (`finishMake`), one pass over the lists:
   * `changed`, the paths the bundler lists (modified and removed; empty at
   * a restore), `modified` among them the files the compilation built from
   * their own event. Every compilation after a compiler's first asks the
   * entries of the listed paths and of the route files whose registry entry
   * changed, and the failed resolutions. The first is a restore when the
   * compiler restores modules: the lists of the modules it holds and did
   * not build are read back, and each entry is asked, but what a list read
   * of a file whose module it holds unbuilt (the bundler's snapshot found
   * the text current); a list of another configuration is stale. Otherwise
   * it is a cold build, and nothing is asked. The modules it holds unbuilt
   * whose list holds another answer are built again in this compilation,
   * as are those of a route file whose registry entry changed.
   */
  async check<TModule extends { identifier: () => string; resource?: string }>(
    compilation: RebuildCompilationLike<TModule>,
    modules: HeldModules<TModule>,
    changed: Iterable<string>,
    modified: ReadonlySet<string>,
  ): Promise<void> {
    const first = !this.checked
    this.checked = true
    const routes = new Set(
      [...this.routes].filter((path) => !first && !modified.has(path)),
    )
    this.routes.clear()
    /** The keys of the modules to build again. */
    const stale = new Set<string>()
    let held: Set<TModule> | undefined
    const holds = () => (held ??= new Set(modules.held))
    /** The lists asked (null: every one), and which of their entries. */
    let asked: Set<ReadonlyArray<DependencyFingerprint>> | null = null
    let asks: (fp: DependencyFingerprint, path: string) => boolean
    if (first) {
      asked = new Set()
      const unbuilt = this.host.restores
        ? [...holds()].filter((m) => !modules.built(m))
        : []
      const files = new Set(unbuilt.map(modules.pathOf))
      for (const m of unbuilt) {
        const key = modules.keyOf(m)
        const reads = key === null ? null : modules.restored(m)
        if (!reads) {
          if (key !== null && modules.unrecorded?.(m) === true) {
            stale.add(key)
          }
          continue
        }
        this.lists.set(key!, reads)
        if (this.host.configured(reads.key)) {
          asked.add(reads.dependencies)
        } else {
          stale.add(key!)
        }
      }
      asks = (fp, path) => fp.kind !== 'parts' || !files.has(path)
    } else {
      const listed = new Set([...changed, ...routes])
      asks = (_, path) => listed.has(path)
    }
    const answers = new Map<
      ReadonlyArray<DependencyFingerprint>,
      boolean | Promise<boolean>
    >()
    /** The failed resolutions asked, by environment, importer and specifier: each once, whatever lists hold it. */
    const retried = new Map<string, Promise<boolean>>()
    const waits: Array<Promise<void>> = []
    for (const [key, reads] of this.lists) {
      const list = reads.dependencies
      if (asked && !asked.has(list)) {
        continue
      }
      let moved = answers.get(list)
      if (moved === undefined) {
        moved = this.moved(reads, asks, retried)
        answers.set(list, moved)
      }
      if (moved === true) {
        stale.add(key)
      } else if (moved !== false) {
        waits.push(
          moved.then((m) => {
            if (m) {
              stale.add(key)
            }
          }),
        )
      }
    }
    await Promise.all(waits)
    if (stale.size === 0 && routes.size === 0) {
      return
    }
    await rebuildModulesWhere(compilation, (m) => {
      if (!holds().has(m)) {
        return false
      }
      const path = modules.pathOf(m)
      if (path !== null && routes.has(path)) {
        return true
      }
      const key = modules.keyOf(m)
      return key !== null && stale.has(key) && !modules.built(m)
    })
  }

  /** Whether a list holds another answer now: the entries `asks` takes are asked, and its failed resolutions. */
  private moved(
    reads: PlanReads,
    asks: (fp: DependencyFingerprint, path: string) => boolean,
    retried: Map<string, Promise<boolean>>,
  ): boolean | Promise<boolean> {
    const pending: Array<Promise<boolean>> = []
    const env = reads.key.env
    for (const fp of reads.dependencies) {
      const path = this.fileOf(fp)
      if (path === null ? !failed(fp) : !asks(fp, path)) {
        continue
      }
      if (fp.kind === 'resolution' && fp.resolved !== null && this.host.found) {
        if (!this.host.found(fp)) {
          return true
        }
        continue
      }
      const ask = () =>
        fingerprintCurrent(
          fp,
          fingerprintSourceFor(this.host.caches, this.host.services(env), env),
        )
      if (path !== null || !failed(fp)) {
        pending.push(ask())
        continue
      }
      const pair = `${env}\0${fp.importer}\0${fp.specifier}`
      let now = retried.get(pair)
      if (!now) {
        now = ask()
        retried.set(pair, now)
      }
      pending.push(now)
    }
    return pending.length === 0
      ? false
      : Promise.all(pending).then((oks) => oks.includes(false))
  }
}
