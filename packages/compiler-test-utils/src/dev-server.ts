/**
 * Vite dev-server harness: a real Vite dev server on a temp app. Files are
 * saved atomically and reported by Vite's own watcher; `settle()` waits, by
 * events only, until every write (the test's and plugins') was reported and
 * handled, bounded at 60 s. Then modules are requested per environment and
 * the HMR payloads sent are read. In `bundledDev`, it also waits for
 * Rolldown's dev engine.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { vi } from 'vitest'
import {
  createLogger,
  createServer,
  isRunnableDevEnvironment,
  mergeConfig,
} from 'vite'
import { servedDirectories } from './app-directory'
import { createApp, holdDevNodeEnv, stripAnsi } from './build-harness'
import { SettleTimeout } from './run-node'
import {
  captureServerPrinted,
  openDiagnosticChannel,
} from './diagnostic-channel'
import { saveAppFile } from './save-file'
import type { AppOptions } from './build-harness'
import type { ChannelDiagnostic, DiagnosticChannel } from './diagnostic-channel'
import type {
  DevEnvironment,
  FSWatcher,
  HotPayload,
  InlineConfig,
  LogErrorOptions,
  Plugin,
  PluginOption,
  ViteDevServer,
} from 'vite'

/** The part of Rolldown's dev engine (`bundledDev`) the harness uses. */
interface BundledDevEngine {
  ensureCurrentBuildFinish: () => Promise<void>
  triggerFullBuild: () => void
  ensureLatestBuildOutput: () => Promise<void>
  getBundleState: () => Promise<{ lastBuildErrored: boolean }>
}

export interface DevServerOptions extends AppOptions {
  plugins?:
    | Array<PluginOption>
    | ((app: { root: string }) => Array<PluginOption>)
  config?: InlineConfig
  listen?: boolean
  /** Serve the client in full-bundle dev (`experimental.bundledDev`) from `entry`; `clientBundle()` returns the output. */
  bundledDev?: { entry: string }
  /** Serve the app to a browser page on `url`, as `vite dev` does (optimizer on, `appType: 'spa'`). */
  browser?: boolean
}

export interface HmrMessage {
  environment: string
  type: HotPayload['type']
  /** `update`: the accepting modules' URLs; `full-reload`: the path (`*` for every page). */
  paths: Array<string>
  payload: HotPayload
}

export type FileEvent = 'add' | 'change' | 'unlink'

export interface DevServer {
  root: string
  vite: ViteDevServer
  file: (relative: string) => string
  /** Read at each access: a restart can bind the next port. */
  readonly url: string | undefined
  read: (relative: string) => Promise<string>
  /** Writes files (`null` deletes); `settle()` waits for the server. */
  write: (files: Record<string, string | null>) => Promise<void>
  rename: (from: string, to: string) => Promise<void>
  /**
   * Waits until the watcher reported every file written since the last call
   * and the server handled each event; returns the HMR payloads sent since.
   * Not available with `server.hmr: false` (no signal of a handled event).
   */
  settle: () => Promise<Array<HmrMessage>>
  edit: (files: Record<string, string | null>) => Promise<Array<HmrMessage>>
  /** File events the watcher reported (the barrier files left out). */
  events: Array<{ event: FileEvent; file: string }>
  transform: (url: string, environment?: string) => Promise<string>
  /**
   * Transforms `url` and every module the environment's graph records it
   * imports, lazily ones too; code by URL. `skip` defaults to `node_modules`
   * and Vite's client.
   */
  load: (
    url: string,
    options?: { environment?: string; skip?: RegExp },
  ) => Promise<Record<string, string>>
  /** Waits until no environment has a transform in flight, `preTransformRequests` included. */
  idle: () => Promise<void>
  fetch: (url: string) => Promise<{ status: number; body: string }>
  /** Imports a module through the environment's module runner (default `ssr`). */
  import: (url: string, environment?: string) => Promise<Record<string, any>>
  /**
   * The client's bundle (`bundledDev`); `rebuilt`: a full build of the files
   * as they are now, every transform run again (an edit's own rebuild sends
   * the clients their update and leaves the bundle as it was).
   */
  clientBundle: (rebuilt?: boolean) => Promise<Record<string, string>>
  hmr: Array<HmrMessage>
  /** Warnings and errors as `warn: <text>` / `error: <text>` (stderr writes as `warn`). */
  logs: Array<string>
  /** Everything reported since the start, as diagnostics (`info` included). */
  diagnostics: Array<ChannelDiagnostic>
  /** Closes the server but keeps the app directory (`close()` removes it). */
  stop: () => Promise<void>
  close: () => Promise<void>
}

/** Directories the watcher is not expected to report (Vite's ignored ones, and the harness's). */
const unwatchedDirectories = new Set([
  'node_modules',
  '.git',
  'test-results',
  '.dev-server-harness',
])

/**
 * Barrier files: a change of one is reported after every write before it.
 * Several, as the watcher drops a second change of a file within a moment.
 */
const barrierFiles = [0, 1, 2, 3].map(
  (index) => `.dev-server-harness/barrier-${index}`,
)

/** An app file as the harness reads it. */
interface AppFile {
  code: string
  mtimeMs: number
}

/** A file event the watcher reported, and how the server handled it. */
interface ReportedEvent {
  seq: number
  event: FileEvent
  file: string
  /** (A restart replaces the watcher.) */
  watcher: FSWatcher
  barrier: boolean
  handled: boolean
  watchChanges: Array<Promise<unknown>>
}

export async function createDevServer(
  options: DevServerOptions,
): Promise<DevServer> {
  const channel = openDiagnosticChannel()
  const releaseNodeEnv = holdDevNodeEnv()
  const stopPrinted = captureServerPrinted(channel)
  // (`startServer` calls it once: when it fails, or when the server stops)
  const release = () => {
    stopPrinted()
    channel.close()
    releaseNodeEnv()
  }
  return startServer(options, channel, release)
}

async function startServer(
  options: DevServerOptions,
  channel: DiagnosticChannel,
  release: () => void,
): Promise<DevServer> {
  const { plugins = [], config = {}, bundledDev, browser = false } = options
  const listen = options.listen ?? browser
  // Bound of one `settle()` step
  const eventTimeout = 20_000
  const settleTimeout = 60_000
  // Without HMR nothing tells when an event was handled: no watcher then
  const watching = !bundledDev && config.server?.hmr !== false
  const devEngineWatching = !!bundledDev && config.server?.hmr !== false
  const app = await createApp({
    ...options,
    prefix: options.prefix ?? '.dev-server-',
    files: {
      ...options.files,
      ...(watching &&
        Object.fromEntries(barrierFiles.map((file) => [file, '0']))),
    },
  }).catch((error: unknown) => {
    release()
    throw error
  })
  const root = app.root
  const file = (relative: string) => path.join(root, relative)
  const logs: Array<string> = []
  channel.onDiagnostic((diagnostic) => {
    if (diagnostic.source !== 'vite' && diagnostic.severity !== 'info') {
      logs.push(
        `${diagnostic.severity === 'warning' ? 'warn' : 'error'}: ${diagnostic.text}`,
      )
      notify()
    }
  })
  const hmr: Array<HmrMessage> = []
  const events: Array<{ event: FileEvent; file: string }> = []

  const reported: Array<ReportedEvent> = []
  const handling = new AsyncLocalStorage<ReportedEvent>()
  const failures: Array<Error> = []
  /**
   * Each app file as the watcher last saw it (contents, mtime of chokidar's
   * stats), updated when its event was handled or chokidar dropped a change:
   * a file that differs is owed an event.
   */
  const known = new Map<string, AppFile>()
  const expected: Array<{ file: string; seq: number; devEngineSeq: number }> =
    []
  const expect = (absolute: string) =>
    expected.push({
      file: absolute,
      seq: reported.length,
      devEngineSeq: devEngineReports.length,
    })
  let barrierCount = 0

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

  const handled = (event: ReportedEvent, error?: unknown) => {
    if (!event.handled) {
      event.handled = true
      // Writes during the handling (before Vite invalidated) are served
      if (!event.barrier && event.event !== 'unlink') {
        see(event.event, event.file, undefined)
      }
      if (error !== undefined) {
        failures.push(
          error instanceof Error
            ? error
            : new Error(`dev server error: ${String(error)}`),
        )
      }
      notify()
    }
  }

  const record =
    (level: string) => (logged: string, logOptions?: LogErrorOptions) => {
      // Vite logs the errors of its file event handlers as Error objects
      const message: unknown = logged
      const text = stripAnsi(
        message instanceof Error
          ? (message.stack ?? message.message)
          : String(message),
      )
      logs.push(`${level}: ${text}`)
      channel.report(
        level === 'error' ? (logOptions?.error ?? message) : message,
        level === 'error' ? 'error' : 'warning',
        'vite',
      )
      const event = handling.getStore()
      if (level === 'error' && event) {
        handled(
          event,
          message instanceof Error
            ? message
            : new Error(`dev server error: ${text}`, {
                cause: logOptions?.error,
              }),
        )
      }
      notify()
    }
  const logger = createLogger('info', {
    allowClearScreen: false,
    console: {
      log: (message: unknown) => {
        channel.report(message, 'info', 'vite')
        notify()
      },
      warn: record('warn'),
      error: () => {},
    } as unknown as Console,
  })
  // The error object Vite passes carries the structured location, which the
  // logger prints as text only
  const viteError = logger.error
  logger.error = (message, errorOptions) => {
    record('error')(message, errorOptions)
    viteError(message, errorOptions)
  }

  let clientOutput: Record<string, string> = {}
  const bundledModules = new Set<string>()
  const devEngineReports: Array<string> = []
  const clientBundlePlugin: Plugin = {
    name: 'dev-server-harness:client-bundle',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle(_outputOptions, bundle) {
      clientOutput = {}
      bundledModules.clear()
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') {
          clientOutput[output.fileName] = output.code
          for (const id of output.moduleIds) {
            bundledModules.add(id)
          }
        }
      }
    },
    watchChange(id, { event }) {
      devEngineReports.push(path.resolve(id))
      events.push({
        event:
          event === 'create' ? 'add' : event === 'delete' ? 'unlink' : 'change',
        file: relativeOf(path.resolve(id)),
      })
      notify()
    },
  }
  const bundledDevConfig: InlineConfig = bundledDev
    ? {
        experimental: { bundledDev: true },
        build: {
          rolldownOptions: { experimental: { devMode: { lazy: false } } },
        },
        environments: {
          client: {
            build: {
              rolldownOptions: { input: path.join(root, bundledDev.entry) },
            },
          },
        },
      }
    : {}

  const relativeOf = (absolute: string) =>
    path.relative(root, absolute).split(path.sep).join('/')

  /** Files chokidar reported a moment ago: it drops another change until then (`_throttled`). */
  const changeThrottled = (watcher: FSWatcher = vite.watcher) => {
    const throttled = (watcher as unknown as { _throttled?: unknown })
      ._throttled
    if (!(throttled instanceof Map)) {
      throw new Error(
        "the harness waits on chokidar's per-file change throttle (`_throttled`), which this version of Vite's watcher does not have",
      )
    }
    const changes = throttled.get('change') as Map<string, unknown> | undefined
    return [...(changes?.keys() ?? [])] as Array<string>
  }

  const see = (name: string, absolute: string, stats: unknown) => {
    const relative = relativeOf(absolute)
    if (name === 'unlink') {
      known.delete(relative)
      return
    }
    try {
      known.set(relative, {
        code: readFileSync(absolute, 'utf8'),
        mtimeMs:
          (stats as { mtimeMs?: number } | undefined)?.mtimeMs ??
          statSync(absolute).mtimeMs,
      })
    } catch {
      // Removed meanwhile: the watcher reports that next
      known.delete(relative)
    }
  }

  const followed = new WeakSet<object>()
  const recordSends = (name: string, hot: { send: (...args: any) => void }) => {
    if (followed.has(hot.send)) {
      return
    }
    const send = hot.send.bind(hot) as (...args: Array<unknown>) => void
    const recordingSend = (...args: Array<unknown>) => {
      hmr.push(hmrMessage(name, args))
      send(...args)
    }
    followed.add(recordingSend)
    hot.send = recordingSend
  }
  const follow = (server: ViteDevServer) => {
    const watcher = server.watcher
    if ((watching || devEngineWatching) && !followed.has(watcher)) {
      followed.add(watcher)
      const emit = watcher.emit.bind(watcher) as (
        name: string,
        ...args: Array<unknown>
      ) => boolean
      ;(watcher as { emit: typeof emit }).emit = (name, ...args) => {
        if (name !== 'add' && name !== 'change' && name !== 'unlink') {
          return emit(name, ...args)
        }
        const absolute = path.resolve(root, String(args[0]))
        const relative = path.relative(root, absolute).split(path.sep).join('/')
        const event: ReportedEvent = {
          seq: reported.length,
          event: name,
          file: absolute,
          watcher,
          barrier: barrierFiles.includes(relative),
          handled: false,
          watchChanges: [],
        }
        reported.push(event)
        if (!event.barrier) {
          events.push({ event: name, file: relative })
        }
        if (!event.barrier) {
          see(name, absolute, args[1])
        }
        notify()
        // Vite's listeners start handling the event in this context
        const result = handling.run(event, () => emit(name, ...args))
        if (devEngineWatching) {
          // In full-bundle dev, handling ends with each environment's `watchChange`
          // hooks: no hot update is sent
          void Promise.allSettled(event.watchChanges).then(() => {
            setImmediate(() => handled(event))
          })
        }
        return result
      }
      // chokidar dropped this change (`changeThrottled`): it will not report it
      const internals = watcher as unknown as {
        _emit: (name: string, file: string, ...rest: Array<unknown>) => unknown
      }
      const internalEmit = internals._emit.bind(watcher)
      internals._emit = (name, changed, ...rest) => {
        if (name === 'change') {
          const absolute = path.resolve(root, changed)
          if (
            changeThrottled(watcher).includes(absolute) &&
            !barrierFiles.includes(relativeOf(absolute))
          ) {
            see(name, absolute, rest[0])
            notify()
          }
        }
        return internalEmit(name, changed, ...rest)
      }
    }
    for (const [name, environment] of Object.entries(server.environments)) {
      const container = environment.pluginContainer
      if (!followed.has(container.watchChange)) {
        const watchChange = container.watchChange.bind(container)
        const followedWatchChange: typeof watchChange = (...args) => {
          const running = watchChange(...args)
          handling.getStore()?.watchChanges.push(running)
          return running
        }
        followed.add(followedWatchChange)
        container.watchChange = followedWatchChange
      }
      recordSends(name, environment.hot)
    }
    // The server's WebSocket channel too, where it is not the client
    // environment's (a plugin may send its reload there)
    recordSends('client', server.ws)
  }
  /**
   * The server's start `NODE_ENV` for its client code (Vite reads the
   * process's per transform; a build in the process sets its own). A
   * `define` of the config or a plugin wins.
   */
  const clientNodeEnv = JSON.stringify(process.env.NODE_ENV)
  const clientNodeEnvPlugin: Plugin = {
    name: 'dev-server-harness:client-node-env',
    enforce: 'post',
    config: (config) => {
      const key = 'process.env.NODE_ENV'
      if (
        config.define?.[key] !== undefined ||
        config.environments?.client?.define?.[key] !== undefined
      ) {
        return undefined
      }
      return { environments: { client: { define: { [key]: clientNodeEnv } } } }
    },
  }
  const followPlugin: Plugin = {
    name: 'dev-server-harness:follow',
    configureServer: (server) => {
      follow(server)
    },
  }

  let vite: ViteDevServer
  try {
    vite = await createServer(
      mergeConfig(
        {
          ...bundledDevConfig,
          root,
          configFile: false,
          envDir: false,
          publicDir: false,
          appType: browser ? 'spa' : 'custom',
          clearScreen: false,
          customLogger: logger,
          cacheDir: path.join(root, 'node_modules/.vite'),
          // Dependencies served as they are: no optimizer wait or reload. A browser
          // page needs them pre-bundled (CommonJS)
          ...(!browser && { optimizeDeps: { noDiscovery: true, include: [] } }),
          server: {
            middlewareMode: !listen,
            fs: { allow: await servedDirectories(root) },
            // `127.0.0.1`, not `localhost`: Node's address-family selection gives the
            // first address 500 ms, which a blocked loop under load misses
            ...(listen && { host: '127.0.0.1' }),
            ...(!browser && { ws: false as const }),
            // Not forwarded to the server's log (Vite does so when it detects a
            // coding agent)
            forwardConsole: false,
            ...(!watching && !devEngineWatching && { watch: null }),
            // Called at the end of Vite's handling of each file event
            hotUpdateEnvironments: async (
              server: ViteDevServer,
              update: (environment: DevEnvironment) => Promise<void>,
            ) => {
              try {
                await Promise.all(
                  Object.values(server.environments).map(update),
                )
              } finally {
                const event = handling.getStore()
                if (event) {
                  handled(event)
                }
              }
            },
          },
          plugins: [
            ...(typeof plugins === 'function' ? plugins({ root }) : plugins),
            ...(bundledDev ? [clientBundlePlugin] : []),
            clientNodeEnvPlugin,
            followPlugin,
          ],
        } satisfies InlineConfig,
        config,
      ),
    )
  } catch (error) {
    release()
    await app.dispose()
    throw error
  }

  /**
   * WORKAROUND(vite): Vite 8's `experimental.bundledDev` leaves its initial
   * `getBundleState()` unawaited, so closing during the initial build leaves
   * a rejection unhandled (seen on 8.3, 8.4). upstream: vitejs/vite#22991
   * (KNOWN-BUGS.md, "Upstream issues"). It can go when closing during the
   * initial build no longer rejects unhandled: delete this function and its
   * call in `stop()`.
   */
  const initialBuildFinished = async () => {
    const internals = (
      vite.environments.client as
        | {
            bundledDev?: {
              _devEngine?: unknown
              initialBuildCompleted?: unknown
            }
          }
        | undefined
    )?.bundledDev
    if (!internals || !('_devEngine' in internals)) {
      throw new Error(
        "the harness waits on Vite's full-bundle dev engine (`_devEngine`) before closing, which this version of Vite does not have",
      )
    }
    // No dev engine: the initial build never started
    if (!internals._devEngine) {
      return
    }
    if (typeof internals.initialBuildCompleted !== 'boolean') {
      throw new Error(
        "the harness waits on Vite's full-bundle `initialBuildCompleted` before closing, which this version of Vite does not have",
      )
    }
    const deadline = Date.now() + eventTimeout
    while (!internals.initialBuildCompleted) {
      if (Date.now() > deadline) {
        throw new SettleTimeout(
          `Vite's full-bundle dev did not finish its initial build within ${eventTimeout} ms`,
        )
      }
      await new Promise((resolve) => setImmediate(resolve))
    }
  }

  let stopped: Promise<void> | undefined
  const stop = () => {
    stopped ??= (async () => {
      try {
        if (bundledDev) {
          await initialBuildFinished()
        }
      } finally {
        try {
          await closeViteServer(vite, eventTimeout)
        } finally {
          release()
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

  async function until(
    check: () => boolean | Promise<boolean>,
    describe: () => string | Promise<string>,
  ) {
    const deadline = Date.now() + eventTimeout
    while (!(await check())) {
      if (stopped) {
        throw new Error('the dev server was closed')
      }
      if (Date.now() > deadline) {
        throw new SettleTimeout(`${await describe()} within ${eventTimeout} ms`)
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

  /** Events whose handling has not ended (a restart abandons its watcher's). */
  const unhandled = () =>
    reported.filter((event) => !event.handled && event.watcher === vite.watcher)

  const waitForHandling = () =>
    until(
      () => unhandled().length === 0,
      () =>
        `the dev server did not handle ${unhandled()
          .map((event) => `"${event.event} ${relativeOf(event.file)}"`)
          .join(', ')}`,
    )

  const barrierPaths = barrierFiles.map((relative) => path.join(root, relative))

  /** Waits until the watcher would report a change of any app file (chokidar's throttle passed). */
  const userPace = () =>
    until(
      () =>
        changeThrottled().every((throttled) =>
          barrierPaths.includes(throttled),
        ),
      () =>
        `the file watcher still drops changes of ${changeThrottled().join(', ')}`,
    )

  /** Waits for the watcher's initial scan (chokidar's private `_readyEmitted`). */
  const watcherReady = () =>
    until(
      () =>
        (vite.watcher as unknown as { _readyEmitted?: boolean })
          ._readyEmitted === true,
      () => 'the file watcher did not finish its initial scan',
    )

  async function appFiles() {
    const files = new Map<string, AppFile>()
    const visit = async (directory: string) => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const full = path.join(directory, entry.name)
        if (entry.isDirectory()) {
          if (!unwatchedDirectories.has(entry.name)) {
            await visit(full)
          }
        } else if (entry.isFile()) {
          try {
            const { mtimeMs } = await stat(full)
            files.set(relativeOf(full), {
              code: await readFile(full, 'utf8'),
              mtimeMs,
            })
          } catch {
            // Removed while reading
          }
        }
      }
    }
    await visit(root)
    return files
  }

  async function unreportedFiles() {
    const current = await appFiles()
    return [
      ...[...current.entries()]
        .filter(([relative, { code, mtimeMs }]) => {
          const reported = known.get(relative)
          return reported?.code !== code || reported.mtimeMs !== mtimeMs
        })
        .map(([relative]) => relative),
      ...[...known.keys()].filter((relative) => !current.has(relative)),
    ]
  }

  const waitForExpected = async () => {
    const missing = () =>
      expected.filter(
        ({ file: absolute, seq }) =>
          !reported.some(
            (event) => event.file === absolute && event.seq >= seq,
          ),
      )
    await until(
      () => missing().length === 0,
      () =>
        `the file watcher did not report the write of ${missing()
          .map(({ file: absolute }) => relativeOf(absolute))
          .join(', ')}`,
    )
    expected.length = 0
  }

  /** Changes a barrier file and waits until its event and everything before it was handled. */
  async function barrier() {
    await watcherReady()
    let barrierFile: string | undefined
    await until(
      () => {
        const throttled = changeThrottled()
        barrierFile = barrierPaths.find(
          (barrierPath) => !throttled.includes(barrierPath),
        )
        return barrierFile !== undefined
      },
      () => 'no barrier file the watcher reports a change of',
    )
    const seq = reported.length
    await writeFile(barrierFile!, String(++barrierCount))
    await until(
      () =>
        reported.some(
          (event) => event.file === barrierFile && event.seq >= seq,
        ),
      () => 'the file watcher did not report the barrier file',
    )
    await waitForHandling()
  }

  const throwFailure = () => {
    const failure = failures.shift()
    if (failure) {
      failures.length = 0
      throw failure
    }
  }

  /** `bundledDev`: waits for the dev engine's watcher on the written files it bundles, and its bundle. */
  async function settleBundle() {
    const from = writtenFrom ?? hmr.length
    writtenFrom = undefined
    /** Whether Vite's watcher watches a file (plugins may make it watch). */
    const watched = (absolute: string) =>
      path.dirname(absolute) in vite.watcher.getWatched()
    const missing = () =>
      expected.filter(
        ({ file: absolute, seq, devEngineSeq }) =>
          (bundledModules.has(absolute) &&
            !devEngineReports.slice(devEngineSeq).includes(absolute)) ||
          (watched(absolute) &&
            !reported.some(
              (event) => event.file === absolute && event.seq >= seq,
            )),
      )
    await until(
      () => missing().length === 0,
      () =>
        `the watchers did not report ${missing()
          .map(({ file: absolute }) => relativeOf(absolute))
          .join(', ')}`,
    )
    expected.length = 0
    await waitForHandling()
    throwFailure()
    await devEngine().ensureLatestBuildOutput()
    return hmr.slice(from)
  }

  async function settle() {
    if (devEngineWatching) {
      return settleBundle()
    }
    if (!watching) {
      throw new Error(
        'settle() and edit() need the file watcher and HMR, which a server with `server.hmr: false` runs without',
      )
    }
    const from = writtenFrom ?? hmr.length
    writtenFrom = undefined
    const settleDeadline = Date.now() + settleTimeout
    for (;;) {
      await waitForExpected()
      await waitForHandling()
      throwFailure()
      const before = events.length
      await barrier()
      // Files written before the barrier whose events come after it
      let pending: Array<string> = []
      await until(
        async () => {
          pending = await unreportedFiles()
          return pending.length === 0
        },
        () => `the file watcher did not report ${pending.join(', ')}`,
      )
      await waitForHandling()
      throwFailure()
      if (events.length === before) {
        break
      }
      if (Date.now() > settleDeadline) {
        throw new SettleTimeout(
          `the app's files keep changing ${settleTimeout} ms after settle() began: ${[
            ...new Set(events.slice(before).map((event) => event.file)),
          ].join(', ')}`,
        )
      }
    }
    return hmr.slice(from)
  }

  /** `hmr.length` at the first write since the last `settle()` (a write may be handled before it). */
  let writtenFrom: number | undefined

  async function write(files: Record<string, string | null>) {
    if (watching || devEngineWatching) {
      await userPace()
    }
    writtenFrom ??= hmr.length
    for (const [relative, code] of Object.entries(files)) {
      const absolute = file(relative)
      const exists = await lstat(absolute).then(
        () => true,
        () => false,
      )
      if (code === null) {
        if (exists) {
          expect(absolute)
          await rm(absolute, { force: true })
        }
        continue
      }
      expect(absolute)
      await saveAppFile(root, absolute, code)
    }
  }

  function environment(name: string) {
    const found = vite.environments[name]
    if (!found) {
      throw new Error(
        `no "${name}" environment (has ${Object.keys(vite.environments).join(', ')})`,
      )
    }
    return found
  }

  /**
   * The transforms each environment has in flight. Vite has no public API
   * for them: `waitForRequestsIdle()` only covers the first requests.
   */
  const pendingTransforms = () =>
    Object.values(vite.environments).flatMap((environment) => {
      const pending = (environment as unknown as { _pendingRequests?: unknown })
        ._pendingRequests
      if (!(pending instanceof Map)) {
        throw new Error(
          "the harness waits on Vite's in-flight transforms (`_pendingRequests`), which this version of Vite does not have",
        )
      }
      return [
        ...(pending as Map<string, { request: Promise<unknown> }>).values(),
      ]
    })

  async function idle() {
    const deadline = Date.now() + eventTimeout
    // Quiet for two turns: an ending transform may start its imports' pre-transforms
    for (let quiet = 0; quiet < 2; ) {
      await new Promise((resolve) => setImmediate(resolve))
      const pending = pendingTransforms()
      if (!pending.length) {
        quiet++
        continue
      }
      quiet = 0
      const left = deadline - Date.now()
      if (left <= 0) {
        throw new SettleTimeout(
          `the dev server still had ${pending.length} transforms in flight after ${eventTimeout} ms`,
        )
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        Promise.allSettled(pending.map(({ request }) => request)),
        new Promise((resolve) => {
          timer = setTimeout(resolve, left)
        }),
      ])
      clearTimeout(timer)
    }
  }

  async function transform(url: string, environmentName = 'client') {
    const result = await environment(environmentName).transformRequest(url)
    if (!result) {
      throw new Error(`${environmentName}: no module at ${url}`)
    }
    return result.code
  }

  /** Rolldown's dev engine (`bundledDev`); no public API awaits its output (vitejs/vite#22991). */
  const devEngine = () => {
    const client = vite.environments.client as
      | { bundledDev?: { devEngine: BundledDevEngine } }
      | undefined
    if (!client?.bundledDev) {
      throw new Error('the client is only bundled with `bundledDev`')
    }
    return client.bundledDev.devEngine
  }

  try {
    options.signal?.throwIfAborted()
    if (listen) {
      // Not `listen(0)`: Vite 8 would probe a free port, close it and bind it
      // later, and another process can take it meanwhile
      await vite.listen()
      options.signal?.throwIfAborted()
    }
    if (watching) {
      await watcherReady()
      options.signal?.throwIfAborted()
      for (const [relative, code] of await appFiles()) {
        known.set(relative, code)
      }
      options.signal?.throwIfAborted()
    }
  } catch (error) {
    await close()
    throw error
  }

  return {
    root,
    vite,
    file,
    get url() {
      return vite.resolvedUrls?.local[0]
    },
    read: (relative) => readFile(file(relative), 'utf8'),
    write,
    rename: async (from, to) => {
      if (watching || devEngineWatching) {
        await userPace()
      }
      writtenFrom ??= hmr.length
      const target = file(to)
      expect(file(from))
      expect(target)
      await mkdir(path.dirname(target), { recursive: true })
      await rename(file(from), target)
    },
    settle,
    edit: async (files) => {
      await write(files)
      return settle()
    },
    events,
    transform,
    load: async (url, loadOptions = {}) => {
      const environmentName = loadOptions.environment ?? 'client'
      const skip = loadOptions.skip ?? defaultLoadSkip
      const loaded: Record<string, string> = {}
      const queue = [url]
      while (queue.length) {
        const next = queue.shift()!
        if (next in loaded || skip.test(next)) {
          continue
        }
        loaded[next] = await transform(next, environmentName)
        const node =
          await environment(environmentName).moduleGraph.getModuleByUrl(next)
        for (const imported of node?.importedModules ?? []) {
          queue.push(imported.url)
        }
      }
      return loaded
    },
    idle,
    fetch: async (url) => {
      const base = vite.resolvedUrls?.local[0]
      if (!base) {
        throw new Error('fetch() needs a server started with `listen: true`')
      }
      const response = await fetch(new URL(url, base))
      return { status: response.status, body: await response.text() }
    },
    import: (url, environmentName = 'ssr') => {
      const runnable = environment(environmentName)
      if (!isRunnableDevEnvironment(runnable)) {
        throw new Error(`the "${environmentName}" environment is not runnable`)
      }
      return runnable.runner.import(url)
    },
    clientBundle: async (rebuilt = false) => {
      const engine = devEngine()
      if (rebuilt) {
        // (an event's rebuild sends the clients their update and leaves the
        // bundle as it was)
        await engine.ensureCurrentBuildFinish()
        engine.triggerFullBuild()
      }
      await engine.ensureLatestBuildOutput()
      if ((await engine.getBundleState()).lastBuildErrored) {
        throw new Error(
          `the client bundle failed:\n${logs.filter((log) => log.startsWith('error:')).join('\n')}`,
        )
      }
      return { ...clientOutput }
    },
    hmr,
    logs,
    diagnostics: channel.diagnostics,
    stop,
    close,
  }
}

/** Dependencies and the HMR clients, which no test inspects. */
const defaultLoadSkip = /\/node_modules\/|^\/@(vite|react-refresh)\b/

function hmrMessage(environment: string, args: Array<unknown>): HmrMessage {
  const payload: HotPayload =
    typeof args[0] === 'string'
      ? { type: 'custom', event: args[0], data: args[1] }
      : (args[0] as HotPayload)
  let paths: Array<string> = []
  if (payload.type === 'update') {
    paths = [...new Set(payload.updates.map((update) => update.path))]
  } else if (payload.type === 'full-reload') {
    paths = [payload.path ?? '*']
  } else if (payload.type === 'prune') {
    paths = payload.paths
  }
  return { environment, type: payload.type, paths, payload }
}

export function describeHmr(messages: Array<HmrMessage>): Array<string> {
  return messages.map((message) =>
    `${message.environment}: ${message.type} ${message.paths.join(', ')}`.trimEnd(),
  )
}

/**
 * Closes a Vite dev server once its dependency optimizer has nothing in
 * flight (`initState`, `scanProcessing`, no `deps*_temp_*` directory left).
 *
 * WORKAROUND(vite): Vite (seen on 8.3.4) does not await its dependency
 * optimizer on close, so removing the app fails (`ENOTEMPTY`) or a write
 * lands in the removed app. upstream: not filed (KNOWN-BUGS.md, "Upstream
 * issues"). It can go when `server.close()` awaits the optimizer: delete the
 * wait and keep `server.close()`.
 */
export async function closeViteServer(
  server: ViteDevServer,
  timeout = 20_000,
): Promise<void> {
  const cacheDir = server.config.cacheDir
  const busy = async () => {
    const optimizers = Object.values(server.environments).flatMap(
      (environment) =>
        environment.depsOptimizer ? [environment.depsOptimizer] : [],
    )
    await Promise.all(optimizers.map((optimizer) => optimizer.scanProcessing))
    if (
      optimizers.some((optimizer) => optimizer.initState === 'initializing')
    ) {
      return 'initializing'
    }
    let entries: Array<string> = []
    try {
      entries = readdirSync(cacheDir)
    } catch {
      // No cache directory: nothing was optimized
    }
    return entries.find((name) => /^deps.*_temp_/.test(name))
  }
  try {
    await vi.waitFor(
      async () => {
        const pending = await busy()
        if (pending) {
          throw new Error(
            `Vite's dependency optimizer was still busy (${pending} in ${cacheDir}) ${timeout} ms after the dev server was asked to close`,
          )
        }
      },
      { timeout, interval: 10 },
    )
  } finally {
    await server.close()
  }
}
