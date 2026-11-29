/**
 * Rsbuild dev-server harness (the counterpart of `./dev-server`): a real
 * Rsbuild dev server on a temp app. `edit()` writes files and waits until a
 * compile started after the last write ended and nothing compiles or is
 * pending; outputs, rebuilt modules and diagnostics are read per environment.
 */
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, utimes } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { createLogger, createRsbuild, mergeRsbuildConfig } from '@rsbuild/core'
import { vi } from 'vitest'
import { createApp, holdDevNodeEnv } from './build-harness'
import {
  captureServerPrinted,
  openDiagnosticChannel,
} from './diagnostic-channel'
import { SettleTimeout, settleTimeoutIn } from './run-node'
import { saveAppFile } from './save-file'
import type { App, AppOptions } from './build-harness'
import type { ChannelDiagnostic, DiagnosticChannel } from './diagnostic-channel'
import type { AddressInfo, Socket } from 'node:net'
import type {
  Logger,
  RsbuildConfig,
  RsbuildInstance,
  RsbuildPlugin,
  RsbuildDevServer as RsbuildServer,
  Rspack,
} from '@rsbuild/core'

export interface RsbuildDevServerOptions extends AppOptions {
  plugins?:
    | Array<RsbuildPlugin>
    | ((app: { root: string }) => Array<RsbuildPlugin>)
  entry?: string
  config?: RsbuildConfig
  /** `dev.hmr`; hot-update chunks are left out of `outputs()` (default off: `defaultHmr`). */
  hmr?: boolean
  /** Bound of a compile wait in ms (default 20 000). */
  compileTimeout?: number
  /** Serve the app to a browser page on `url` with Rsbuild's HMR client (`hmr` defaults to `true`). */
  browser?: boolean
}

/**
 * Off: with Rsbuild's HMR client in the chunks, output evaluated outside a
 * browser cannot run (no WebSocket server).
 */
const defaultHmr = false

/**
 * Rsbuild's logger (`customLogger`) feeding `channel`, minus Rsbuild's
 * summaries of compilations the channel already recorded. Not `logLevel`:
 * that also makes the HMR client log to the page.
 */
export function rsbuildLogger(channel: DiagnosticChannel): Logger {
  const logger = createLogger({ level: 'silent' })
  logger.override({
    warn: (message, ...args) =>
      channel.reportLogged(message, args, 'warning', 'rsbuild'),
    error: (message, ...args) =>
      channel.reportLogged(message, args, 'error', 'rsbuild'),
  })
  return logger
}

const hotUpdate = /\.hot-update\.[^/]*$/

const hotUpdateChunk = /\.hot-update\.[cm]?js$/

export interface RsbuildDevServer {
  root: string
  rsbuild: RsbuildInstance
  url: string | undefined
  /**
   * Writes files (`null` deletes) and waits for the edit's outcome. `accept`
   * takes the files the caller expects no compile for.
   */
  edit: (
    files: Record<string, string | null>,
    options?: { accept?: (relative: string) => boolean },
  ) => Promise<void>
  /** Writes files without waiting (`settle()` waits). */
  write: (files: Record<string, string | null>) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  /**
   * Waits until a compile started after the last write, nothing compiles or
   * is pending, and every file the last compile read is unchanged; bounded by
   * `compileTimeout` in all, not by a count of compiles.
   */
  settle: (options?: {
    accept?: (relative: string) => boolean
  }) => Promise<void>
  outputs: (environment?: string) => Promise<Record<string, string>>
  /** Hot-update chunks of the compiles since the last `edit()` began (`hmr` only). */
  hotUpdates: (environment?: string) => Promise<Record<string, string>>
  /** Modules each compile since the last `edit()` began built, once per compile. */
  rebuilt: Array<string>
  rebuiltBy: Record<string, Array<string>>
  errors: Array<string>
  diagnostics: Array<ChannelDiagnostic>
  devServer: RsbuildServer
  /** Stops the server but keeps the app directory (`close()` removes it). */
  stop: () => Promise<void>
  /** Starts a new server on the same directory, as `rsbuild dev` run again (new plugin instances). */
  restart: () => Promise<RsbuildDevServer>
  close: () => Promise<void>
}

export function createRsbuildDevServer(
  options: RsbuildDevServerOptions,
): Promise<RsbuildDevServer> {
  return openServer(options)
}

async function openServer(
  options: RsbuildDevServerOptions,
  app?: App,
): Promise<RsbuildDevServer> {
  const channel = openDiagnosticChannel()
  const releaseNodeEnv = holdDevNodeEnv()
  const stopPrinted = captureServerPrinted(channel)
  try {
    return await startServer(options, channel, stopPrinted, releaseNodeEnv, app)
  } catch (error) {
    stopPrinted()
    channel.close()
    releaseNodeEnv()
    throw error
  }
}

async function startServer(
  options: RsbuildDevServerOptions,
  channel: DiagnosticChannel,
  stopPrinted: () => void,
  releaseNodeEnv: () => void,
  reused?: App,
): Promise<RsbuildDevServer> {
  const {
    plugins = [],
    config = {},
    entry = 'src/entry.ts',
    browser = false,
  } = options
  const compileTimeout = options.compileTimeout ?? 20_000
  const app =
    reused ??
    (await createApp({
      ...options,
      prefix: options.prefix ?? '.rsbuild-dev-server-',
    }))
  const root = app.root
  try {
    await predateAppFiles(root)
  } catch (error) {
    await app.dispose()
    throw error
  }

  const rebuilt: Array<string> = []
  const rebuiltBy: Record<string, Array<string>> = {}
  const errors: Array<string> = []
  const diagnostics = channel.diagnostics
  const compiles = trackCompiles()

  /** (Rspack restarts an invalidated compile without `done`.) */
  const compiling = new Set<object>()
  let started = 0
  let ended = 0
  let recordedAt = 0
  let invalidated = false
  let gaveUp: Error | undefined
  const lastInputs = new Map<object, Map<string, AppFile | undefined>>()
  const startState = new Map<object, Map<string, AppFile>>()
  /** Files written since the last `settle()`: each one's state before the write, and the first compile that read the write. */
  const written = new Map<
    string,
    { before: AppFile | undefined; seenBy?: number }
  >()
  const willWrite = (absolute: string) => {
    if (!written.has(absolute)) {
      written.set(absolute, { before: readAppFile(absolute) })
    } else {
      written.get(absolute)!.seenBy = undefined
    }
  }
  let wake = () => {}
  let woken = new Promise<void>((resolve) => {
    wake = resolve
  })
  const notify = () => {
    wake()
    woken = new Promise<void>((resolve) => {
      wake = resolve
    })
  }
  const distPaths: Record<string, string> = {}
  /** Read when each compile ends: a later compile may remove them from disk. */
  const hotUpdateChunks = new Map<object, Record<string, string>>()
  const compilerOf: Record<string, object> = {}
  const harnessPlugin: RsbuildPlugin = {
    name: 'rsbuild-dev-server-harness',
    setup(api) {
      api.onAfterCreateCompiler(({ compiler }) => {
        compiles.track(compiler)
        for (const environmentCompiler of 'compilers' in compiler
          ? compiler.compilers
          : [compiler]) {
          const name = 'rsbuild-dev-server-harness:settle'
          // Before the plugins' own `watchRun` taps: what they write then is read by
          // the next compile
          environmentCompiler.hooks.watchRun.tap({ name, stage: -1000 }, () => {
            compiling.add(environmentCompiler)
            started++
            invalidated = false
            startState.set(environmentCompiler, readAppFiles(root))
            for (const [absolute, state] of written) {
              if (
                state.seenBy === undefined &&
                !sameAppFile(state.before, readAppFile(absolute))
              ) {
                state.seenBy = started
              }
            }
            notify()
          })
          environmentCompiler.hooks.invalid.tap(name, () => {
            invalidated = true
            notify()
          })
          environmentCompiler.hooks.done.tap(
            { name, stage: -100 },
            ({ compilation }) => {
              compiling.delete(environmentCompiler)
              ended++
              // Read here: Rspack drops the compilation once the next compile starts
              channel.reportCompilation(compilation)
              const state = startState.get(environmentCompiler) ?? new Map()
              lastInputs.set(
                environmentCompiler,
                new Map(
                  [...compilation.fileDependencies]
                    .filter((file) => isAppFile(root, file))
                    .map((file) => [file, state.get(file)]),
                ),
              )
              notify()
            },
          )
          environmentCompiler.hooks.failed.tap(name, (cause) => {
            compiling.delete(environmentCompiler)
            ended++
            recordedAt = ended
            gaveUp =
              settleTimeoutIn(cause) ??
              new Error(`Rsbuild failed to compile the app: ${cause.message}`, {
                cause,
              })
            notify()
          })
          environmentCompiler.hooks.afterCompile.tap(
            'rsbuild-dev-server-harness',
            (compilation) => {
              for (const module of compilation.builtModules) {
                const resource = (module as { resource?: string }).resource
                if (resource) {
                  const relative = path.relative(root, resource)
                  rebuilt.push(relative)
                  ;(rebuiltBy[environmentCompiler.name ?? ''] ??= []).push(
                    relative,
                  )
                }
              }
            },
          )
          const chunks: Record<string, string> = {}
          hotUpdateChunks.set(environmentCompiler, chunks)
          // Before Rsbuild's own `done` taps, which report the end of the
          // compile (`onDevCompileDone`)
          environmentCompiler.hooks.done.tap(
            { name: 'rsbuild-dev-server-harness', stage: -100 },
            ({ compilation }) => {
              for (const asset of compilation.getAssets()) {
                if (hotUpdateChunk.test(asset.name)) {
                  chunks[asset.name] = asset.source.source().toString()
                }
              }
            },
          )
        }
      })
      api.onDevCompileDone(({ stats, environments }) => {
        for (const [name, environment] of Object.entries(environments)) {
          distPaths[name] = environment.distPath
        }
        const all = 'stats' in stats ? stats.stats : [stats]
        const names = Object.keys(environments)
        const compilers = [...hotUpdateChunks.keys()]
        const compileErrors: Array<string> = []
        try {
          all.forEach((environmentStats, index) => {
            const { compilation } = environmentStats
            compilerOf[compilation.name ?? names[index]!] = compilers[index]!
            for (const error of compilation.errors) {
              compileErrors.push(error.message)
            }
          })
        } catch (error) {
          // Rspack dropped the compilation: the next compile is running and reports instead
          if (/Unable to access compilation/.test(String(error))) {
            return
          }
          throw error
        }
        errors.splice(0, errors.length, ...compileErrors)
        recordedAt = ended
        notify()
        compiles.done()
      })
    },
  }

  let rsbuild: RsbuildInstance
  let server: Awaited<ReturnType<RsbuildInstance['createDevServer']>>
  let url: string | undefined
  let http: Awaited<ReturnType<typeof serve>> | undefined
  let created: typeof server | undefined
  try {
    rsbuild = await createRsbuild({
      cwd: root,
      rsbuildConfig: mergeRsbuildConfig(
        {
          root,
          mode: 'development',
          logLevel: 'silent',
          customLogger: rsbuildLogger(channel),
          source: { entry: { index: `./${entry}` } },
          // Without a browser page, live reload would do nothing
          dev: {
            writeToDisk: true,
            hmr: options.hmr ?? (browser || defaultHmr),
            liveReload: browser,
            client: { logLevel: 'silent' },
          },
          server: {
            printUrls: false,
            // Its own server on a port the system assigns: Rsbuild's `listen()` binds a
            // port found free before the first compile, which another process can
            // take meanwhile (EADDRINUSE)
            ...(browser && { middlewareMode: true, port: 0 }),
          },
          // Rsbuild's default source maps in development, as in an app
          output: { minify: false },
          tools: { htmlPlugin: browser },
          performance: { chunkSplit: { strategy: 'all-in-one' } },
          plugins: [
            ...(typeof plugins === 'function' ? plugins({ root }) : plugins),
            harnessPlugin,
          ],
        },
        config,
      ),
    })
    options.signal?.throwIfAborted()
    server = await rsbuild.createDevServer()
    created = server
    options.signal?.throwIfAborted()
    await compiles.first(compileTimeout)
    options.signal?.throwIfAborted()
    // Rspack attaches its watcher after the first compile; an edit before
    // the watcher scanned the app could lose a removal (`watching`).
    await compiles.watching(root, compileTimeout)
    options.signal?.throwIfAborted()
    if (browser) {
      http = await serve(server)
      url = http.url
    }
  } catch (error) {
    try {
      await created?.close()
    } finally {
      channel.close()
      await app.dispose()
    }
    throw error
  }

  let stopped: Promise<void> | undefined
  const stop = () => {
    stopped ??= (async () => {
      try {
        await server.close()
      } finally {
        try {
          await http?.close()
        } finally {
          stopPrinted()
          channel.close()
          releaseNodeEnv()
        }
      }
    })()
    return stopped
  }
  let closed: Promise<void> | undefined
  const close = () => {
    closed ??= (async () => {
      try {
        await stop()
      } finally {
        await app.dispose()
      }
    })()
    return closed
  }

  const distPathOf = (environment: string | undefined) => {
    const name = environment ?? Object.keys(distPaths)[0]!
    const distPath = distPaths[name]
    if (!distPath) {
      throw new Error(
        `no "${name}" environment (has ${Object.keys(distPaths).join(', ')})`,
      )
    }
    return distPath
  }

  const file = (relative: string) => path.join(root, relative)

  async function write(files: Record<string, string | null>) {
    gaveUp = undefined
    for (const [relative, code] of Object.entries(files)) {
      const absolute = file(relative)
      willWrite(absolute)
      if (code === null) {
        await rm(absolute, { force: true })
      } else {
        await saveAppFile(root, absolute, code)
      }
    }
  }

  function unsettled(accept: (relative: string) => boolean) {
    if (gaveUp) {
      return undefined
    }
    const owed = [...written].filter(
      ([absolute, state]) =>
        state.seenBy === undefined &&
        !sameAppFile(state.before, readAppFile(absolute)) &&
        !accept(path.relative(root, absolute).split(path.sep).join('/')),
    )
    if (owed.length > 0) {
      return `no compile started after the write of ${owed.map(([absolute]) => path.relative(root, absolute)).join(', ')}`
    }
    if (compiling.size > 0 || invalidated || recordedAt !== ended) {
      return 'a compile runs or is pending'
    }
    const changed = [...lastInputs.values()].flatMap((inputs) =>
      [...inputs]
        .filter(([input, before]) => {
          const now = readAppFile(input)
          return now?.code !== before?.code || now?.mtimeMs !== before?.mtimeMs
        })
        .map(([input]) => input),
    )
    if (changed.length) {
      return `no compile read ${changed.map((input) => path.relative(root, input)).join(', ')} as it is now`
    }
    return undefined
  }

  async function settle(
    options: { accept?: (relative: string) => boolean } = {},
  ) {
    const accept = options.accept ?? (() => false)
    const timeout = compileTimeout
    const deadline = Date.now() + timeout
    // (its own wait, as dev-server.ts's `until`)
    for (;;) {
      const reason = unsettled(accept)
      if (gaveUp) {
        const error = gaveUp
        gaveUp = undefined
        throw error
      }
      if (reason === undefined) {
        await compiles.watching(root, timeout)
        written.clear()
        return
      }
      if (Date.now() > deadline) {
        throw new SettleTimeout(
          `Rsbuild did not settle within ${timeout} ms: ${reason}`,
        )
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        woken,
        new Promise((resolve) => {
          timer = setTimeout(resolve, 25)
        }),
      ])
      clearTimeout(timer)
    }
  }

  return {
    root,
    rsbuild,
    url,
    write,
    rename: async (from, to) => {
      gaveUp = undefined
      willWrite(file(from))
      willWrite(file(to))
      await mkdir(path.dirname(file(to)), { recursive: true })
      await rename(file(from), file(to))
    },
    settle,
    edit: (files, editOptions = {}) => {
      rebuilt.length = 0
      for (const environment of Object.keys(rebuiltBy)) {
        delete rebuiltBy[environment]
      }
      for (const chunks of hotUpdateChunks.values()) {
        for (const file of Object.keys(chunks)) {
          delete chunks[file]
        }
      }
      return compiles.edit(root, files, compileTimeout, editOptions.accept)
    },
    outputs: async (environment) => {
      const files = await readJavaScript(distPathOf(environment))
      return Object.fromEntries(
        Object.entries(files).filter(([file]) => !hotUpdate.test(file)),
      )
    },
    hotUpdates: (environment) => {
      distPathOf(environment)
      const compiler = compilerOf[environment ?? Object.keys(distPaths)[0]!]
      return Promise.resolve({
        ...(compiler && hotUpdateChunks.get(compiler)),
      })
    },
    rebuilt,
    rebuiltBy,
    errors,
    diagnostics,
    devServer: server,
    stop,
    restart: async () => {
      await stop()
      return openServer(options, app)
    },
    close,
  }
}

export interface CompileTracker {
  track: (compiler: Rspack.Compiler | Rspack.MultiCompiler) => void
  done: () => void
  first: (timeout: number) => Promise<void>
  /**
   * Waits until every watcher is attached and has scanned the directories of
   * the app files its last compile read: a file removed during watchpack's
   * scan is never reported (KNOWN-BUGS.md, "Upstream issues").
   */
  watching: (root: string, timeout: number) => Promise<void>
  edit: (
    root: string,
    files: Record<string, string | null>,
    timeout: number,
    accept?: (relative: string) => boolean,
  ) => Promise<void>
}

/**
 * Follows the compiles of a watch-mode Rspack build: an edit is applied once
 * a compile started after the last write ended, and every compile started
 * meanwhile too; bounded by `timeout`. A compile started before the writes
 * ended does not count.
 */
export function trackCompiles(): CompileTracker {
  interface EditWait {
    written: boolean
    /** Files a compile is owed for, each with its state before the edit and the first compile that read the edit. */
    owed: Map<string, { before: AppFile | undefined; seenBy?: number }>
    resolve: () => void
    reject: (error: Error) => void
  }
  const compilers: Array<Rspack.Compiler> = []
  const dependencies = new Map<
    Rspack.Compiler,
    { files: Set<string>; missing: Set<string> }
  >()
  const waits = new Set<EditWait>()
  let started = 0
  let startedBeforeDone = 0
  let finished = 0
  let failure: Error | undefined
  const firstWaits = new Set<{
    resolve: () => void
    reject: (error: Error) => void
  }>()

  const invalid = new Set<Rspack.Compiler>()

  const lastReader = (wait: EditWait) => {
    let last = 0
    for (const { seenBy } of wait.owed.values()) {
      if (seenBy === undefined) {
        return undefined
      }
      last = Math.max(last, seenBy)
    }
    return last
  }

  const dependsOn = new Map<Rspack.Compiler, Array<Rspack.Compiler>>()
  const lastDone = new Map<Rspack.Compiler, number>()
  let doneSeq = 0
  const owesDependentRun = () =>
    [...dependsOn].some(([compiler, deps]) =>
      deps.some(
        (dep) => (lastDone.get(dep) ?? 0) > (lastDone.get(compiler) ?? 0),
      ),
    )
  /**
   * Compilers Rspack is still handing a compile on for, from `done` until a
   * macrotask after `afterDone`: a compiler whose dependency was invalidated
   * meanwhile runs again on the next tick, after the MultiCompiler's `done`.
   */
  const handingOn = new Set<Rspack.Compiler>()
  const settled = (wait: EditWait) => {
    const last = lastReader(wait)
    return (
      wait.written &&
      last !== undefined &&
      startedBeforeDone >= last &&
      startedBeforeDone === started &&
      invalid.size === 0 &&
      handingOn.size === 0 &&
      !owesDependentRun()
    )
  }
  const settle = () => {
    for (const wait of waits) {
      if (settled(wait)) {
        wait.resolve()
      }
    }
  }

  const withTimeout = (
    timeout: number,
    message: () => string,
    register: (handlers: {
      resolve: () => void
      reject: (error: Error) => void
    }) => () => void,
  ) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        unregister()
        reject(new SettleTimeout(message()))
      }, timeout)
      const unregister = register({
        resolve: () => {
          clearTimeout(timer)
          unregister()
          resolve()
        },
        reject: (error) => {
          clearTimeout(timer)
          unregister()
          reject(error)
        },
      })
    })

  const watching = async (root: string, timeout: number) => {
    const known = () => {
      const entries = new Set<string>()
      for (const compiler of compilers) {
        const attached = (compiler as { watching?: { watcher?: unknown } })
          .watching?.watcher
        const watcher = (
          compiler.watchFileSystem as
            | { watcher?: { getTimeInfoEntries: () => Map<string, unknown> } }
            | undefined
        )?.watcher
        if (!attached || !watcher) {
          return undefined
        }
        for (const file of watcher.getTimeInfoEntries().keys()) {
          entries.add(file)
        }
      }
      return entries
    }
    await vi.waitFor(
      () => {
        // Against the union of the watchers: one compiler may watch for
        // another (Rspack's RSC coordinator has the server compiler watch
        // the client compiler's files and ignores everything in the client's
        // own watcher).
        const entries = known()
        const ready =
          entries !== undefined &&
          compilers.every((compiler) => {
            const last = dependencies.get(compiler)
            return [...(last?.files ?? []), ...(last?.missing ?? [])]
              .filter((file) => isAppFile(root, file))
              .every((file) => entries.has(file))
          })
        if (!ready) {
          throw new SettleTimeout(
            `Rsbuild's file watcher did not finish scanning the app within ${timeout} ms`,
          )
        }
      },
      { timeout, interval: 1 },
    )
  }

  return {
    watching,
    track(compiler) {
      const all = 'compilers' in compiler ? compiler.compilers : [compiler]
      if ('compilers' in compiler) {
        for (const environmentCompiler of all) {
          const names = compiler.dependencies.get(environmentCompiler) ?? []
          const deps = all.filter((c) => c.name && names.includes(c.name))
          if (deps.length > 0) {
            dependsOn.set(environmentCompiler, deps)
          }
        }
      }
      for (const environmentCompiler of all) {
        compilers.push(environmentCompiler)
        const name = 'compile-tracker'
        const onStart = () => {
          started++
          invalid.delete(environmentCompiler)
          for (const wait of waits) {
            for (const [file, state] of wait.owed) {
              if (
                state.seenBy === undefined &&
                !sameAppFile(state.before, readAppFile(file))
              ) {
                state.seenBy = started
              }
            }
          }
        }
        environmentCompiler.hooks.watchRun.tap(name, onStart)
        // A compiler another depends on (Start's server after its client) is run
        // again by that dependency, as a run, not a watch run
        environmentCompiler.hooks.beforeRun.tap(name, onStart)
        environmentCompiler.hooks.invalid.tap(name, () => {
          invalid.add(environmentCompiler)
        })
        // Before Rsbuild's own `done` taps: the next edit may begin right then
        environmentCompiler.hooks.done.tap({ name, stage: -100 }, (stats) => {
          const { compilation } = stats
          lastDone.set(environmentCompiler, ++doneSeq)
          handingOn.add(environmentCompiler)
          dependencies.set(environmentCompiler, {
            files: new Set(compilation.fileDependencies),
            missing: new Set(compilation.missingDependencies),
          })
        })
        environmentCompiler.hooks.afterDone.tap(name, () => {
          setImmediate(() => {
            handingOn.delete(environmentCompiler)
            settle()
          })
        })
        environmentCompiler.hooks.failed.tap(name, (cause) => {
          handingOn.delete(environmentCompiler)
          const error =
            settleTimeoutIn(cause) ??
            new Error(`Rsbuild failed to compile the app: ${cause.message}`, {
              cause,
            })
          if (finished === 0) {
            failure = error
            for (const wait of firstWaits) {
              wait.reject(error)
            }
          }
          for (const wait of waits) {
            if (
              [...wait.owed.values()].some(({ seenBy }) => seenBy !== undefined)
            ) {
              wait.reject(error)
            }
          }
        })
      }
    },
    done() {
      finished++
      startedBeforeDone = started
      for (const wait of firstWaits) {
        wait.resolve()
      }
      settle()
    },
    first(timeout) {
      if (finished > 0) {
        return Promise.resolve()
      }
      if (failure) {
        return Promise.reject(failure)
      }
      return withTimeout(
        timeout,
        () => `Rsbuild did not finish the first compile within ${timeout} ms`,
        (handlers) => {
          firstWaits.add(handlers)
          return () => firstWaits.delete(handlers)
        },
      )
    },
    async edit(root, edits, timeout, accept = () => false) {
      const startedBefore = started
      const wait: EditWait = {
        written: false,
        owed: new Map(
          Object.keys(edits)
            .filter((relative) => !accept(relative.split(path.sep).join('/')))
            .map((relative) => {
              const file = path.join(root, relative)
              return [file, { before: readAppFile(file) }]
            }),
        ),
        resolve: () => {},
        reject: () => {},
      }
      const deadline = Date.now() + timeout
      const compilesOfEdit = () =>
        withTimeout(
          Math.max(0, deadline - Date.now()),
          () =>
            `Rsbuild did not finish a compile of the edit of ${Object.keys(edits).join(', ')} within ${timeout} ms (${started - startedBefore} compiles started since the edit began, ${
              !wait.written
                ? 'the writes did not finish'
                : lastReader(wait) !== undefined
                  ? 'the compiles of the edit did not end'
                  : `none read ${[...wait.owed]
                      .filter(([, { seenBy }]) => seenBy === undefined)
                      .map(([file]) => path.relative(root, file))
                      .join(', ')} as edited`
            })`,
          (handlers) => {
            wait.resolve = handlers.resolve
            wait.reject = handlers.reject
            waits.add(wait)
            return () => waits.delete(wait)
          },
        )
      // Listens before writing: a compile may fail while the writes finish
      const compiled = compilesOfEdit()
      compiled.catch(() => {})
      try {
        for (const [relative, code] of Object.entries(edits)) {
          const file = path.join(root, relative)
          if (code === null) {
            await rm(file, { force: true })
          } else {
            await saveAppFile(root, file, code)
          }
        }
      } catch (error) {
        wait.reject(error as Error)
      }
      wait.written = true
      if (settled(wait)) {
        wait.resolve()
      }
      await compiled
      await watching(root, Math.max(0, deadline - Date.now()))
      // Rspack may still owe a compile (a file written after a compile began, or
      // a dependent environment), started or announced (`invalid`) once its
      // watchers attach; `done` comes before either.
      while (started !== startedBeforeDone || invalid.size > 0) {
        await compilesOfEdit()
        await watching(root, Math.max(0, deadline - Date.now()))
      }
    },
  }
}

async function serve(devServer: RsbuildServer) {
  const httpServer = createServer(devServer.middlewares)
  const sockets = new Set<Socket>()
  httpServer.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  devServer.connectWebSocket({ server: httpServer })
  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject)
    httpServer.listen(0, '127.0.0.1', resolve)
  })
  const close = () =>
    new Promise<void>((resolve) => {
      for (const socket of sockets) {
        socket.destroy()
      }
      httpServer.close(() => resolve())
    })
  try {
    await devServer.afterListen()
  } catch (error) {
    await close()
    throw error
  }
  const { port } = httpServer.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/`, close }
}

interface AppFile {
  code: string
  mtimeMs: number
}

const nonAppDirectories = new Set(['node_modules', 'dist', '.git'])

const initialFilesAge = 10_000

/**
 * Dates the initial files back past watchpack's 2 s accuracy: otherwise its
 * first scan reports them changed and Rspack compiles again by itself, under
 * the test's first edit.
 */
async function predateAppFiles(root: string) {
  const past = new Date(Date.now() - initialFilesAge)
  for (const file of readAppFiles(root).keys()) {
    await utimes(file, past, past)
  }
}

function isAppFile(root: string, file: string) {
  const relative = path.relative(root, file)
  return (
    !relative.startsWith('..') &&
    !path.isAbsolute(relative) &&
    !relative.split(path.sep).some((part) => nonAppDirectories.has(part))
  )
}

function sameAppFile(a: AppFile | undefined, b: AppFile | undefined) {
  return a === undefined || b === undefined
    ? a === b
    : a.code === b.code && a.mtimeMs === b.mtimeMs
}

function readAppFile(file: string): AppFile | undefined {
  try {
    return {
      code: readFileSync(file, 'utf8'),
      mtimeMs: statSync(file).mtimeMs,
    }
  } catch {
    return undefined
  }
}

function readAppFiles(root: string) {
  const files = new Map<string, AppFile>()
  const appRoot = realpathSync(root)
  const visit = (directory: string, ancestors: ReadonlySet<string>) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!nonAppDirectories.has(entry.name)) {
          visit(full, new Set([...ancestors, realpathSync(full)]))
        }
      } else if (
        entry.isSymbolicLink() &&
        !nonAppDirectories.has(entry.name) &&
        statSync(full, { throwIfNoEntry: false })?.isDirectory()
      ) {
        const real = realpathSync(full)
        const relative = path.relative(appRoot, real)
        if (
          !relative.startsWith('..') &&
          !path.isAbsolute(relative) &&
          !ancestors.has(real)
        ) {
          visit(full, new Set([...ancestors, real]))
        }
      } else if (entry.isFile()) {
        const state = readAppFile(full)
        if (state) {
          files.set(full, state)
        }
      }
    }
  }
  visit(root, new Set([appRoot]))
  return files
}

async function readJavaScript(directory: string) {
  const files: Record<string, string> = {}
  const visit = async (current: string) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        await visit(full)
      } else if (/\.[cm]?js$/.test(entry.name)) {
        files[path.relative(directory, full)] = await readFile(full, 'utf8')
      }
    }
  }
  await visit(directory)
  return files
}
