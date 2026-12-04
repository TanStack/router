/**
 * The router compiler session of a host (see the compiler README, "Hosts"): the compiler caches,
 * the host services the core needs, the planner configuration, the warning
 * ledger (once per file per run: Vite makes a session per run, webpack and
 * Rspack one per compiler, whose runs reset it) and the route registry view
 * (the generator's, through the `RouterPluginContext`).
 */
import fs from 'node:fs'
import {
  EMPTY_RECOGNIZER,
  RawFactsCache,
  ReaderMap,
  WarningLedger,
  compileModule,
  createCompilerCaches,
  digestOf,
  displayPath,
  emptyModuleOutput,
  fileModifiedAt,
  identify,
  normalizePath,
  reportCompileDiagnostics,
  scriptIdRe,
} from '@tanstack/router-utils/compiler'
import { routesDirectoryMayList } from '@tanstack/router-generator'
import {
  ROUTER_PLANNER,
  routerPlanner,
  routerPlannerApplies,
  routerPlannerConfigDigest,
  routerPlannerConfigFrom,
} from '../planners'
import { RouteRegistryView } from '../planners/registry'
import { DEPENDENCY_ID_RE } from '../planners/dependency-id'
import type { RouterPluginContext } from '../core/router-plugin-context'
import type { Config } from '../core/config'
import type { RouterPlannerConfig } from '../planners'
import type { RouteEntryFacts } from '../planners/route'
import type {
  CompileConfig,
  CompileOutput,
  CompilerCaches,
  DiagnosticSink,
  EnvInfo,
  HostServices,
  Planner,
} from '@tanstack/router-utils/compiler'

export type Bundler = 'vite' | 'rspack' | 'webpack'

interface RouterCompilerOptions {
  context: RouterPluginContext
  /** The plugin's options, resolved against `root` (`resolvePluginConfig`: its directories are absolute). */
  config: Config
  /** The project root: messages name files relative to it. */
  root: string
  bundler: Bundler
  mode: 'dev' | 'build'
}

interface CompileRequest {
  /** The bundler's module id (path with query). */
  id: string
  code: string
  env: { name: string; type: 'client' | 'server' }
  wantMap: boolean
  /** How the map's consumer counts lines (`CompileInput.lines`). */
  lines?: 'ecma' | 'lf'
}

/** A module the host hands the compiler (`RouterCompiler.transform`). */
interface TransformRequest extends Omit<CompileRequest, 'code'> {
  /** The module's text, or how to read it (a loader decodes its bytes only for a module it compiles). */
  code: string | (() => string)
  /**
   * The module's type as the host resolved it: an asset (webpack's and
   * Rspack's `asset/source`, a route file imported as its text) is never
   * compiled. Default `js`. Read only for a module the compiler would take
   * (a host's read can cost: Rspack's `_module.type` is a binding call).
   */
  moduleType?: () => 'js' | 'asset'
}

/**
 * What the host serves for a module (`RouterCompiler.transform`): the module
 * as it is (`pass`), the core's empty module (a derived id of a file of this
 * instance that is no route any more, J2.13), or the compile's output
 * (`unchanged`: the env module's code is the input's, so the host passes the
 * module through with its upstream map).
 */
type TransformResult =
  | { kind: 'pass' }
  | {
      kind: 'empty'
      code: string
      map: ReturnType<typeof emptyModuleOutput>['map']
    }
  | {
      kind: 'compiled'
      output: CompileOutput
      /** The module's file, normalised (what its diagnostics and dependencies name). */
      file: string
      /** The module's path as its id spells it (what messages show). */
      path: string
      /** The id is a derived output (`?tsr-split=`). */
      derived: boolean
      unchanged: boolean
    }

const PASS: TransformResult = { kind: 'pass' }

/** The script module ids the compiler may transform (the core's one definition: `scriptIdRe`). */
export const SCRIPT_ID_RE = scriptIdRe()

export { DEPENDENCY_ID_RE }

/**
 * The warning, once per file per run, for a route file the hosts leave out
 * as a dependency module (a routes package resolved without following
 * symlinks, a `physical()` mount of an installed package): it is not split.
 */
export function dependencyRouteFileWarning(shown: string): string {
  return `[tanstack-router] ${shown} is not code-split: it is a route file under node_modules, and the router plugin does not compile files there. Keep route files outside node_modules to have them split.`
}

/** The derived outputs the router planner declares (`?tsr-split=`). */
const ROUTER_DERIVED_KINDS = new Set(['split', 'shared'])

/** The router planner's configuration of an environment type, and the compile config holding it. */
interface EnvConfig {
  planner: RouterPlannerConfig
  compile: CompileConfig
}

export class RouterCompiler {
  readonly caches: CompilerCaches
  readonly host: HostServices
  readonly planners: Array<Planner> = [routerPlanner()]
  readonly warnings: WarningLedger
  readonly mode: 'dev' | 'build'
  private readonly configs: Record<'client' | 'server', EnvConfig>
  readonly registry: RouteRegistryView
  /**
   * The routes directory, absolute and normalized, as the instance's
   * generator resolves it.
   */
  readonly routesDirectory: string
  /**
   * Whether a file is this instance's though no route (any more): one its
   * generator's scan may list (`transform` serves a derived id of it the
   * empty module). A routes directory nested in this one and ignored by its
   * scan is another instance's.
   */
  private readonly mayList: (file: string) => boolean

  constructor(opts: RouterCompilerOptions) {
    this.mode = opts.mode
    this.routesDirectory = normalizePath(opts.config.routesDirectory)
    this.mayList = routesDirectoryMayList(opts.config, this.routesDirectory)
    const configFor = (envType: 'client' | 'server'): EnvConfig => {
      const planner = routerPlannerConfigFrom(
        opts.config.codeSplittingOptions,
        {
          framework: opts.config.target,
          envType,
          mode: opts.mode,
          // the bundler's hot API: Vite's, or webpack's (Rspack too)
          hmrStyle: opts.bundler === 'vite' ? 'vite' : 'webpack',
          start: false,
          autoCodeSplitting: opts.config.autoCodeSplitting,
        },
      )
      return {
        planner,
        compile: {
          configKey: digestOf({
            bundler: opts.bundler,
            mode: opts.mode,
            router: routerPlannerConfigDigest(planner),
          }),
          perPlanner: { [ROUTER_PLANNER]: planner },
        },
      }
    }
    this.configs = { client: configFor('client'), server: configFor('server') }
    this.warnings = new WarningLedger()
    const rawFacts = new RawFactsCache({
      readFile: (p) => fs.promises.readFile(p, 'utf8').catch(() => null),
      loadVirtual: () => Promise.resolve(null),
      recognizer: EMPTY_RECOGNIZER,
      jsx: opts.config.target,
    })
    this.caches = createCompilerCaches(rawFacts, {
      // a Vite dev server's file events and registry publications reach its
      // reader map
      readers:
        opts.bundler === 'vite' && opts.mode === 'dev'
          ? new ReaderMap()
          : undefined,
    })
    this.registry = new RouteRegistryView(opts.context)
    this.host = {
      // the router planner resolves nothing: route options are read from the module itself
      resolve: () => Promise.resolve(null),
      rawFacts,
      root: opts.root,
      tag: '[tanstack-router]',
      routes: this.registry,
      modifiedAt: fileModifiedAt,
    }
  }

  /** The registry entry of a file (the scanned path or the real path of a symlink). */
  routeEntry(path: string): RouteEntryFacts | null {
    return this.registry.lookup(path)
  }

  /** Whether the host should transform an id at all (`identity`: the id's, when the caller has it). */
  wants(
    id: string,
    identity: ReturnType<typeof identify> = identify(id),
  ): boolean {
    if (!SCRIPT_ID_RE.test(id) || DEPENDENCY_ID_RE.test(id)) {
      return false
    }
    // a derived id another compiler owns (Start's `?tss-hydrate=`, server fn
    // providers) is that compiler's output: not a module of this session
    const derived = identity.derived
    return derived === null || ROUTER_DERIVED_KINDS.has(derived.kind)
  }

  /**
   * The one per-module ladder of the hosts: whether the compiler takes the
   * module (a JS module of this session, not an asset, of a language it
   * parses), the empty module of a derived id of a file this instance's
   * scan may list that is no route (J2.13: whatever the
   * environment and whether or not the file still parses; another
   * instance's route is that instance's to compile, and each instance
   * leaves the others' modules as they are), whether the router planner
   * applies in the environment, and the compile. The host keeps only what is
   * its own: its result shape, maps, reports, dependencies, `buildInfo`.
   */
  async transform(req: TransformRequest): Promise<TransformResult> {
    const identity = identify(req.id)
    if (identity.lang === null || !this.wants(req.id, identity)) {
      return PASS
    }
    const file = normalizePath(identity.path)
    const route = this.routeEntry(file) !== null
    if ((!route && !this.mayList(file)) || req.moduleType?.() === 'asset') {
      return PASS
    }
    if (!route) {
      if (identity.derived) {
        return {
          kind: 'empty',
          ...emptyModuleOutput(identity.path, req.wantMap),
        }
      }
      // a module of the routes directory is no route, unless the routes were
      // never generated: then no route is known yet, and the planner's gate
      // fails a module exporting a `Route` with the generator's error
      if (this.registry.failure() === undefined) {
        return PASS
      }
    }
    if (!this.appliesTo(req.env.type)) {
      return PASS
    }
    const code = typeof req.code === 'string' ? req.code : req.code()
    const output = await this.compile({ ...req, code })
    if (!output) {
      return PASS
    }
    return {
      kind: 'compiled',
      output,
      file,
      path: identity.path,
      derived: identity.derived !== null,
      unchanged: identity.derived === null && output.code === code,
    }
  }

  /** The digest of the compile configuration of an env type (a persisted plan's `key.configKey`). */
  configKey(envType: 'client' | 'server'): string {
    return this.configs[envType].compile.configKey
  }

  /** Whether the router planner can apply in an env of this type (else the host skips the parse). */
  appliesTo(envType: 'client' | 'server'): boolean {
    return routerPlannerApplies(this.configs[envType].planner)
  }

  envInfo(env: CompileRequest['env']): EnvInfo {
    return {
      name: env.name,
      type: env.type,
      mode: this.mode,
    }
  }

  private async compile(req: CompileRequest): Promise<CompileOutput | null> {
    return compileModule(
      {
        id: req.id,
        code: req.code,
        env: this.envInfo(req.env),
        planners: this.planners,
        config: this.configs[req.env.type].compile,
        wantMap: req.wantMap,
        lines: req.lines,
      },
      this.host,
      this.caches,
    )
  }

  /** Reports a compile's diagnostics (`reportCompileDiagnostics`); `file` is the module's normalized path. */
  report(
    out: CompileOutput,
    file: string,
    code: string,
    sink: DiagnosticSink,
  ): void {
    reportCompileDiagnostics(
      out.diagnostics,
      file,
      code,
      this.warnings,
      sink,
      // a route module the compiler cannot parse is left as it is (J2.8: a
      // correct split, or unsplit plus a warning naming the file)
      (d) => ({
        severity: 'warning',
        message: `[tanstack-router] The compiler cannot parse the route module ${displayPath(file, this.host.root)}, so it is not code-split or hot-updated: ${d.message}`,
        range: d.range,
        by: 'parse',
        code: 'parse',
      }),
    )
  }
}
