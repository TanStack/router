/**
 * Start's Vite host of the compiler core (see the core's README.md,
 * "Hosts"): per Start env, `enforce: 'pre'` plugins (the env's own, and those
 * of its dependency scripts; derived ids load their file's text in an
 * `enforce: 'post'` one, after the app's loaders) compiling every id they are
 * handed text for through ONE `compileModule` (env and derived ids alike)
 * with the planners in the core's fixed order — `start-env`, `hydrate`,
 * `router`, `import-edges` — the one
 * invalidation operation on `hotUpdate`, the server-fn registry shared by
 * the envs, the dev lookup and production resolver modules, the custom-id
 * patching at `renderChunk`, and import protection's host side (edge
 * modules, dev reports, build chunk lists and reports, the late pass for non-JS
 * importers).
 *
 * The plugins share one `ViteCompilerState` (`compiler-state.ts`: the
 * options, and the session of each build run or dev server with the hooks'
 * state). This file holds the run plugin and each environment's compiler
 * plugins; beside it: `script-transform.ts` (the transforms' handler),
 * `invalidation.ts` (file events), `handler-reach.ts` (the RSC provider's
 * handler reach), `virtual-waits.ts` (a build's waits on virtual texts),
 * `late-pass-plugin.ts` and `server-fn-plugins.ts` (dev lookup, forward,
 * resolver).
 */
import path from 'node:path'
import {
  ASSET_QUERY_RE,
  OutputBuilder,
  SAME_FILE_SPECIFIER_RE,
  SCRIPT_ASSET_QUERY_RE,
  SourceText,
  fileChanged,
  identify,
  loadDerivedSource,
  normalizePath,
  plainId,
  readersHotUpdate,
  readersWatchChange,
  realId,
  rebuildStarts,
  resolveSameFileSpecifier,
  watchLoadedFile,
  withOwnSourcesNamedByFile,
} from '@tanstack/router-utils/compiler'
import { VIRTUAL_MODULES } from '@tanstack/start-server-core/virtual-modules'
import { VITE_ENVIRONMENT_NAMES } from '../constants'
import { resolveRegistrySpecifier } from '../server-fns/resolver'
import { NO_CODE_FILE_RE, SCRIPT_ID_RE } from '../compiler/scope'
import { resolveViteEdgeModuleId } from '../import-protection/edge-modules'
import { viteDevNodeGraph } from '../import-protection/graph-trace'
import { heldIn } from '../import-protection/session'
import {
  rolldownMocksInChunks,
  rolldownNodeGraph,
} from '../import-protection/chunk-lists'
import { isBytesId } from '../import-protection/rules'
import { scriptTransform } from './script-transform'
import {
  optimizedDependency,
  quietsOptimizer,
  watchesSentinel,
} from './compiler-state'
import { compileHandlerReach } from './handler-reach'
import {
  changeKindOf,
  devHosts,
  invalidateRemoved,
  keptByVite,
} from './invalidation'
import { latePassPlugin, latePassTakes } from './late-pass-plugin'
import { resolvedVirtualId } from './createVirtualModule'
import {
  devLookupPlugin,
  forwardPlugin,
  providerListPlugin,
  resolverPlugin,
} from './server-fn-plugins'
import type {
  DevEnvironment,
  Environment,
  Plugin,
  PluginOption,
  Rollup,
} from 'vite'
import type { ViteCompilerState, ViteStartEnvironment } from './compiler-state'

/** Specifiers of import protection's edge modules. */
const IP_SPECIFIER_RE = /tanstack-start-ip:/
/** The server-fn resolver module's id. */
const SERVER_FN_RESOLVER_ID = resolvedVirtualId(
  VIRTUAL_MODULES.serverFnResolver,
)

/** The start of a Git LFS pointer file (Vite inlines none). */
const GIT_LFS_PREFIX = Buffer.from('version https://git-lfs.github.com')

/**
 * The module a denied asset id loads as, in the language Vite loads it
 * in (its CSS and JSON plugins: case-sensitive, as theirs): an empty
 * stylesheet or object, else the mock (a query that makes the file a
 * script's value, `?raw`, `?url`, `?worker`: the mock too).
 */
function assetMock(id: string, mock: string): string {
  if (SCRIPT_ASSET_QUERY_RE.test(id)) {
    return mock
  }
  const { path } = identify(id)
  return /\.(?:css|less|sass|scss|styl|stylus|pcss|postcss|sss)$/.test(path)
    ? ''
    : path.endsWith('.json')
      ? '{}'
      : mock
}

export function startCompilerPlugin(state: ViteCompilerState): PluginOption {
  return [
    runPlugin(state),
    ...state.opts.environments.flatMap((env) => envCompilerPlugins(state, env)),
    latePassPlugin(state),
    devLookupPlugin(state),
    forwardPlugin(state),
    resolverPlugin(state),
    providerListPlugin(state),
  ]
}

/**
 * The transform filters of the resolved config, and the session of a
 * builder's run: Start's `buildApp` comes before any other (plugin-rsc's and
 * nitro's build the environments; Start's own config `buildApp` too).
 */
function runPlugin(state: ViteCompilerState): Plugin {
  return {
    name: 'tanstack-start:compiler:run',
    // after the other plugins' (it reads what they set): `build --watch`: a
    // server environment watches the sentinel; with import protection on,
    // the client inlines no file it may deny (else the app's limit, by
    // Vite's rule: a number's limit skips a Git LFS pointer)
    configEnvironment: {
      order: 'post',
      handler(name, config) {
        const type = state.envOf(name)?.type
        if (type === 'server') {
          return watchesSentinel(config.build?.watch) ?? undefined
        }
        if (
          type !== 'client' ||
          state.opts.getConfig().startConfig.importProtection?.enabled === false
        ) {
          return undefined
        }
        const limit = config.build?.assetsInlineLimit
        return {
          build: {
            assetsInlineLimit: (file: string, content: Buffer) =>
              state.keepsAssetFile(file, content)
                ? false
                : typeof limit === 'function'
                  ? limit(file, content)
                  : limit === undefined
                    ? undefined
                    : content.length < Number(limit) &&
                      !content
                        .subarray(0, GIT_LFS_PREFIX.length)
                        .equals(GIT_LFS_PREFIX),
          },
        }
      },
    },
    configResolved(config) {
      state.configure(config)
    },
    // Vitest's disk cache keys a module by its own text and the config; a
    // module whose output Start derives from other modules isn't cached:
    // Vitest runs its compile again (a key of the files a transform read:
    // vitest-dev/vitest#12205).
    // Vitest 4.1 names the hook `experimental_defineCacheKeyGenerator`
    configureVitest(context) {
      const vitest: Partial<typeof context> = context
      const defineCacheKeyGenerator =
        vitest.defineCacheKeyGenerator ??
        vitest.experimental_defineCacheKeyGenerator
      defineCacheKeyGenerator?.(({ environment, id, sourceCode }) =>
        derivesFromOthers(state, environment, id, sourceCode)
          ? false
          : undefined,
      )
    },
    buildApp: {
      order: 'pre',
      handler(builder) {
        state.sessionOfRun(builder.environments, builder.config, null)
        return Promise.resolve()
      },
    },
  }
}

/**
 * Whether Start derives the output of the module `id` of `environment`, whose
 * text is `code`, from other modules: a script the compiler compiles (it reads
 * the modules it imports), a module the late pass takes (likewise), the
 * client's route tree (it reads the route files).
 */
function derivesFromOthers(
  state: ViteCompilerState,
  environment: Environment,
  id: string,
  code: string,
): boolean {
  if (!state.envNames.has(environment.name)) {
    return false
  }
  if (
    environment.name === VITE_ENVIRONMENT_NAMES.client &&
    state.opts.isClientRouteTree(id)
  ) {
    return true
  }
  return SCRIPT_ID_RE.test(id)
    ? state.compiles(environment, id, code)
    : latePassTakes(environment, id)
}

/** An environment's compiler plugin, and the two of its dependency scripts. */
function envCompilerPlugins(
  state: ViteCompilerState,
  env: ViteStartEnvironment,
): Array<Plugin> {
  // (Vite calls a dev server's `watchChange` in the client environment)
  const watches = env.name === state.watchingEnv
  const compileTransform = scriptTransform(state, env, 'main')
  const plugin: Plugin = {
    name: `tanstack-start:compiler:${env.name}`,
    enforce: 'pre',
    applyToEnvironment(e) {
      return e.name === env.name
    },
    configureServer(viteServer) {
      const s = state.sessionOfRun(
        viteServer.environments,
        viteServer.config,
        viteServer,
      )
      const environment = viteServer.environments[env.name]
      if (environment) {
        // each environment loads the virtual ids it resolved (Vite runs a
        // plugin's `buildStart` only for the client environment in dev)
        s.virtualLoaders.set(env.name, async (id) => {
          const loaded = await environment.pluginContainer.load(id)
          if (loaded === null || loaded === undefined) {
            return null
          }
          return typeof loaded === 'string' ? loaded : loaded.code
        })
      }
      if (s.start.ip && environment) {
        const ipEnv = s.start.ip.env(env.name)
        const entries = state.entriesOf(s)
        const ip = s.start.ip
        ipEnv.graph = viteDevNodeGraph(
          (name) => viteServer.environments[name]?.moduleGraph,
          (name) => ip.edgesOf(name),
          (id) => entries.has(id),
        )
        const reporter = ipEnv.useDevReporter({
          warn: (message) => environment.logger.warn(message),
        })
        s.disposers.push(() => reporter.close())
      }
    },
    async buildStart() {
      const s = state.sessionOf(this.environment)
      if (this.environment.mode === 'build') {
        s.virtualLoaders.set(
          env.name,
          async (id) => (await this.load({ id })).code,
        )
      }
      if (this.environment.mode === 'build' && this.meta.watchMode) {
        s.start.ip?.env(env.name).beginBuild()
        // the build embeds the client build afresh, and compiles every
        // module again (Rolldown's watch rebuilds run every `load` and
        // `transform`): each plans again, and what it read of a virtual
        // module (no file event names one) loads again. A known limit: this
        // relies on Rolldown's full rebuilds (1.3.4, also with Vite's
        // `experimental.incrementalBuild`); an incremental watch build that
        // skips an unchanged module's hooks would keep that module's
        // output of the previous build, also when a module it read changed
        s.embedded.delete(env.name)
        rebuildStarts(s.start.caches, env.name)
        s.watching.add(env.name)
      }
      if (this.environment.mode === 'build' && env.type === 'client') {
        if (!this.meta.watchMode) {
          // a new build: the registry of the previous one is gone (the
          // client builds first; under RSC the rsc provider built before
          // it and allocated its entries first: deterministic, not
          // client-first). A rebuild of `build --watch` keeps it: the
          // server environment rebuilds at the same time and reads it,
          // while the compiles replace their modules' functions (a
          // deleted file's leave at `watchChange`)
          s.start.registry.clear()
        }
      }
      if (
        this.environment.mode === 'build' &&
        state.isSeparateProvider(env) &&
        !(await state.isScanBuild(this.environment))
      ) {
        await compileHandlerReach(
          s,
          env,
          state.hostFor(s, this.environment, (source, imp) =>
            this.resolve(source, imp),
          ),
        )
      }
    },
    closeWatcher() {
      state.closeWatcher(this.environment)
    },
    buildEnd(error) {
      // (a failed build's module list is partial: its records stay)
      if (error || this.environment.mode !== 'build' || !this.meta.watchMode) {
        return
      }
      const s = state.sessionOf(this.environment)
      // an importer this rebuild no longer holds asks for nothing (its
      // module is not compiled again: its records would stay)
      s.start.ip?.env(env.name).hold(heldIn(this.getModuleIds()))
      if (env.type === 'client') {
        // a rebuild keeps the registry (a new build cleared it): the
        // functions the client references are those of the modules this
        // build bundles (the server's resolver gates on them)
        const graph = new Set<string>()
        for (const id of this.getModuleIds()) {
          graph.add(identify(id).canonicalId)
        }
        s.start.registry.retain(env.name, graph)
      }
    },
    /**
     * A build outside watch mode that is no scan (plugin-rsc analyses the
     * rsc and ssr environments first and builds them again) is the
     * environment's last: its compiler
     * state is released before the next environment builds. What later
     * environments read stays in the session: the server-fn registry and id
     * allocator, the raw facts, the warnings ledger. A dev server calls it
     * when it closes (or restarts).
     */
    async closeBundle() {
      if (this.environment.mode !== 'build') {
        state.closeServer(this.environment)
      } else if (
        !this.environment.config.build.watch &&
        !(await state.isScanBuild(this.environment))
      ) {
        state.sessionOf(this.environment).start.release(env.name)
      }
    },
    resolveId: {
      filter: { id: [SAME_FILE_SPECIFIER_RE, IP_SPECIFIER_RE] },
      handler(source, importer) {
        const edge = resolveViteEdgeModuleId(source)
        if (edge !== null) {
          // an importer's request for an edge module comes from its
          // transformed code (import analysis, or Rolldown): the import
          // survived the TypeScript transform, and `allowImport` decides
          // before the module loads; a pending violation it does not allow
          // is reported, and `error` fails the importer's import analysis
          const ip =
            importer === undefined
              ? null
              : state.sessionOf(this.environment).start.ip
          const ipEnv = ip?.env(env.name) ?? null
          const confirmation = ipEnv?.confirm(edge) ?? null
          if (confirmation === null) {
            return edge
          }
          return confirmation.then(async (error) => {
            if (error) {
              throw error
            }
            // an allowed import of a pre-bundled dependency gets its bundle,
            // as its other importers do (a re-export of its source entry
            // would load a second copy, without Vite's CommonJS interop)
            const allowed = ipEnv!.allowedImport(edge)
            if (allowed === null) {
              return edge
            }
            // a dependency the optimizer hasn't met: the analysis registers
            // none (`optimizerQuietResolve`) and Vite's import analysis sees
            // only this edge, so the import's own resolve registers it
            if (
              bundleOf(this.environment, allowed.target) === null &&
              quietsOptimizer(this.environment)
            ) {
              await this.resolve(allowed.specifier, importer)
            }
            return bundleOf(this.environment, allowed.target) ?? edge
          })
        }
        const named =
          resolveSameFileSpecifier(source, importer) ??
          // the resolver module imports each entry's provider module
          (importer === SERVER_FN_RESOLVER_ID
            ? resolveRegistrySpecifier(source)
            : null)
        if (named !== null) {
          // a vouched import of a pre-bundled dependency: its bundle, as its
          // other importers get it, lifting what the import lifts
          return (
            (importer !== undefined &&
              identify(named).real !== null &&
              bundleOf(this.environment, named)) ||
            named
          )
        }
        return null
      },
    },
    load: {
      filter: {
        // (a vouched id too: Vite's own load cuts a `#` of its path; the
        // assets only on a client: a server denies no file's bytes)
        id: [
          IP_SPECIFIER_RE,
          SAME_FILE_SPECIFIER_RE,
          ...(env.type === 'client' ? [ASSET_QUERY_RE, NO_CODE_FILE_RE] : []),
        ],
      },
      async handler(id) {
        const s = state.sessionOf(this.environment)
        if (IP_SPECIFIER_RE.test(id)) {
          const load = s.start.ip?.load(id)
          return load
            ? { code: load.code, moduleSideEffects: load.moduleSideEffects }
            : null
        }
        if (s.start.ip && isBytesId(s.start.ip.config, id)) {
          // never compiled (the transform filters exclude it), and an
          // import the compiler does not read may have brought it here:
          // a denied file's text is served as its mock
          const kept = keptByVite(this.environment, id)
          const answered = await s.start.transform(
            { moduleType: 'asset', id, env },
            () =>
              state.hostFor(s, this.environment, (source, imp) =>
                this.resolve(source, imp),
              ),
          )
          await state.applyAnswer(s, env, id, null, answered, kept)
          const { outcome } = answered
          if (outcome.kind === 'failed' && outcome.error) {
            this.error(outcome.error)
          }
          if (outcome.kind !== 'mock') {
            return null
          }
          watchLoadedFile(this, identify(id).path)
          return { code: assetMock(id, outcome.code) }
        }
        // (a derived id: `derivedSource` below, after the app's loaders)
        return null
      },
    },
    transform: {
      filter: {
        id: {
          include: [SCRIPT_ID_RE],
          exclude: state.ownExclude,
        },
      },
      handler: compileTransform,
    },
    /**
     * The event compared once for every environment by
     * the reader map, this environment's readers whose answers changed
     * handed to Vite with the event's own modules.
     */
    hotUpdate(ctx) {
      const s = state.sessionOf(this.environment)
      const environment = this.environment as DevEnvironment
      // the file's path once, as every module id and compiler key holds it
      const change = {
        path: normalizePath(ctx.file),
        kind: changeKindOf(ctx.type),
      } as const
      return readersHotUpdate(
        environment,
        s.start.caches,
        change,
        ctx.modules,
        ctx,
        devHosts(state, s, environment),
      )
    },
    // Where Vite calls no `hotUpdate`: bundled dev, and a dev server without
    // HMR (`server.hmr: false`, as Vitest's): the watching environment's
    // hook gives the event to the reader map, for every environment.
    // `build --watch`: each environment's watcher reports the files it
    // bundles, and the rebuild compiles their dependents again, against the
    // caches the invalidation left
    async watchChange(id, event) {
      const environment = this.environment
      const s = state.sessionOf(environment)
      // the file's path once, as every module id and compiler key holds it
      // (Rolldown reports its watcher's native path: backslashes on Windows)
      const change = {
        path: normalizePath(id),
        kind: changeKindOf(event.event),
      }
      if (environment.mode === 'dev') {
        if (!watches) {
          return
        }
        const environments = s.server
          ? Object.values(s.server.environments).filter((e) =>
              state.envNames.has(e.name),
            )
          : [environment]
        invalidateRemoved(environments, change)
        if (!s.bundledDev && s.server?.config.server.hmr !== false) {
          return
        }
        await readersWatchChange(
          environments,
          s.start.caches,
          change,
          devHosts(state, s, environment),
        )
        return
      }
      if (change.path === s.sentinel) {
        // ours (the client build a server build embeds), not a source
        return
      }
      fileChanged(s.start.caches, change)
    },
    // a derived output's map names its file, not `route.tsx?tsr-split=…`,
    // `?tss-serverfn-split`, …
    outputOptions(options) {
      return withOwnSourcesNamedByFile(options)
    },
    // a custom `generateFunctionId`: the environment's ids are allocated
    // once per output, and each chunk's placeholders patched
    renderStart() {
      const s = state.sessionOf(this.environment)
      if (!s.start.allocator) {
        return
      }
      const { errors, warnings } = s.start.allocateIds(env.type)
      if (errors.length > 0) {
        this.error({ message: errors.join('\n') })
      }
      for (const warning of warnings) {
        this.warn(warning)
      }
    },
    renderChunk(code, chunk, output) {
      const { allocator } = state.sessionOf(this.environment).start
      if (!allocator || !code.includes('__TSS_FN_ID_')) {
        return null
      }
      const patched = allocator.patch(code)
      if (patched.missing.length > 0) {
        this.error({
          message: `Server function ids could not be resolved in ${chunk.fileName}: ${patched.missing.join(', ')}`,
        })
      }
      // a map only for an output that emits maps (the bundler asks for none otherwise)
      const builder = new OutputBuilder(new SourceText(code), chunk.fileName, {
        map: Boolean(output.sourcemap),
      })
      let pos = 0
      for (const e of patched.edits) {
        if (e.start > pos) {
          builder.copy(pos, e.start)
        }
        builder.text(e.text)
        pos = e.end
      }
      if (pos < code.length) {
        builder.copy(pos, code.length)
      }
      const built = builder.finish()
      return { code: built.code, map: built.map as never }
    },
    /**
     * Import protection's build reports: the edge modules that survived
     * tree-shaking → `onViolation` once per import → the build's errors and
     * warnings.
     */
    async generateBundle(_options, bundle) {
      if (this.environment.mode !== 'build') {
        return
      }
      const s = state.sessionOf(this.environment)
      if (!s.start.ip) {
        return
      }
      const ipEnv = s.start.ip.env(env.name)
      const mocks = ipEnv.hasMocks() ? ipEnv.mocks() : null
      const live = mocks ? rolldownMocksInChunks(bundle as never, mocks) : []
      // a denied asset the build loaded is reported, whatever its chunk
      // kept of it (a stylesheet's or JSON's module is no mock a chunk
      // list can tell kept)
      for (const id of mocks ? this.getModuleIds() : []) {
        const key = isBytesId(s.start.ip.config, id) ? mocks!(id) : null
        if (key !== null && !live.includes(key)) {
          live.push(key)
        }
      }
      // no file import protection denies is in the output with its bytes,
      // however it got there (an asset another plugin read from disk: `new
      // URL(…, import.meta.url)`): a URL is never opened (SPEC J6.7)
      const assets = []
      for (const asset of env.type === 'client' ? Object.values(bundle) : []) {
        if (asset.type !== 'asset') {
          continue
        }
        // (its name is the original file's, its text what it emits: decoded
        // only for code, a file of no code is judged by its name only)
        let text: string | undefined
        for (const file of asset.originalFileNames) {
          const id = normalizePath(
            path.resolve(this.environment.config.root, file),
          )
          const self = ipEnv.bytesViolation(
            id,
            () => (text ??= Buffer.from(asset.source).toString('utf8')),
          )
          if (self) {
            const name = path.posix.basename(asset.fileName)
            assets.push({ self, importers: modulesNaming(bundle, name) })
            asset.source = ''
          }
        }
      }
      const reports = await ipEnv.surviving(
        live,
        rolldownNodeGraph(
          env.name,
          (id) => this.getModuleInfo(id),
          bundle as never,
        ),
        assets,
      )
      // every report first: the build fails once, with all of its errors
      const errors: Array<string> = []
      for (const report of reports) {
        if (report.severity === 'error') {
          errors.push(report.message)
        } else {
          this.warn(report.message)
        }
      }
      if (errors.length > 0) {
        this.error(errors.join('\n'))
      }
    },
  }
  state.compilerPlugins.set(env.name, plugin)
  return [
    plugin,
    {
      // A derived id (`?tss-hydrate=…`, `?tss-serverfn-split`, a vouched
      // `?tss-real`) loads the file's text after every other plugin's `load`
      // (`order: 'post'`: an app's `enforce: 'post'` plugins too): a loader
      // plugin that loads the file under every id gives the derived modules
      // its text, as it gives the file's own module
      name: `tanstack-start:compiler:${env.name}:derived-source`,
      enforce: 'post',
      applyToEnvironment(e) {
        return e.name === env.name
      },
      load: {
        order: 'post',
        filter: { id: SAME_FILE_SPECIFIER_RE },
        handler(id) {
          const { ip } = state.sessionOf(this.environment).start
          return IP_SPECIFIER_RE.test(id) || (ip && isBytesId(ip.config, id))
            ? null
            : loadDerivedSource(this, id)
        },
      },
    },
    {
      // dependency scripts: only those whose text names what the compiler
      // recognises reach the compiler (most of a dependency graph never
      // crosses into JavaScript)
      name: `tanstack-start:compiler:${env.name}:dependencies`,
      enforce: 'pre',
      applyToEnvironment(e) {
        return e.name === env.name
      },
      transform: { filter: state.dependencyFilter, handler: compileTransform },
    },
    {
      // the dependency scripts the compile scope takes by their path (under
      // the source directory, or an importer the user exempts): no text test
      name: `tanstack-start:compiler:${env.name}:untested-dependencies`,
      enforce: 'pre',
      applyToEnvironment(e) {
        return e.name === env.name
      },
      transform: {
        filter: state.untestedDependencyFilter,
        // (an exemption's pattern may match the app's own files too, which
        // the main transform compiles, and a dependency's non-script files)
        handler(code, id, options) {
          return state.isDependency(identify(id).path) && SCRIPT_ID_RE.test(id)
            ? compileTransform.call(this, code, id, options)
            : null
        },
      },
    },
  ]
}

/** The modules of the bundle's chunks whose rendered code names `name` (an asset's file name). */
function modulesNaming(bundle: Rollup.OutputBundle, name: string) {
  return Object.values(bundle).flatMap((c) =>
    c.type === 'chunk'
      ? Object.entries(c.modules)
          .filter(([, m]) => m.code?.includes(name))
          .map(([id]) => id)
      : [],
  )
}

/**
 * The pre-bundled dependency a vouched id (`realId`) names, when its plain
 * id is a dependency's source entry: the optimizer's bundle, flagged as
 * `id` is (other importers get the bundle; its source entry would be a
 * second copy, without Vite's CommonJS interop). Null otherwise.
 */
function bundleOf(environment: Environment, id: string): string | null {
  const plain = plainId(id)
  const bundle = optimizedDependency(environment, plain)
  return bundle !== plain ? realId(bundle, identify(id).real) : null
}
