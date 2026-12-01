/**
 * File events in a Vite dev server (the core's reader map:
 * `readersHotUpdate`): the resolvers that ask a failed resolution again,
 * whether Vite keeps a hook's result, and the reloads outside a hot update
 * (a registry publication, import protection's shared modules).
 */
import { normalizePath, reloadFiles } from '@tanstack/router-utils/compiler'
import type { FileChange, HostServices } from '@tanstack/router-utils/compiler'
import type { DevEnvironment, Environment } from 'vite'
import type { Session, ViteCompilerState } from './compiler-state'

/**
 * The hosts of a dev file event's resolutions (R47), per environment: each
 * plan's resolutions are asked again with its own environment's resolver,
 * as its compiles ask (`own`: for an environment the dev server does not
 * know).
 */
export function devHosts(
  state: ViteCompilerState,
  s: Session,
  own: DevEnvironment,
): (env: string) => HostServices {
  const hosts = new Map<string, HostServices>()
  return (name) => {
    let h = hosts.get(name)
    if (!h) {
      const environment = s.server?.environments[name] ?? own
      h = state.hostFor(s, environment, (specifier, importer) =>
        environment.pluginContainer.resolveId(specifier, importer),
      )
      hosts.set(name, h)
    }
    return h
  }
}

/**
 * Whether Vite keeps what a hook of module `id`, begun now, returns
 * (`TransformHooks.kept`): Vite has not invalidated the module since. It
 * compares the same stamp before it keeps a transform's result. A module
 * with no node yet (a first load) has stamp 0. A build keeps every result,
 * and so does a bundled environment (bundled dev's client): it has no
 * module graph, and its dev engine runs a rebuild's hooks before it hands
 * the next file event to `watchChange` (which waits for a held transform),
 * so no event overtakes a hook; a held asset load reports before its
 * file's removal is delivered, which then retires the record.
 */
export function keptByVite(
  environment: Environment,
  id: string,
): () => boolean {
  if (environment.mode !== 'dev' || environment.config.isBundled) {
    return KEPT
  }
  const graph = environment.moduleGraph
  const node = graph.getModuleById(id)
  const stamp = node?.lastInvalidationTimestamp ?? 0
  return () => {
    const now = graph.getModuleById(id)
    return (
      (node === undefined || now === node) &&
      (now?.lastInvalidationTimestamp ?? 0) === stamp
    )
  }
}

const KEPT = () => true

/**
 * WORKAROUND(vite): Vite 8.4.0's unlink (`onFileDelete`) never moves the
 * removed file's modules' `lastInvalidationTimestamp`, so a transform
 * overtaken by the deletion keeps its result cached, Vite serves it after
 * the file is gone, and its hook writes its record (`keptByVite`). This
 * invalidates the removed file's modules in each environment, as Vite does
 * a changed file's, from `watchChange`, which Vite runs before
 * `onFileDelete`.
 * upstream: https://github.com/vitejs/vite/issues/24258 (the fix is in
 * vitejs/vite#23533, open)
 * Remove it once, on a fixed Vite, the repro
 * (https://github.com/Sheraff/vite-unlink-stale-transform) prints
 * `throws ERR_LOAD_URL` for both `npm run repro` and `npm run repro:hmr`,
 * and our delete rows still pass with the call removed:
 * `start-dev-freshness.test.ts` "a server fn file deleted while its compile
 * waits" (the compile ends after the deletion), and
 * `start-dev-settlement.test.ts` "the file removed and created again with
 * the same bytes". No test exists only for it. To remove it, delete this
 * function, its one call (`watchChange` in `compiler-plugin.ts`) and that
 * import.
 */
export function invalidateRemoved(
  environments: ReadonlyArray<DevEnvironment>,
  change: FileChange,
): void {
  if (change.kind !== 'unlink') {
    return
  }
  for (const environment of environments) {
    const graph = environment.moduleGraph
    for (const node of graph.getModulesByFile(change.path) ?? []) {
      graph.invalidateModule(node)
    }
  }
}

/**
 * A publication of the route registry (the generator's `routesByFile`): the
 * readers of the entries whose digest changed, and the files whose entry
 * changed (`files`: the route gate decides before any compile, so no plan of
 * a file it skipped read the registry), built again and their updates sent.
 */
export function invalidateRegistry(
  state: ViteCompilerState,
  s: Session,
  files: ReadonlyArray<string>,
): void {
  if (!s.server) {
    return
  }
  const caches = s.start.caches
  const keys = caches.readers!.registryChanged(caches, s.start.opts.routes)
  for (const environment of Object.values(s.server.environments)) {
    if (state.envNames.has(environment.name)) {
      reloadFiles(
        environment,
        files.map((file) => normalizePath(file)),
        keys,
        '[tanstack-start]',
      )
    }
  }
}

/** Per environment of a dev server, the messages of shared modules whose imports disagree, printed once until they change (`reloadShared`). */
const shownAnswers = new WeakMap<object, Set<string>>()

/**
 * Dev, after a compile (SPEC J6.6): the shared modules the dev server
 * served otherwise than their imports' answers in its graph now make them,
 * built again by module id, before the compiled module is
 * served; and those whose imports get different answers warned about,
 * once (a build fails with them: a dev server links an import after its
 * importer's compile, so it reads the graph it has).
 */
export async function reloadShared(
  s: Session,
  env: { name: string; type: 'client' | 'server' },
): Promise<void> {
  const ipEnv = s.start.ip?.env(env.name)
  const environment = s.server?.environments[env.name]
  if (!ipEnv?.sharing || !ipEnv.graph || !environment) {
    return
  }
  const checks = await ipEnv.checkShared(ipEnv.graph)
  for (const c of checks) {
    if (c.want === c.state) {
      continue
    }
    // (its compile reads the same graph: `judgeSelf`)
    const node = environment.moduleGraph.getModuleById(c.id)
    if (node) {
      environment.moduleGraph.invalidateModule(node)
      environment.reloadModule(node).catch((error: unknown) => {
        environment.logger.error(
          `[tanstack-start] sending the update of ${c.id} failed: ${String(error)}`,
        )
      })
    }
  }
  const messages = checks.flatMap((c) => (c.error ? [c.error] : []))
  const shown = shownAnswers.get(environment) ?? new Set<string>()
  for (const m of messages) {
    if (!shown.has(m)) {
      environment.logger.warn(m)
    }
  }
  shownAnswers.set(environment, new Set(messages))
}

/** The compiler's change kind of a Vite file event. */
export function changeKindOf(
  event: 'create' | 'update' | 'delete',
): 'change' | 'add' | 'unlink' {
  return event === 'delete' ? 'unlink' : event === 'create' ? 'add' : 'change'
}
