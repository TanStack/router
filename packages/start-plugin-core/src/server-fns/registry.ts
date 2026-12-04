/**
 * The server-function registry, shared by every env of a build or dev
 * session: per env, the server fns each defining module's last compile
 * reported (the snapshots; a compile replaces its module's, also with none),
 * and one entry per id over them. `clientReferenced`: a client-env snapshot
 * reports the id; `serverDeclared`: a server-env snapshot does.
 */
import { deriveId, plainId } from '@tanstack/router-utils/compiler'
import type { ServerFnKey } from './ids'

export interface ServerFnEntry extends ServerFnKey {
  /** What a custom `generateFunctionId` receives as `functionName` (`handlerFunctionName`). */
  functionName: string
  /** The server fn's position among its module's, in source order (`collisionOrder`). */
  ordinal: number
  /** The id as printed in the outputs: a dev id, a default id or a placeholder. */
  id: string
  /** The export name of the `createServerRpc` wrapper in the provider module. */
  exportName: string
  /** The name the runtime shows (`serverFnMeta.name`). */
  name: string
  /**
   * The defining module's canonical id (no owned query), without import
   * protection's flag (`plainId`): a module served as `F?tss-real` defines
   * the functions of `F`.
   */
  definingCanonicalId: string
  /** The module the registry imports the `createServerRpc` wrapper from (`ProviderModule`). */
  provider: ProviderModule
  clientReferenced: boolean
  serverDeclared: boolean
}

/** What a compile reports about one server fn (planner facts; plain data). */
export interface ServerFnFact {
  rootRel: string
  stableKey: string
  functionName: string
  ordinal: number
  id: string
  exportName: string
  name: string
  provider: ProviderModule
}

/**
 * Where an entry's wrapper is exported from, fixed per file by the
 * configuration and the path (the registry always points at the lazy
 * module where there is one): `derived`, the separate
 * provider's module (RSC); `file`, the defining module itself (a file that is
 * no JavaScript, compiled in place by the late pass); otherwise `lazy`, the
 * file's lazy server module, which re-exports the wrapper of a server fn the
 * file holds.
 */
export type ProviderModule = 'derived' | 'lazy' | 'file'

interface ServerFnEnv {
  name: string
  type: 'client' | 'server'
}

/** An environment's snapshots: the facts of each defining module (by canonical id) that reported some. */
interface EnvSnapshots {
  type: 'client' | 'server'
  modules: Map<string, ReadonlyArray<ServerFnFact>>
}

export class ServerFnRegistry {
  private readonly envs = new Map<string, EnvSnapshots>()
  /** The entries by id over every snapshot (rebuilt on the first read after a change). */
  private byId: Map<string, ServerFnEntry> | null = null

  constructor(private readonly mode: 'dev' | 'build') {}

  clear(): void {
    this.envs.clear()
    this.byId = null
  }

  get(id: string): ServerFnEntry | undefined {
    return this.view().get(id)
  }

  entries(): Array<ServerFnEntry> {
    return [...this.view().values()]
  }

  /** Whether a compile of `definingCanonicalId` reported a function. */
  definedIn(definingCanonicalId: string): boolean {
    for (const env of this.envs.values()) {
      if (env.modules.has(definingCanonicalId)) {
        return true
      }
    }
    return false
  }

  /**
   * Replaces the snapshot of `definingCanonicalId` in an env with the facts
   * of its compile (`null`: none). In dev, a module reporting functions
   * also replaces the other query variants of its file in every env: an
   * edit moved the import (D-19 refuses two only in a build).
   */
  set(
    env: ServerFnEnv,
    definingCanonicalId: string,
    facts: ReadonlyArray<ServerFnFact> | null,
  ): void {
    let snapshots = this.envs.get(env.name)
    if (snapshots?.modules.get(definingCanonicalId) === (facts ?? undefined)) {
      return
    }
    if (!snapshots) {
      snapshots = { type: env.type, modules: new Map() }
      this.envs.set(env.name, snapshots)
    }
    if (facts) {
      if (this.mode === 'dev') {
        const own = plainId(definingCanonicalId)
        const path = own.split('?')[0]
        for (const { modules } of this.envs.values()) {
          for (const id of modules.keys()) {
            if (id.split('?')[0] === path && plainId(id) !== own) {
              modules.delete(id)
            }
          }
        }
      }
      snapshots.modules.set(definingCanonicalId, facts)
    } else {
      snapshots.modules.delete(definingCanonicalId)
    }
    this.byId = null
  }

  /** Replaces every snapshot of an env (the Rsbuild replay of a compilation's modules). */
  replace(
    env: ServerFnEnv,
    modules: Map<string, ReadonlyArray<ServerFnFact>>,
  ): void {
    this.envs.set(env.name, { type: env.type, modules })
    this.byId = null
  }

  /**
   * Drops an env's snapshots of modules outside `modules` (the canonical ids
   * of a build's module graph): a module the build no longer bundles
   * defines nothing in that env (a rebuild of `build --watch` keeps the
   * registry, and its compiles replace only the modules it bundles).
   */
  retain(envName: string, modules: ReadonlySet<string>): void {
    const snapshots = this.envs.get(envName)
    for (const id of snapshots?.modules.keys() ?? []) {
      if (!modules.has(id)) {
        snapshots!.modules.delete(id)
        this.byId = null
      }
    }
  }

  /** Forgets the snapshots of a file (a deleted file; by path, every query variant). */
  forget(path: string): void {
    for (const env of this.envs.values()) {
      for (const id of env.modules.keys()) {
        if (id.split('?')[0] === path) {
          env.modules.delete(id)
          this.byId = null
        }
      }
    }
  }

  /**
   * One entry per id, folded over the envs' snapshots of its defining
   * module: a server env's fields win over a client's (the provider's
   * `exportName`), the flags are any env's. Two modules defining one id
   * (query variants of one file) are refused (D-19): the id calls one
   * handler.
   */
  private view(): Map<string, ServerFnEntry> {
    if (this.byId) {
      return this.byId
    }
    const byId = new Map<string, ServerFnEntry>()
    for (const env of this.envs.values()) {
      for (const [canonicalId, facts] of env.modules) {
        const definingCanonicalId = plainId(canonicalId)
        for (const f of facts) {
          const seen = byId.get(f.id)
          if (seen && seen.definingCanonicalId !== definingCanonicalId) {
            throw new Error(
              `[tanstack-start] The server function ${f.name} of ${f.rootRel} is defined by two modules, ${seen.definingCanonicalId} and ${definingCanonicalId}, which would share its id: import its file by one specifier.`,
            )
          }
          const own = seen?.serverDeclared && env.type === 'client' ? seen : f
          byId.set(f.id, {
            rootRel: own.rootRel,
            stableKey: own.stableKey,
            functionName: own.functionName,
            ordinal: own.ordinal,
            id: f.id,
            exportName: own.exportName,
            name: own.name,
            definingCanonicalId,
            provider: own.provider,
            clientReferenced:
              (seen?.clientReferenced ?? false) || env.type === 'client',
            serverDeclared:
              (seen?.serverDeclared ?? false) || env.type === 'server',
          })
        }
      }
    }
    this.byId = byId
    return byId
  }
}

/** The module an entry's `createServerRpc` wrapper is exported from. */
export function providerModuleId(entry: ServerFnEntry): string {
  return entry.provider === 'file'
    ? entry.definingCanonicalId
    : deriveId(entry.definingCanonicalId, {
        kind: entry.provider === 'derived' ? 'provider' : 'handler',
        value: '',
      })
}
