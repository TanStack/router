/**
 * Vite host of the router compiler (see the compiler README, "Hosts"): one native plugin per
 * compiler instance with hook filters (and a second one reporting a route
 * file under `node_modules`, which the filters leave out). `transform`
 * compiles every id of a route module it is handed text for (the env id and
 * the derived `?tsr-split=` ids alike, from the text the bundler hands it, so upstream
 * transforms and maps apply to every id); `resolveId` resolves the owned-query
 * specifiers of the glue without touching the file system; `watchChange`
 * is the one invalidation operation; diagnostics go through the warning
 * ledger to `this.warn`. Dev or build is the bundler's command, never
 * `process.env.NODE_ENV`, which is unset or wrong in many setups.
 */
import path from 'node:path'
import {
  OWNED_QUERY_RE,
  SAME_FILE_SPECIFIER_RE,
  SCRIPT_ASSET_QUERY_RE,
  ViteRunSessions,
  displayPath,
  fileChanged,
  identify,
  isFinalBuild,
  loadDerivedSource,
  normalizePath,
  readersHotUpdate,
  readersWatchChange,
  rebuildStarts,
  releaseEnvironment,
  reloadFiles,
  resolveSameFileSpecifier,
  viteLog,
  watchDependencies,
  withOwnSourcesNamedByFile,
} from '@tanstack/router-utils/compiler'
import { resolvePluginConfig } from '../core/config'
import {
  changedRoutePaths,
  contextInternals,
  onRoutesChanged,
} from '../core/router-plugin-context'
import {
  DEPENDENCY_ID_RE,
  RouterCompiler,
  SCRIPT_ID_RE,
  dependencyRouteFileWarning,
} from './session'
import type { RouterPluginContext } from '../core/router-plugin-context'
import type { Config, RouterPluginOptions } from '../core/config'
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'

const CODE_SPLITTER_PLUGIN_NAME =
  'tanstack-router:code-splitter:compile-reference-file'

/**
 * The text of a route file's own route (the route factories' calls, as
 * the Babel splitter's transform filter read them, or the router package a route imports
 * its constructor from, whatever local name it gives it): of the dependency
 * modules, only those holding it reach the hook that reports a route file
 * under `node_modules`.
 */
const ROUTE_FACTORY_CALL_RE = [
  /\bcreate(?:Lazy)?FileRoute\s*\(/,
  /\bcreateRootRoute\s*\(/,
  /\bcreateRootRouteWithContext\s*(?:<|\()/,
  /@tanstack\/(?:react|solid|vue)-router["']/,
]

type TransformationPluginInfo = {
  pluginNames: Array<string>
  pkg: string
  usage: string
}

/**
 * JSX transformation plugins grouped by framework.
 * These plugins must come AFTER the TanStack Router plugin in the Vite config.
 */
const TRANSFORMATION_PLUGINS_BY_FRAMEWORK: Record<
  string,
  Array<TransformationPluginInfo>
> = {
  react: [
    {
      // Babel-based React plugin
      pluginNames: ['vite:react-babel', 'vite:react-refresh'],
      pkg: '@vitejs/plugin-react',
      usage: 'react()',
    },
    {
      // SWC-based React plugin
      pluginNames: ['vite:react-swc', 'vite:react-swc:resolve-runtime'],
      pkg: '@vitejs/plugin-react-swc',
      usage: 'reactSwc()',
    },
    {
      // OXC-based React plugin (deprecated but should still be handled)
      pluginNames: ['vite:react-oxc:config', 'vite:react-oxc:refresh-runtime'],
      pkg: '@vitejs/plugin-react-oxc',
      usage: 'reactOxc()',
    },
  ],
  solid: [
    {
      pluginNames: ['solid'],
      pkg: 'vite-plugin-solid',
      usage: 'solid()',
    },
  ],
}

/** The plugin's state of one build run or dev server (`ViteRunSessions`). */
interface Session {
  compiler: RouterCompiler
  /** The plugin's options, resolved against the run's root. */
  config: Config
  server: ViteDevServer | null
  /** Vite's bundled dev (`experimental.bundledDev`): Rolldown's transform context maps no `loc`, and no `hotUpdate` comes. */
  bundledDev: boolean
  /** Stops the session's route registry listener (a dev server's). */
  unsubscribe: () => void
}

/**
 * A compiled module's `meta`: the route registry digest of its file it was
 * compiled against (`shouldTransformCachedModule`), under a key of each
 * instance's own (Rollup merges a transform's `meta` into the module's
 * shallowly: another instance's entry stays).
 */
type RouteMeta = Record<string, string | null | undefined>

const routeMetaKey = (compiler: RouterCompiler) =>
  `tanstackRouter:${compiler.routesDirectory}`

/**
 * The router compiler as Vite plugins: route splitting (`autoCodeSplitting`)
 * and route HMR (`codeSplittingOptions.addHmr`, dev client envs only), and
 * the report of a route file under `node_modules`, which it leaves out.
 */
export function createRouterCompilerVitePlugin(
  options: RouterPluginOptions = {},
  routerPluginContext: RouterPluginContext,
): Array<Plugin> {
  // a context the factory didn't make fails here, not in the build
  contextInternals(routerPluginContext)
  const sessions = new ViteRunSessions<Session, ResolvedConfig, ViteDevServer>(
    (config, server) => {
      const userConfig = resolvePluginConfig(options, config.root)
      const s: Session = {
        // (a compiler per run: its warnings print once per file per run)
        compiler: new RouterCompiler({
          context: routerPluginContext,
          config: userConfig,
          root: config.root,
          bundler: 'vite',
          mode: config.command === 'build' ? 'build' : 'dev',
        }),
        config: userConfig,
        server,
        bundledDev:
          config.command === 'serve' &&
          !!(config.experimental as { bundledDev?: boolean } | undefined)
            ?.bundledDev,
        unsubscribe: () => {},
      }
      if (!server) {
        // (`build --watch`: its rebuild plans every module again)
        return s
      }
      // a registry change (the generator published new route ids) re-plans
      // the route modules concerned
      s.unsubscribe = onRoutesChanged(routerPluginContext, (next, previous) => {
        const files = changedRoutePaths(next, previous).map(normalizePath)
        // the readers of the entries that changed, and the files whose
        // entry changed (the route gate decides before any compile: no
        // plan of a file it skipped read the registry), built again
        const { caches, registry } = s.compiler
        const keys = caches.readers!.registryChanged(caches, registry)
        for (const environment of Object.values(server.environments)) {
          reloadFiles(environment, files, keys, '[tanstack-router]')
        }
      })
      return s
    },
    '[tanstack-router] the router plugin',
  )

  const plugin: Plugin = {
    name: CODE_SPLITTER_PLUGIN_NAME,
    enforce: 'pre',

    config(userViteConfig, { command }) {
      if (command !== 'serve') {
        return undefined
      }
      const userConfig = resolvePluginConfig(
        options,
        path.resolve(userViteConfig.root ?? process.cwd()),
      )
      if (userConfig.codeSplittingOptions?.addHmr === false) {
        return undefined
      }
      // The dev-only route HMR block imports the framework's `/hmr` subpath,
      // which no source file imports: pre-bundle it with the package rather
      // than discovering it on the first route module (a re-optimization and
      // a page reload).
      return {
        optimizeDeps: {
          include: [`@tanstack/${userConfig.target}-router/hmr`],
        },
      }
    },

    configResolved(config) {
      const userConfig = resolvePluginConfig(options, config.root)

      // Validate plugin order - router must come before JSX transformation
      // plugins. Only route splitting needs the route file's source: without
      // it (`autoCodeSplitting: false`) the route HMR block is appended to
      // whatever the framework plugin emitted, so the order is free.
      if (!userConfig.autoCodeSplitting) {
        return
      }
      const routerPluginIndex = config.plugins.findIndex(
        (p) => p.name === CODE_SPLITTER_PLUGIN_NAME,
      )
      if (routerPluginIndex === -1) {
        return
      }
      const frameworkPlugins =
        TRANSFORMATION_PLUGINS_BY_FRAMEWORK[userConfig.target]
      if (!frameworkPlugins) {
        return
      }
      for (const transformPlugin of frameworkPlugins) {
        const transformPluginIndex = config.plugins.findIndex((p) =>
          transformPlugin.pluginNames.includes(p.name),
        )
        if (
          transformPluginIndex !== -1 &&
          transformPluginIndex < routerPluginIndex
        ) {
          throw new Error(
            `Plugin order error: '${transformPlugin.pkg}' is placed before '@tanstack/router-plugin'.\n\n` +
              `The TanStack Router plugin must come BEFORE JSX transformation plugins.\n\n` +
              `Please update your Vite config:\n\n` +
              `  plugins: [\n` +
              `    tanstackRouter(),\n` +
              `    ${transformPlugin.usage},\n` +
              `  ]\n`,
          )
        }
      }
    },

    applyToEnvironment(environment) {
      const start = `tanstack-start:compiler:${environment.name}`
      if (
        environment.getTopLevelConfig().plugins.some((p) => p.name === start)
      ) {
        throw new Error(
          '`tanstackStart()` already includes `tanstackRouter()`: remove `tanstackRouter()` from your Vite config and pass its options to `tanstackStart({ router })`.',
        )
      }
      const only = resolvePluginConfig(
        options,
        environment.getTopLevelConfig().root,
      ).plugin?.vite?.environmentName
      return !only || only === environment.name
    },

    // a builder's run (before any other plugin builds an environment; Vite 7+)
    buildApp: {
      order: 'pre',
      handler(builder) {
        sessions.ofRun(builder.environments, builder.config, null)
        return Promise.resolve()
      },
    },

    configureServer(viteServer) {
      sessions.ofRun(viteServer.environments, viteServer.config, viteServer)
    },

    buildStart() {
      const { compiler } = sessions.of(this.environment)
      if (compiler.mode === 'build' && this.meta.watchMode) {
        // a watch rebuild compiles every module again (Rolldown runs every
        // `load` and `transform`): each plans again
        rebuildStarts(compiler.caches, this.environment.name)
      }
    },

    /**
     * A watch rebuild on Rollup (Vite 6/7) reuses the transform of a module
     * whose text is unchanged. What the route registry says of its file
     * decides its compile too (a virtual route config edit makes an
     * imported module a route, to split, or no route again): a module whose
     * file's registry digest moved since its compile is transformed again.
     * Otherwise it answers nothing: Rollup takes the first plugin's answer,
     * and a later plugin (another instance, Vite's own) decides too.
     * Rolldown (Vite 8) transforms every module again and never calls it.
     */
    shouldTransformCachedModule({ id, meta }) {
      const { compiler } = sessions.of(this.environment)
      if (!compiler.wants(id)) {
        return null
      }
      const compiled = (meta as RouteMeta)[routeMetaKey(compiler)] ?? null
      return (
        compiled !==
          compiler.registry.digestFor(normalizePath(identify(id).path)) || null
      )
    },

    /**
     * A dev server calls it when it closes (or restarts): its session stops
     * listening. A build's environment is finished: its plans go before the
     * next environment builds.
     */
    closeBundle() {
      const environment = this.environment
      const s = sessions.peek(environment)
      if (!s) {
        return
      }
      s.unsubscribe()
      if (
        s.compiler.mode === 'build' &&
        isFinalBuild(environment.config.build)
      ) {
        releaseEnvironment(s.compiler.caches, environment.name)
      }
    },

    // a split chunk's map names the route file, not `route.tsx?tsr-split=…`
    outputOptions(options) {
      return withOwnSourcesNamedByFile(options)
    },

    resolveId: {
      filter: { id: SAME_FILE_SPECIFIER_RE },
      handler(source, importer) {
        return resolveSameFileSpecifier(source, importer)
      },
    },

    transform: {
      // a dependency's modules never cross into JS (`DEPENDENCY_ID_RE`)
      filter: {
        id: {
          include: SCRIPT_ID_RE,
          exclude: [SCRIPT_ASSET_QUERY_RE, DEPENDENCY_ID_RE],
        },
      },
      async handler(code, id) {
        const { compiler, bundledDev } = sessions.of(this.environment)
        const environment = this.environment
        // (read before the compile, which reads the registry)
        const routeDigest = compiler.registry.digestFor(
          normalizePath(identify(id).path),
        )
        const meta: RouteMeta = { [routeMetaKey(compiler)]: routeDigest }
        const result = await compiler.transform({
          id,
          code,
          env: { name: environment.name, type: environment.config.consumer },
          wantMap:
            compiler.mode === 'dev' ||
            environment.config.build.sourcemap !== false,
        })
        if (result.kind === 'pass') {
          // (a module without the record reads as compiled against null)
          return routeDigest === null ? null : { meta }
        }
        if (result.kind === 'empty') {
          return { code: result.code, map: result.map, meta }
        }
        const { output: out, file, path } = result
        watchDependencies(this, out, file)
        const name = displayPath(path, compiler.host.root)
        // Vite's dev transform context maps `loc`; bundled dev's (Rolldown's) does not
        const dev = compiler.mode === 'dev' && !bundledDev
        compiler.report(out, file, code, {
          error: (d, at) =>
            this.error(viteLog(d.message, at, code, name, path, dev)),
          warn: (d, at) =>
            this.warn(viteLog(d.message, at, code, name, path, dev)),
        })
        if (result.unchanged) {
          return { meta }
        }
        return { code: out.code, map: out.map, meta }
      },
    },

    /**
     * The event compared once for every environment by the reader map, this
     * environment's readers whose answers changed handed to Vite with the
     * event's own modules (those the file's current plan produces).
     */
    hotUpdate(ctx) {
      const s = sessions.of(this.environment)
      const { file, modules, type } = ctx
      const kind =
        type === 'update' ? 'change' : type === 'create' ? 'add' : 'unlink'
      return readersHotUpdate(
        this.environment,
        s.compiler.caches,
        { path: normalizePath(file), kind },
        modules,
        ctx,
        () => s.compiler.host,
      )
    },

    // where Vite calls no `hotUpdate`: a build's watcher (`vite build
    // --watch`), bundled dev and a dev server without HMR. A dev server
    // compares the event once, from one environment the plugin applies to
    // (each one's hook is called: `perEnvironmentWatchChangeDuringDev`),
    // for all of them
    perEnvironmentWatchChangeDuringDev: true,
    async watchChange(id, { event }) {
      const s = sessions.of(this.environment)
      const kind =
        event === 'update' ? 'change' : event === 'create' ? 'add' : 'unlink'
      const change = { path: normalizePath(id), kind } as const
      if (this.environment.mode !== 'dev') {
        fileChanged(s.compiler.caches, change)
        return
      }
      const environments = Object.values(s.server?.environments ?? {})
      const watching =
        s.config.plugin?.vite?.environmentName ?? environments[0]?.name
      if (
        (!s.bundledDev && s.server?.config.server.hmr !== false) ||
        this.environment.name !== watching
      ) {
        return
      }
      await readersWatchChange(
        environments,
        s.compiler.caches,
        change,
        () => s.compiler.host,
      )
    },
  }

  /**
   * A route file under `node_modules` is not compiled (the transform's
   * filter leaves dependencies out, as the webpack/Rspack loader rule does):
   * the build or dev server warns once per such file. Only dependency
   * modules with a route factory's call or the router package in their text
   * reach the handler.
   */
  const dependencyRouteFiles: Plugin = {
    name: 'tanstack-router:code-splitter:dependency-route-files',
    enforce: 'pre',
    applyToEnvironment: plugin.applyToEnvironment,
    transform: {
      filter: {
        id: { include: DEPENDENCY_ID_RE, exclude: SCRIPT_ASSET_QUERY_RE },
        code: { include: ROUTE_FACTORY_CALL_RE },
      },
      handler(_code, id) {
        const { compiler } = sessions.of(this.environment)
        // (Vite before 6.3 calls a hook without reading its filter)
        if (
          !DEPENDENCY_ID_RE.test(id) ||
          !compiler.appliesTo(this.environment.config.consumer)
        ) {
          return null
        }
        const identity = identify(id)
        const file = normalizePath(identity.path)
        if (identity.lang === null || !compiler.routeEntry(file)) {
          return null
        }
        const message = dependencyRouteFileWarning(
          displayPath(file, compiler.host.root),
        )
        if (compiler.warnings.once(file, { message })) {
          this.warn(message)
        }
        return null
      },
    },
  }
  /**
   * A split chunk's id (`route.tsx?tsr-split=…`) loads the route file's text
   * after every other plugin's `load` (`enforce: 'post'`): a loader plugin
   * that loads the route file under every id gives the chunk its text, as it
   * gives the route module. A hook-level `order: 'post'` would run after
   * Vite 6/7's `vite:load-fallback`, which cuts a project path at its `#`.
   */
  const derivedSource: Plugin = {
    name: 'tanstack-router:code-splitter:derived-source',
    enforce: 'post',
    applyToEnvironment: plugin.applyToEnvironment,
    load: {
      filter: { id: OWNED_QUERY_RE },
      handler(id) {
        return sessions.of(this.environment).compiler.wants(id)
          ? loadDerivedSource(this, id)
          : null
      },
    },
  }
  return [plugin, dependencyRouteFiles, derivedSource]
}
