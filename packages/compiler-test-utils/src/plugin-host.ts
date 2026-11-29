/**
 * The public in-process plugin host: a user's Vite plugins on an app on
 * disk, driven through real Vite (no compiler internals). Server code runs
 * in the environment's module runner, client code in a Chromium run page
 * (`runClient`), edits settle through `./dev-server`, and `build` runs `vite
 * build` as the CLI does. Rsbuild counterpart: `./rsbuild-plugin-host`.
 */
import path from 'node:path'
import { createBuilder, mergeConfig } from 'vite'
import { runInPage } from './browser'
import {
  asBuildCommand,
  createApp,
  describeBuild,
  parsedModules,
  recordViteModules,
} from './build-harness'
import { createDevServer } from './dev-server'
import { openDiagnosticChannel } from './diagnostic-channel'
import { settleTimeoutIn } from './run-node'
import type { PageRun } from './browser'
import type {
  App,
  AppOptions,
  BuildResult,
  EmittedChunk,
  SourceMap,
} from './build-harness'
import type { DevServer, HmrMessage } from './dev-server'
import type { ChannelDiagnostic } from './diagnostic-channel'
import type { InlineConfig, Plugin, PluginOption } from 'vite'

export interface PluginHostApp {
  root: string
}

export interface PluginHostOptions extends AppOptions {
  /** The user's plugins, or a function of the app returning them (called per dev server and per build). */
  plugins: Array<PluginOption> | ((app: PluginHostApp) => Array<PluginOption>)
  /** Vite configuration merged over the host's, as a `vite.config` sets it. */
  config?: InlineConfig
  /** Starts a dev server (default `true`); build-only hosts set `false`, as a watcher would report the output. */
  serve?: boolean
  /** Serves client modules to `./browser` run pages (`runClient`), with an idle HMR client connected (`connectIdleHmrClient`). Default `false`. */
  client?: boolean
}

/** An emitted chunk of one environment of a build, with its code. */
export interface HostChunk extends EmittedChunk {
  /** Chunks this chunk loads on demand (`import()`). */
  dynamicImports: Array<string>
  code: string
  /** The chunk's source map, when the build emits one. */
  map?: SourceMap
  /** The modules the bundler put in the chunk, by resolved id. */
  moduleIds: Array<string>
}

export interface HostBuildEnvironment {
  outDir: string
  chunks: Array<HostChunk>
}

export interface HostBuild {
  /** Each environment that was built, by name (`client`, `ssr`, ...). */
  environments: Record<string, HostBuildEnvironment>
  /** Everything the build reported, on every channel. */
  diagnostics: Array<ChannelDiagnostic>
  /** The output of one environment as `describeBuild` describes it. */
  describe: (environment: string) => Promise<BuildResult>
}

/** A build that failed, with what it reported. A `SettleTimeout` is thrown as it is. */
export class HostBuildError extends Error {
  constructor(
    readonly cause: unknown,
    readonly diagnostics: Array<ChannelDiagnostic>,
  ) {
    super(
      `vite build failed: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    )
    this.name = 'HostBuildError'
  }
}

export interface PluginHost {
  root: string
  /** Absolute path of an app file. */
  file: (relative: string) => string
  /** The dev server (`serve` hosts). */
  dev: DevServer
  /** Imports a module in a server environment (default `ssr`) through its module runner. */
  importServer: (
    url: string,
    environment?: string,
  ) => Promise<Record<string, any>>
  /** The code an environment (default `client`) serves for a URL. */
  transform: (url: string, environment?: string) => Promise<string>
  /** Imports a client module in a run page and runs `script` (`module` in scope; JSON result). Needs `client: true`. */
  runClient: <T = unknown>(url: string, script?: string) => Promise<PageRun<T>>
  /** Writes app files (`null` deletes) and waits for the dev server's bounded outcome. */
  edit: (files: Record<string, string | null>) => Promise<Array<HmrMessage>>
  /** Everything the dev server reported since it started (`serve` hosts). */
  diagnostics: Array<ChannelDiagnostic>
  build: (options?: { config?: InlineConfig }) => Promise<HostBuild>
  /** Closes the dev server and removes the app. */
  close: () => Promise<void>
}

const hostPagePath = '/__plugin-host__/page.html'

const hostPageHtml = `<!doctype html>
<html>
  <head><meta charset="utf-8" /></head>
  <body><div id="root"></div></body>
</html>
`

/** Serves `hostPagePath`: an empty document the plugins transform (`transformIndexHtml`). */
function hostPagePlugin(): Plugin {
  return {
    name: 'plugin-host:page',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.url?.split('?')[0] !== hostPagePath) {
          next()
          return
        }
        try {
          const html = await server.transformIndexHtml(
            hostPagePath,
            hostPageHtml,
          )
          response.setHeader('Content-Type', 'text/html')
          response.end(html)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

/**
 * Connects an idle HMR client: Vite hands a full reload sent while no client
 * is connected to the next one, which would be the next run's page.
 */
async function connectIdleHmrClient(server: DevServer): Promise<() => void> {
  const url = new URL(server.url!)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('token', server.vite.config.webSocketToken)
  const socket = new WebSocket(url, 'vite-hmr')
  try {
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('message', (event) => {
        if (JSON.parse(String(event.data)).type === 'connected') {
          resolve()
        }
      })
      socket.addEventListener('error', () =>
        reject(new Error(`no HMR connection to ${server.url}`)),
      )
      socket.addEventListener('close', () =>
        reject(new Error(`the HMR connection to ${server.url} closed`)),
      )
    })
  } catch (error) {
    socket.close()
    throw error
  }
  return () => socket.close()
}

/** Records each environment's emitted chunks as the bundle is written. */
function outputRecorder(outputs: Record<string, HostBuildEnvironment>): Plugin {
  return {
    name: 'plugin-host:output',
    // Code as it is written, after every plugin's own hooks
    writeBundle: {
      order: 'post',
      handler(outputOptions, bundle) {
        const name = this.environment.name
        const outDir = path.resolve(
          this.environment.config.root,
          outputOptions.dir ?? this.environment.config.build.outDir,
        )
        const environment = (outputs[name] ??= { outDir, chunks: [] })
        for (const item of Object.values(bundle)) {
          if (item.type === 'chunk') {
            environment.chunks.push({
              fileName: item.fileName,
              isEntry: item.isEntry,
              imports: item.imports,
              dynamicImports: item.dynamicImports,
              code: item.code,
              moduleIds: item.moduleIds,
              ...(item.map && {
                map: JSON.parse(item.map.toString()) as SourceMap,
              }),
            })
          }
        }
      },
    },
  }
}

/** Writes an app and hosts `plugins` on it; resolves once the dev server watches it. */
export async function createPluginHost(
  options: PluginHostOptions,
): Promise<PluginHost> {
  const { plugins, config = {}, client = false, serve = true } = options
  const pluginsFor = (root: string) =>
    typeof plugins === 'function' ? plugins({ root }) : plugins
  const prefix = options.prefix ?? '.plugin-host-'

  let server: DevServer | undefined
  let app: App | undefined
  if (serve) {
    server = await createDevServer({
      ...options,
      prefix,
      plugins: ({ root }) => [
        ...pluginsFor(root),
        ...(client ? [hostPagePlugin()] : []),
      ],
      config,
      browser: client,
    })
  } else {
    app = await createApp({ ...options, prefix })
  }
  let disconnectIdle: (() => void) | undefined
  if (server && client) {
    try {
      options.signal?.throwIfAborted()
      disconnectIdle = await connectIdleHmrClient(server)
    } catch (error) {
      await server.close()
      throw error
    }
  }
  const root = server?.root ?? app!.root
  const devServer = () => {
    if (!server) {
      throw new Error('this plugin host serves nothing (`serve: false`)')
    }
    return server
  }
  const close = async () => {
    try {
      disconnectIdle?.()
      await server?.close()
    } finally {
      await app?.dispose()
    }
  }

  const host: PluginHost = {
    root,
    file: (relative) => path.join(root, relative),
    get dev() {
      return devServer()
    },
    get diagnostics() {
      return devServer().diagnostics
    },
    importServer: (url, environment = 'ssr') =>
      devServer().import(url, environment),
    transform: (url, environment = 'client') =>
      devServer().transform(url, environment),
    runClient: (url, script) => {
      const base = devServer().url!
      return runInPage({
        pageUrl: new URL(hostPagePath, base).href,
        moduleUrl: new URL(url, base).href,
        script,
      })
    },
    edit: (files) => devServer().edit(files),
    build: async (buildOptions = {}) => {
      const buildRoot = root
      const mode = 'production'
      const outputs: Record<string, HostBuildEnvironment> = {}
      const clientModules = parsedModules()
      const channel = openDiagnosticChannel()
      // As `vite build` runs: under the production `NODE_ENV`
      return asBuildCommand(
        'production',
        channel,
        async (): Promise<HostBuild> => {
          try {
            const builder = await createBuilder(
              mergeConfig(
                mergeConfig(
                  {
                    root: buildRoot,
                    configFile: false,
                    envDir: false,
                    publicDir: false,
                    mode,
                    clearScreen: false,
                    customLogger: channel.viteLogger(),
                    plugins: [
                      ...pluginsFor(buildRoot),
                      outputRecorder(outputs),
                      // The evidence of the client's dangling-name check
                      recordViteModules(clientModules, {
                        environment: 'client',
                      }),
                    ],
                  } satisfies InlineConfig,
                  config,
                ),
                buildOptions.config ?? {},
              ),
              // As the CLI: every environment when a plugin configures the app
              // builder, else the client
              null,
            )
            await builder.buildApp()
          } catch (error) {
            channel.close()
            throw (
              settleTimeoutIn(error) ??
              new HostBuildError(error, [...channel.diagnostics])
            )
          }
          channel.close()
          const diagnostics = [...channel.diagnostics]
          return {
            environments: outputs,
            diagnostics,
            describe: async (name) => {
              const environment = outputs[name]
              if (!environment) {
                throw new Error(
                  `no "${name}" environment was built (built: ${Object.keys(outputs).join(', ') || 'none'})`,
                )
              }
              const chunks = environment.chunks
              return describeBuild({
                bundler: 'vite',
                env: name === 'client' ? 'client' : 'ssr',
                mode,
                root: buildRoot,
                outDir: environment.outDir,
                chunks: chunks.map(({ fileName, isEntry, imports }) => ({
                  fileName,
                  isEntry,
                  imports,
                })),
                sourcemap: chunks.some((chunk) => chunk.map !== undefined),
                ...(name === 'client' && { parsedModules: clientModules }),
                warnings: diagnostics.filter(
                  (diagnostic) => diagnostic.severity === 'warning',
                ),
                consoleMessages: [],
                dispose: async () => {},
              })
            },
          }
        },
      )
    },
    close,
  }
  return host
}
