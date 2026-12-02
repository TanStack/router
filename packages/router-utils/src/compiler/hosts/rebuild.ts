/**
 * Webpack-family (Rspack, webpack) compilations, shared by Start's Rsbuild
 * host and the router's host: a hook's failure reported without ending the
 * watcher (`reportingFailure`), and modules built again in place
 * (`rebuildModulesWhere`, same loaders: the hosts' loader rules read no mutable
 * state), which the record check (`records.ts`) asks for.
 */

/** A compilation of the webpack family (`TModule`: its module type). */
export interface RebuildCompilationLike<
  TModule extends { identifier: () => string; resource?: string },
  TDependency = unknown,
> {
  modules: ReadonlySet<TModule>
  rebuildModule: (
    module: TModule,
    callback: (error?: Error | null) => void,
  ) => void
  /**
   * The modules this compilation built (webpack: a `WeakSet`, without a
   * module its snapshot found current; Rspack: a `Set`, which also lists
   * modules it did not build again).
   */
  builtModules?: { has: (module: TModule) => boolean }
  /** Rspack's compiler namespace names its version; webpack's does not. */
  compiler?: { webpack?: { rspackVersion?: string } }
  entries?: ReadonlyMap<string, { dependencies: ReadonlyArray<TDependency> }>
  moduleGraph?: { getModule: (dependency: TDependency) => TModule | null }
}

/** What the record check asks of an idle compiler (typed and documented on Rspack and webpack). */
export interface IdleCompilerLike {
  idle?: boolean
  watching?: { invalidate: () => void } | undefined
}

/**
 * Runs `work`, a hook of ours on a webpack-family compiler. In watch mode
 * it never rejects: a rejected hook ends the bundler's watcher (webpack's
 * and Rspack's `Watching` then neither finish the compilation nor watch
 * again, so a dev server stops answering; Rspack 2.3.1 panics at the next
 * compilation). Its failure is an error in `errors` instead (a
 * compilation's; a hook that runs before there is one, `watchRun`, gives
 * an array the host pushes into the next compilation's): the compilation
 * ends as a failed build, which the terminal and the overlay show, and
 * watching goes on. A one-shot build rejects: a fatal error ends it.
 */
export async function reportingFailure(
  compiler: {
    watchMode?: boolean
    webpack?: { WebpackError?: new (message: string) => Error }
  },
  errors: Array<Error>,
  /** The host's tag and what the hook does (`Building the stale modules again`). */
  failure: { tag: string; what: string },
  work: () => Promise<void>,
): Promise<void> {
  if (!compiler.watchMode) {
    return work()
  }
  try {
    await work()
  } catch (error) {
    const WebpackError = compiler.webpack?.WebpackError ?? Error
    const detail =
      error instanceof Error ? (error.stack ?? error.message) : String(error)
    errors.push(
      new WebpackError(
        `${failure.tag} ${failure.what} failed. Watching goes on, and the next change is built again.\n${detail}`,
      ),
    )
  }
}

/**
 * Rebuilds the modules of `compilation` that `wanted` takes, in place. A
 * failed rebuild rejects once every module was handed over (the first
 * failure): a handed module is the bundler's, which builds it again at its
 * next compilation.
 */
export async function rebuildModulesWhere<
  TModule extends { identifier: () => string; resource?: string },
  TDependency,
>(
  compilation: RebuildCompilationLike<TModule, TDependency>,
  wanted: (module: TModule) => boolean,
): Promise<void> {
  const pending = [...compilation.modules].filter(wanted)
  if (pending.length === 0) {
    return
  }
  const rspack = compilation.compiler?.webpack?.rspackVersion
  const lead =
    rspack === undefined || pending.length === 1
      ? undefined
      : entryModuleOf(compilation)
  if (lead !== undefined) {
    // WORKAROUND(rspack): Rspack before 2.3.3 (seen on 2.3.1) rebuilds the
    // `rebuildModule` calls of one tick in one pass (`AsyncTask`
    // in its `Compilation`) and pairs its answer, the modules that kept their
    // identifier, with the callbacks by position: when R modules left the
    // graph or changed rule match, the last R callbacks are never called. An
    // entry module, which no rebuild removes, leads the tick, so the first
    // callback is always called, once the whole pass is done. 2.3.3 calls
    // every callback but fails the call of a module another rebuild of the
    // pass removed ("no longer in the module graph").
    // upstream: https://github.com/web-infra-dev/rspack/issues/16567 (fixed
    // by web-infra-dev/rspack#16580, released in 2.3.3)
    // Remove it once the supported Rspack range (start-plugin-core's and
    // router-plugin's `@rsbuild/core` peers) starts at a release that has the
    // fix, and `rspack-rebuild-batch.test.ts` (start-plugin-core) still passes
    // with this block replaced by a `Promise.all` of `rebuild` over `pending`
    // that ignores the failure of a module `compilation.modules` no longer
    // has. To remove it, delete this block and `entryModuleOf`.
    return new Promise<void>((resolve, reject) => {
      compilation.rebuildModule(lead, (error) =>
        error ? reject(error) : resolve(),
      )
      for (const m of pending) {
        if (m !== lead) {
          compilation.rebuildModule(m, () => {})
        }
      }
    })
  }
  // one pass per module, skipping one the rebuild before it removed (Rspack
  // panics on a module outside its graph; `has` asks the graph natively
  // instead of scanning it)
  let failure: { error: unknown } | undefined
  for (let i = 0; i < pending.length; i++) {
    const m = pending[i]!
    if (i === 0 || compilation.modules.has(m)) {
      try {
        await rebuild(compilation, m)
      } catch (error) {
        failure ??= { error }
      }
    }
  }
  if (failure) {
    throw failure.error
  }
}

function rebuild<TModule>(
  compilation: {
    rebuildModule: (m: TModule, cb: (error?: Error | null) => void) => void
  },
  m: TModule,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    compilation.rebuildModule(m, (error) => (error ? reject(error) : resolve()))
  })
}

/** A module of a file that an entry of `compilation` starts at. */
function entryModuleOf<
  TModule extends { identifier: () => string; resource?: string },
  TDependency,
>(
  compilation: RebuildCompilationLike<TModule, TDependency>,
): TModule | undefined {
  if (!compilation.entries || !compilation.moduleGraph) {
    return undefined
  }
  for (const entry of compilation.entries.values()) {
    for (const dependency of entry.dependencies) {
      const m = compilation.moduleGraph.getModule(dependency)
      if (m?.resource) {
        return m
      }
    }
  }
  return undefined
}
