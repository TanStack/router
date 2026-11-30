/**
 * The compiler's invalidations in a Vite dev server or `build --watch` (the
 * one invalidation operation of the core, `invalidate`): the hosts that
 * re-validate fingerprints, and the stale sets handed to Vite.
 */
import {
  identify,
  invalidate,
  normalizePath,
  reloadStaleModules,
} from '@tanstack/router-utils/compiler'
import type {
  HostServices,
  InvalidateChange,
} from '@tanstack/router-utils/compiler'
import type { DevEnvironment, Environment } from 'vite'
import type { Session, ViteCompilerState } from './compiler-state'

/** The host of the invalidation operation (a dev environment's own resolver). */
function invalidationHost(
  state: ViteCompilerState,
  s: Session,
  environment: DevEnvironment,
): HostServices {
  return {
    ...state.hostFor(s, environment, async (specifier, importer) => {
      const r = await environment.pluginContainer.resolveId(specifier, importer)
      return r
        ? {
            id: r.id,
            external: r.external === true || typeof r.external === 'string',
          }
        : null
    }),
    onInvalidationError: (error) => {
      environment.logger.warnOnce(
        `[tanstack-start] re-checking a module after a file change failed: ${String(error)}`,
      )
    },
  }
}

/**
 * The hosts of one invalidation, per environment: each environment's
 * fingerprints are re-validated with its own resolver (per-environment
 * aliases and conditions); an environment the dev server does not
 * know falls back to the hook's own.
 */
export function invalidationHosts(
  state: ViteCompilerState,
  s: Session,
  own: DevEnvironment,
): (key: { env: string }) => HostServices {
  const hosts = new Map<string, HostServices>()
  return ({ env: name }) => {
    let h = hosts.get(name)
    if (!h) {
      h = invalidationHost(state, s, s.server?.environments[name] ?? own)
      hosts.set(name, h)
    }
    return h
  }
}

/**
 * `build --watch`: the hosts of a file event's invalidation, per
 * environment: a plan's resolutions are asked again with its own
 * environment's resolver (`Session.resolvers`: the plugin context of its
 * last build), or the calling hook's (`own`) for an environment that has
 * not built.
 */
export function buildInvalidationHosts(
  state: ViteCompilerState,
  s: Session,
  own: Environment,
  resolve: NonNullable<ReturnType<Session['resolvers']['get']>>,
): (key: { env: string }) => HostServices {
  const hosts = new Map<string, HostServices>()
  return ({ env: name }) => {
    let h = hosts.get(name)
    if (!h) {
      h = state.hostFor(s, own, s.resolvers.get(name) ?? resolve)
      hosts.set(name, h)
    }
    return h
  }
}

/**
 * The invalidation of a file event or a registry change, by one hook
 * (each environment's hook forwards the event: the core compares, so a
 * repeat changes nothing). A failure is the dev server's to print: the hook
 * goes on to take its environment's stale set (what the invalidation found
 * stale stays there until a hook takes it).
 */
export async function invalidateFor(
  state: ViteCompilerState,
  s: Session,
  environment: DevEnvironment,
  change: InvalidateChange,
): Promise<void> {
  await invalidate(
    s.start.caches,
    change,
    invalidationHosts(state, s, environment),
  ).catch((error: unknown) => {
    environment.logger.error(
      `[tanstack-start] invalidating ${change.path} after a file change failed: ${String(error)}`,
    )
  })
}

/**
 * Whether Vite keeps what a hook of module `id`, begun now, returns
 * (`TransformHooks.kept`): Vite has not invalidated the module since. It
 * compares the same stamp before it keeps a transform's result. A module
 * with no node yet (a first load) has stamp 0. A build keeps every result.
 * A bundled environment has no module graph: the core's check.
 */
export function keptByVite(
  environment: Environment,
  id: string,
): (() => boolean) | undefined {
  if (environment.mode !== 'dev') {
    return KEPT
  }
  if (environment.config.isBundled) {
    return undefined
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
  change: InvalidateChange,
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

/** Registry changes (the generator published a new `routesByFile`): route modules whose entry changed re-plan (`kind: 'registry'`), and their updates are sent. */
export async function invalidateRegistry(
  state: ViteCompilerState,
  s: Session,
  file: string,
): Promise<void> {
  if (!s.server) {
    return
  }
  const environments = Object.values(s.server.environments)
  const first = environments[0]
  if (!first) {
    return
  }
  await invalidateFor(state, s, first, {
    path: normalizePath(file),
    kind: 'registry',
  })
  for (const environment of environments) {
    if (state.envNames.has(environment.name)) {
      reloadStaleModules(s.start.caches, environment, '[tanstack-start]')
    }
  }
}

/**
 * Dev, after a compile: the denied files the dev server served otherwise
 * than their importers now ask for (import protection's ledger: an exempt
 * import the compile added or removed, an import `allowImport` allowed),
 * built again through the environment's stale set: invalidated, and their
 * updates sent, before the compiled module is served (design 4); and the
 * files whose importers disagree (R147) reported as errors, once.
 */
export async function reloadMismatched(
  s: Session,
  env: { name: string; type: 'client' | 'server' },
): Promise<void> {
  const ipEnv = s.start.ip?.env(env.name)
  const environment = s.server?.environments[env.name]
  if (!ipEnv?.serving || !environment) {
    return
  }
  const ids = await ipEnv.mismatches()
  if (ids.length > 0) {
    for (const id of ids) {
      s.start.caches.stale.add(env.name, identify(id).path)
    }
    reloadStaleModules(s.start.caches, environment, '[tanstack-start]')
  }
  // importers that disagree (R147): said once, served as the ledger says
  for (const message of ipEnv.conflictReports(false)) {
    environment.logger.error(message)
  }
}

/** The compiler's change kind of a Vite file event. */
export function changeKindOf(
  event: 'create' | 'update' | 'delete',
): 'change' | 'add' | 'unlink' {
  return event === 'delete' ? 'unlink' : event === 'create' ? 'add' : 'change'
}
