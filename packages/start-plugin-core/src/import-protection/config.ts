/**
 * Import protection options → the resolved configuration the `import-edges`
 * planner, the edge modules and the hosts share (J6.1–J6.3).
 * Pure: no bundler, no file system.
 */
import { digestOf } from '@tanstack/router-utils/compiler'
import {
  getDefaultImportProtectionRules,
  getMarkerSpecifiers,
} from './defaults'
import { compileMatchers } from './matchers'
import { dedupePatterns, normalizeFilePath, patternKey } from './utils'
import type { CompiledMatcher } from './matchers'
import type { AllowImportInfo, ViolationInfo } from './trace'
import type { ImportProtectionOptions } from '../schema'

export type ImportProtectionMode = 'dev' | 'build'
type ImportProtectionBehavior = 'error' | 'mock'
export type MockAccess = 'error' | 'warn' | 'off'
export type MarkerKind = 'server-only' | 'client-only'

type OnViolation = (info: ViolationInfo) => void | Promise<void>

type AllowImport = (
  info: AllowImportInfo,
) => void | boolean | Promise<void | boolean>

/** An environment type's rules, compiled. */
export interface CompiledEnvRules {
  specifiers: Array<CompiledMatcher>
  files: Array<CompiledMatcher>
  excludeFiles: Array<CompiledMatcher>
}

export interface ImportProtectionConfig {
  /** Absolute project root (paths are matched relative to it). */
  root: string
  /** Absolute source directory: the default importer scope. */
  srcDirectory: string
  mode: ImportProtectionMode
  /** The behaviour of this mode (`behavior` or `behavior.dev|build`). */
  behavior: ImportProtectionBehavior
  mockAccess: MockAccess
  log: 'once' | 'always'
  maxTraceDepth: number
  rules: { client: CompiledEnvRules; server: CompiledEnvRules }
  include: Array<CompiledMatcher>
  exclude: Array<CompiledMatcher>
  ignoreImporters: Array<CompiledMatcher>
  /** Marker specifier → kind (every framework's markers count in every app). */
  markerSpecifiers: Record<string, MarkerKind>
  /** Told about the imports that stayed violations (after tree-shaking in a build). Reports only. */
  onViolation: OnViolation | undefined
  /** Decides, before an import is mocked, that it gets the real module (`ImportProtectionEnv.allows`). */
  allowImport: AllowImport | undefined
  /** Part of the compile `configKey`: changes with anything that changes a plan. */
  configKey: string
}

interface ResolveImportProtectionContext {
  root: string
  srcDirectory: string
  mode: ImportProtectionMode
}

/**
 * Resolves the user's `importProtection` option for one session (dev
 * server or build). Returns null when import protection is disabled
 * (`enabled: false`): the planner is then not registered at all.
 */
export function resolveImportProtectionConfig(
  options: ImportProtectionOptions | undefined,
  ctx: ResolveImportProtectionContext,
): ImportProtectionConfig | null {
  if (options?.enabled === false) {
    return null
  }
  const behavior =
    typeof options?.behavior === 'string'
      ? options.behavior
      : ctx.mode === 'dev'
        ? (options?.behavior?.dev ?? 'mock')
        : (options?.behavior?.build ?? 'error')
  const defaults = getDefaultImportProtectionRules()
  const pick = <T>(user: Array<T> | undefined, fallback: Array<T>) =>
    user ? [...user] : [...fallback]
  // client specifiers add to the framework defaults; every other list replaces its default
  const clientSpecifiers = dedupePatterns([
    ...defaults.client.specifiers,
    ...(options?.client?.specifiers ?? []),
  ])
  const rulePatterns = {
    client: {
      specifiers: clientSpecifiers,
      files: pick(options?.client?.files, defaults.client.files),
      excludeFiles: pick(
        options?.client?.excludeFiles,
        defaults.client.excludeFiles,
      ),
    },
    server: {
      specifiers: dedupePatterns(
        pick(options?.server?.specifiers, defaults.server.specifiers),
      ),
      files: pick(options?.server?.files, defaults.server.files),
      excludeFiles: pick(
        options?.server?.excludeFiles,
        defaults.server.excludeFiles,
      ),
    },
  }
  const markers = getMarkerSpecifiers()
  const markerSpecifiers: Record<string, MarkerKind> = {}
  for (const s of markers.serverOnly) {
    markerSpecifiers[s] = 'server-only'
  }
  for (const s of markers.clientOnly) {
    markerSpecifiers[s] = 'client-only'
  }
  const include = options?.include ?? []
  const exclude = options?.exclude ?? []
  const ignoreImporters = options?.ignoreImporters ?? []
  const mockAccess = options?.mockAccess ?? 'error'
  const log = options?.log ?? 'once'
  const maxTraceDepth = options?.maxTraceDepth ?? 20
  const root = normalizeFilePath(ctx.root)
  const srcDirectory = normalizeFilePath(ctx.srcDirectory)
  const patternKeys = (list: Array<string | RegExp>) => list.map(patternKey)
  return {
    root,
    srcDirectory,
    mode: ctx.mode,
    behavior,
    mockAccess,
    log,
    maxTraceDepth,
    rules: {
      client: {
        specifiers: compileMatchers(rulePatterns.client.specifiers),
        files: compileMatchers(rulePatterns.client.files),
        excludeFiles: compileMatchers(rulePatterns.client.excludeFiles),
      },
      server: {
        specifiers: compileMatchers(rulePatterns.server.specifiers),
        files: compileMatchers(rulePatterns.server.files),
        excludeFiles: compileMatchers(rulePatterns.server.excludeFiles),
      },
    },
    include: compileMatchers(include),
    exclude: compileMatchers(exclude),
    ignoreImporters: compileMatchers(ignoreImporters),
    markerSpecifiers,
    onViolation: options?.onViolation,
    allowImport: options?.allowImport,
    configKey: digestOf({
      ip: 1,
      root,
      srcDirectory,
      mode: ctx.mode,
      behavior,
      mockAccess,
      rules: {
        client: {
          specifiers: patternKeys(rulePatterns.client.specifiers),
          files: patternKeys(rulePatterns.client.files),
          excludeFiles: patternKeys(rulePatterns.client.excludeFiles),
        },
        server: {
          specifiers: patternKeys(rulePatterns.server.specifiers),
          files: patternKeys(rulePatterns.server.files),
          excludeFiles: patternKeys(rulePatterns.server.excludeFiles),
        },
      },
      include: patternKeys(include),
      exclude: patternKeys(exclude),
      ignoreImporters: patternKeys(ignoreImporters),
    }),
  }
}
