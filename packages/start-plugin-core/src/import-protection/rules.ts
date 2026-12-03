/**
 * Edge rules (J6.1, J6.7, J6.10): importer scope on the
 * importer's path, the specifier rule on the raw specifier as written, then
 * on the resolved target the file rule (root-relative resolved path, unless
 * `excludeFiles` matches it) and the target's marker (always). Pure
 * functions of the config and their inputs (J6.11).
 */
import { identify, isAssetId } from '@tanstack/router-utils/compiler'
import { NODE_MODULES_RE } from '../compiler/scope'
import { matchesAny } from './matchers'
import { isInsideDirectory, normalizeFilePath, relativizePath } from './utils'
import type { RealLift } from '@tanstack/router-utils/compiler'
import type {
  CompiledEnvRules,
  ImportProtectionConfig,
  MarkerKind,
} from './config'
import type { CompiledMatcher } from './matchers'

export type EnvType = 'client' | 'server'

/** Which rule matched: the list and index of the pattern (so `pattern` is the user's own value). */
export type RuleRef =
  | { type: 'specifier'; index: number }
  | { type: 'file'; index: number }
  | { type: 'marker' }

export function rulesFor(
  config: ImportProtectionConfig,
  envType: EnvType,
): CompiledEnvRules {
  return envType === 'client' ? config.rules.client : config.rules.server
}

/** Whether an importer (its path, query stripped) is checked: `srcDirectory` or `include`, minus `exclude` and `ignoreImporters` (cached per path in `cache`). */
export function importerInScope(
  config: ImportProtectionConfig,
  importerPath: string,
  cache?: Map<string, boolean>,
): boolean {
  const importer = normalizeFilePath(importerPath)
  const cached = cache?.get(importer)
  if (cached !== undefined) {
    return cached
  }
  const rel = relativizePath(importer, config.root)
  const result =
    matchesAny(rel, config.exclude) === undefined &&
    matchesAny(rel, config.ignoreImporters) === undefined &&
    (config.include.length > 0
      ? matchesAny(rel, config.include) !== undefined
      : !config.srcDirectory ||
        isInsideDirectory(importer, config.srcDirectory))
  cache?.set(importer, result)
  return result
}

/** The index of the first of `matchers` matching `value`; -1 for none. */
function matchIndex(value: string, matchers: Array<CompiledMatcher>): number {
  return matchers.findIndex((m) => m.test(value))
}

/** The specifier rule matching the raw specifier, if any. */
export function matchSpecifier(
  rules: CompiledEnvRules,
  rawSpecifier: string,
): RuleRef | null {
  const index = matchIndex(rawSpecifier, rules.specifiers)
  return index === -1 ? null : { type: 'specifier', index }
}

/** The root-relative path of a resolved canonical id (query stripped). */
export function relativeTargetPath(
  config: ImportProtectionConfig,
  resolved: string,
): string {
  return relativizePath(normalizeFilePath(identify(resolved).path), config.root)
}

/** Whether the resolved target skips the file rules (`excludeFiles`). */
function targetExcluded(
  rules: CompiledEnvRules,
  relativePath: string,
): boolean {
  return (
    rules.excludeFiles.length > 0 &&
    matchesAny(relativePath, rules.excludeFiles) !== undefined
  )
}

/** The file rule matching the resolved target's root-relative path, if any. */
function matchFile(
  rules: CompiledEnvRules,
  relativePath: string,
): RuleRef | null {
  const index = matchIndex(relativePath, rules.files)
  return index === -1 ? null : { type: 'file', index }
}

/**
 * The ids a target's file and marker rules judge: the id, and, when its
 * path holds a `#` after the root, the path cut at its last `#`. A Vite id
 * keeps a specifier's `#fragment` (`./db.server.ts#x` loads `db.server.ts`),
 * which no id tells from a `#` of a file name: both are judged, and either
 * one denies. A `#` of the root (`/work/C#/app`) is the path's.
 */
export function idsOf(
  config: ImportProtectionConfig,
  id: string,
): Array<string> {
  if (!id.includes('#')) {
    return [id]
  }
  const { path } = identify(id)
  const hash = path.lastIndexOf('#')
  return hash < config.root.length ? [id] : [id, path.slice(0, hash)]
}

/** The file rule denying a module's own path in an environment of `envType` (`excludeFiles` skips it). */
export function ownFileRule(
  config: ImportProtectionConfig,
  envType: EnvType,
  path: string,
): RuleRef | null {
  const rules = rulesFor(config, envType)
  for (const id of idsOf(config, path)) {
    const rule = unexcludedFileRule(config, rules, id)
    if (rule !== null) {
      return rule
    }
  }
  return null
}

function unexcludedFileRule(
  config: ImportProtectionConfig,
  rules: CompiledEnvRules,
  id: string,
): RuleRef | null {
  const rel = relativeTargetPath(config, id)
  return targetExcluded(rules, rel) ? null : matchFile(rules, rel)
}

export type MarkerReader = (
  id: string,
) => MarkerKind | 'conflict' | null | Promise<MarkerKind | 'conflict' | null>

/**
 * The marker of a file (a statement of the file: honoured whatever
 * `excludeFiles` says, in every package), else the file rule on its
 * root-relative path (`excludeFiles` skips it), for each of its ids
 * (`idsOf`; `marker` reads the marker of the one it is given). The marker
 * first: when both deny, the marker is the reason, and the file's importers
 * are judged by it (`allowImport` answering for a file rule never lifts it).
 * `files` false: the marker only (a module outside the scope that is not the
 * app's source on a client: file names are a convention of the app's scope).
 */
export async function fileOrMarkerRule(
  config: ImportProtectionConfig,
  envType: EnvType,
  file: string,
  marker: MarkerReader,
  files: boolean,
): Promise<RuleRef | null> {
  const rules = rulesFor(config, envType)
  for (const id of idsOf(config, file)) {
    if (markerViolates(envType, await marker(id))) {
      return { type: 'marker' }
    }
    const rel = relativeTargetPath(config, id)
    if (files && !targetExcluded(rules, rel)) {
      const byFile = matchFile(rules, rel)
      if (byFile !== null) {
        return byFile
      }
    }
  }
  return null
}

/** Whether a target's marker denies it in an env of `envType` (a conflict is reported in the marked file itself). */
export function markerViolates(
  envType: EnvType,
  marker: MarkerKind | 'conflict' | null,
): boolean {
  return envType === 'client'
    ? marker === 'server-only'
    : marker === 'client-only'
}

/** The user's pattern of a rule (`info.pattern`). */
export function patternOf(
  rules: CompiledEnvRules,
  rule: RuleRef,
): string | RegExp | undefined {
  if (rule.type === 'specifier') {
    return rules.specifiers[rule.index]?.pattern
  }
  if (rule.type === 'file') {
    return rules.files[rule.index]?.pattern
  }
  return undefined
}

/** What a vouch lifts of a file's own denial (`ImportProtection.deniedItself`): its marker, everything; its file rule, that. */
export function liftOf(rule: RuleRef | null): RealLift | null {
  return rule === null ? null : rule.type === 'marker' ? 'all' : 'file'
}

/**
 * Files that are no code: a pattern can reach them, and nothing compiles
 * them (their name is all a rule reads): styles, data, markup, and the
 * asset types Vite (`KNOWN_ASSET_TYPES`) and Rsbuild build in. A type a
 * user adds (`assetsInclude`) is not known here.
 */
export const ASSET_FILE_RE =
  /\.(?:css|scss|sass|less|styl|stylus|pcss|postcss|sss|json|json5|yaml|yml|toml|html|wasm|zip|a?png|bmp|jpe?g|jfif|pjpeg|pjp|gif|svg|ico|webp|avif|cur|jxl|tiff?|mp4|webm|ogg|mp3|wav|flac|aac|opus|mov|m4a|vtt|woff2?|eot|ttf|ttc|otf|webmanifest|pdf|txt)(?:\?|$)/i

/**
 * Whether an id is a file's code, which a compile reads (a script, an SFC,
 * MDX): an absolute path, not its bytes (an asset) nor a virtual module.
 * Only code has a module of its own for an import that vouches for it
 * (`realId`).
 */
export function isCode(id: string): boolean {
  const { path } = identify(id)
  return (
    /^(?:\/|[A-Za-z]:\/)/.test(path) &&
    !isAssetId(id) &&
    !ASSET_FILE_RE.test(path)
  )
}

/** `text` with JavaScript's string escapes decoded and its line continuations removed. */
function decodeEscapes(text: string): string {
  if (!text.includes('\\')) {
    return text
  }
  return text.replace(
    /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|(\r\n|[\n\r\u2028\u2029])|([^]))/g,
    (
      _,
      point?: string,
      u4?: string,
      x2?: string,
      eol?: string,
      other?: string,
    ) => {
      const hex = point ?? u4 ?? x2
      if (hex !== undefined) {
        const n = parseInt(hex, 16)
        return n <= 0x10ffff ? String.fromCodePoint(n) : ''
      }
      return eol !== undefined ? '' : other!
    },
  )
}

/**
 * The marker a file's text mentions that denies it in an environment of
 * `envType`: its specifier anywhere in the text, string escapes decoded (a
 * file of a language no reader parses, an import a parse would miss). Only
 * a compile knows what a module imports: a mention that is no import denies
 * too, reported (SPEC J6.7).
 */
function markerMentioned(
  text: string,
  markerSpecifiers: Record<string, MarkerKind>,
  envType: EnvType,
): MarkerKind | null {
  const decoded = decodeEscapes(text)
  for (const [specifier, kind] of Object.entries(markerSpecifiers)) {
    if (markerViolates(envType, kind) && decoded.includes(specifier)) {
      return kind
    }
  }
  return null
}

/**
 * Whether a file rule judges a file's own name in an environment of
 * `envType` (`ImportProtection.deniedItself`): in the scope, and on a client
 * an app file outside it too (file names are a convention of the app).
 */
export function judgesName(
  config: ImportProtectionConfig,
  envType: EnvType,
  path: string,
  cache?: Map<string, boolean>,
): boolean {
  return (
    importerInScope(config, path, cache) ||
    (envType === 'client' &&
      !NODE_MODULES_RE.test(path) &&
      !path.startsWith('\0'))
  )
}

/**
 * The rule by which an environment of `envType` denies a file's bytes (its
 * text, URL or data, where no compile reads its imports; SPEC J6.7): a
 * denying marker its text mentions (`markerMentioned`; `text` null or a
 * file of no compile: its name only), else its file rule as the file's own
 * module is judged (`judgesName`). The one reader of the hosts' byte sites:
 * an asset's load, Vite's inlining gate and its output pass.
 */
export function bytesRule(
  config: ImportProtectionConfig,
  envType: EnvType,
  id: string,
  text: string | null,
  cache?: Map<string, boolean>,
): RuleRef | null {
  // (what a vouched module's family lifts: an SFC's style block of `F?tss-real`)
  const { path, real } = identify(id)
  if (real === 'all') {
    return null
  }
  if (
    text !== null &&
    !ASSET_FILE_RE.test(path) &&
    markerMentioned(text, config.markerSpecifiers, envType) !== null
  ) {
    return { type: 'marker' }
  }
  return real === null && judgesName(config, envType, path, cache)
    ? ownFileRule(config, envType, path)
    : null
}
