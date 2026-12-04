import { watchRouteFiles } from './chokidar'
import type { RouteFileWatcher } from './chokidar'
import type { Generator, GeneratorEvent } from '../generator'
import type { GetRoutesByFileMapResult } from '../types'

export interface GeneratorSession {
  /** One run (a dev server's start, or a file event a host's own watcher reports), then the registry is handed over. */
  run: (event?: GeneratorEvent) => Promise<void>
  /**
   * The run of a build that does not watch: the registry is handed over,
   * then a failed generation fails the build (a route file that does not
   * parse, several route files for one route, conflicting paths, …): a
   * route never silently drops out of it.
   */
  build: () => Promise<void>
  /**
   * Watches the route files with the generator's own watcher (every route
   * file event, the bundle's or not: created files, `physical()` mounts,
   * the virtual route config), then, once it is ready, runs: an event of
   * the meantime is not lost. Concurrent calls share the first; one that
   * `close` ends before the watcher is ready ends without a run.
   */
  watch: () => Promise<void>
  /**
   * A watch compilation of a bundler (`watchRun`): the first one watches
   * (`watch`); every later one hands the generator the compiler's modified
   * and removed files and waits for their run, so the published registry is
   * the one its own events generate (the own watcher reports them too: a
   * file read again unchanged is no change). The bundler fixed the
   * compilation's changed files before: the files the run writes (the
   * generator's `onWrite`) are the host's to add to it.
   */
  watchRun: (
    modified: Iterable<string>,
    removed: Iterable<string>,
  ) => Promise<void>
  /** Stops watching; `watch` starts again. */
  close: () => Promise<void>
}

/** A session's watch targets while it has no generator. */
const NO_TARGETS = { directories: [], files: [] }

/**
 * One generator session of a bundler plugin or the CLI: when the current
 * generator runs and what it hands over (the watcher's events go to the
 * current generator too). A generator that replaces another runs once the
 * writes the replaced one had started landed (`Generator.retire`): none of
 * them lands after one of the new generator's. A run's failure and an error of the watcher
 * are reported (`report`, default `console.error`); `publish` gets the
 * current generator's registry after every run (its routes change only
 * when a batch published its route tree: a failed one leaves the previous
 * routes, with what their files say now), and, while that generator has
 * generated no routes, the error of its last batch: the empty registry then
 * lists no route because none is known yet. The runs one batch of the
 * generator handles are reported and handed over once.
 */
export function createGeneratorSession(opts: {
  /** The current generator (a host replaces it when its config file changes); none while the host disables it. */
  generator: () => Generator | undefined
  publish?: (routesByFile: GetRoutesByFileMapResult, failure?: unknown) => void
  report?: (error: unknown) => void
}): GeneratorSession {
  const report = opts.report ?? ((error: unknown) => console.error(error))
  let watcher: Promise<RouteFileWatcher> | undefined
  let watching: Promise<void> | undefined
  /** The generator the session ran last, and, after a replacement, the wait for the replaced one's writes. */
  let current: Generator | undefined
  let handover: Promise<void> | undefined

  /** Runs the current generator (once the writes of the one it replaced landed). */
  const runCurrent = (
    run: (generator: Generator) => Promise<void>,
  ): Promise<void> => {
    const generator = opts.generator()
    if (!generator) {
      return Promise.resolve()
    }
    if (generator !== current) {
      const replaced = current
      current = generator
      if (replaced) {
        // (every replaced generator's writes: one replaced before them may
        // still write)
        const settled: Promise<void> = Promise.all([
          handover,
          replaced.retire(),
        ]).then(() => {
          if (handover === settled) {
            handover = undefined
          }
        })
        handover = settled
      }
    }
    return handover ? handover.then(() => run(generator)) : run(generator)
  }

  const publish = () => {
    const generator = opts.generator()
    if (!generator) {
      return
    }
    opts.publish?.(
      generator.getRoutesByFileMap(),
      generator.hasGenerated() ? undefined : generator.lastFailure(),
    )
  }

  /** The last run settled: the runs of one batch share it (`Generator.run`'s promise). */
  let settling: { run: Promise<void>; settled: Promise<void> } | undefined
  /** After a generator's run: what it found is handed over, and watched (the first run's `physical()` mounts too). */
  const settle = (run: Promise<void>): Promise<void> => {
    if (settling?.run === run) {
      return settling.settled
    }
    const settled = (async () => {
      try {
        await run
      } catch (error) {
        report(error)
      }
      if (watcher) {
        ;(await watcher).refresh()
      }
      publish()
    })()
    settling = { run, settled }
    return settled
  }

  const session: GeneratorSession = {
    run: (event) => runCurrent((generator) => settle(generator.run(event))),
    async build() {
      try {
        await runCurrent((generator) => generator.run({ type: 'build' }))
      } finally {
        publish()
      }
    },
    watch() {
      watching ??= (async () => {
        const started = watchRouteFiles(
          // (no generator: no file is one's)
          () => opts.generator()?.watchTargets() ?? NO_TARGETS,
          (event) => void session.run(event),
          report,
        )
        watcher = started
        if (!(await (await started).ready)) {
          return
        }
        await session.run()
      })()
      return watching
    },
    async watchRun(modified, removed) {
      if (!watching) {
        return session.watch()
      }
      await watching
      const events: Array<GeneratorEvent> = [
        ...[...modified].map((path) => ({ type: 'update' as const, path })),
        ...[...removed].map((path) => ({ type: 'delete' as const, path })),
      ]
      if (events.length > 0) {
        // (the events join one batch: its runs share one promise)
        await runCurrent((generator) =>
          settle(events.map((event) => generator.run(event)).at(-1)!),
        )
      }
    },
    async close() {
      const w = watcher
      watcher = undefined
      watching = undefined
      await (await w)?.close()
    },
  }
  return session
}
