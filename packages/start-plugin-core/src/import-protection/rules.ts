/**
 * Edge rules (J6.1, J6.7, J6.10): importer scope on the
 * importer's path, the specifier rule on the raw specifier as written, then
 * on the resolved target the file rule (root-relative resolved path, unless
 * `excludeFiles` matches it) and the target's marker (always). Pure
 * functions of the config and their inputs (J6.11).
 */
import {
  ASSET_QUERY_RE,
  identify,
  isAssetId,
} from '@tanstack/router-utils/compiler'
import { NODE_MODULES_RE } from '../compiler/scope'
import { shouldCheckImportProtectionImporter } from './adapterUtils'
import { matchesAny } from './matchers'
import { normalizeFilePath, relativizePath } from './utils'
import type { RealLift } from '@tanstack/router-utils/compiler'
import type { ImportProtectionConfig, MarkerKind } from './config'
import type { ImportProtectionEnvRules } from './adapterUtils'

export type EnvType = 'client' | 'server'

/** Which rule matched: the list and index of the pattern (so `pattern` is the user's own value). */
export type RuleRef =
  | { type: 'specifier'; index: number }
  | { type: 'file'; index: number }
  | { type: 'marker' }

export function rulesFor(
  config: ImportProtectionConfig,
  envType: EnvType,
): ImportProtectionEnvRules {
  return envType === 'client' ? config.rules.client : config.rules.server
}

/** Whether an importer (its path, query stripped) is checked: `srcDirectory` or `include`, minus `exclude` and `ignoreImporters`. */
export function importerInScope(
  config: ImportProtectionConfig,
  importerPath: string,
  cache?: Map<string, boolean>,
): boolean {
  return shouldCheckImportProtectionImporter(
    {
      root: config.root,
      srcDirectory: config.srcDirectory,
      includeMatchers: config.include,
      excludeMatchers: config.exclude,
      ignoreImporterMatchers: config.ignoreImporters,
    },
    importerPath,
    cache,
  )
}

/** The specifier rule matching the raw specifier, if any. */
export function matchSpecifier(
  rules: ImportProtectionEnvRules,
  rawSpecifier: string,
): RuleRef | null {
  const m = matchesAny(rawSpecifier, rules.specifiers)
  return m ? { type: 'specifier', index: rules.specifiers.indexOf(m) } : null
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
  rules: ImportProtectionEnvRules,
  relativePath: string,
): boolean {
  return (
    rules.excludeFiles.length > 0 &&
    matchesAny(relativePath, rules.excludeFiles) !== undefined
  )
}

/** The file rule matching the resolved target's root-relative path, if any. */
function matchFile(
  rules: ImportProtectionEnvRules,
  relativePath: string,
): RuleRef | null {
  const m = matchesAny(relativePath, rules.files)
  return m ? { type: 'file', index: rules.files.indexOf(m) } : null
}

/**
 * The other id a target's file and marker rules judge, besides the id: when
 * its path holds a `#`, the path cut at its last `#`. A Vite id keeps a
 * specifier's `#fragment` (`./db.server.ts#x` loads `db.server.ts`), which no
 * id tells from a `#` of a path (`C#/src`): both are judged, and either one
 * denies. Null for an id without a `#`.
 */
function cutAtHash(id: string): string | null {
  if (!id.includes('#')) {
    return null
  }
  const { path } = identify(id)
  const hash = path.lastIndexOf('#')
  return hash === -1 ? null : path.slice(0, hash)
}

/** The file rule denying a module's own path in an environment of `envType` (`excludeFiles` skips it). */
export function ownFileRule(
  config: ImportProtectionConfig,
  envType: EnvType,
  path: string,
): RuleRef | null {
  const rules = rulesFor(config, envType)
  const cut = cutAtHash(path)
  return (
    unexcludedFileRule(config, rules, path) ??
    (cut === null ? null : unexcludedFileRule(config, rules, cut))
  )
}

function unexcludedFileRule(
  config: ImportProtectionConfig,
  rules: ImportProtectionEnvRules,
  id: string,
): RuleRef | null {
  const rel = relativeTargetPath(config, id)
  return targetExcluded(rules, rel) ? null : matchFile(rules, rel)
}

type MarkerReader = (
  id: string,
) => MarkerKind | 'conflict' | null | Promise<MarkerKind | 'conflict' | null>

/**
 * The file rule on a file's root-relative path (`excludeFiles` skips it),
 * and its marker (a statement of the file: honoured whatever `excludeFiles`
 * says, in every package), for the id and the id `cutAtHash` gives
 * (`marker` reads the marker of the one it is given). The file rule first,
 * unless `own.markerFirst` (a module's own violation: when both deny, the
 * marker is the reason, and its importers are judged by it). `own.files`
 * false: the marker only (a module outside the scope that is not the app's
 * source on a client: file names are a convention of the app's scope).
 */
export async function fileOrMarkerRule(
  config: ImportProtectionConfig,
  envType: EnvType,
  file: string,
  marker: MarkerReader,
  own: { markerFirst: boolean; files: boolean } = {
    markerFirst: false,
    files: true,
  },
): Promise<RuleRef | null> {
  const rules = rulesFor(config, envType)
  let id: string | null = file
  while (id !== null) {
    const rel = relativeTargetPath(config, id)
    const byFile =
      own.files && !targetExcluded(rules, rel) ? matchFile(rules, rel) : null
    if (byFile !== null && !own.markerFirst) {
      return byFile
    }
    if (markerViolates(envType, await marker(id))) {
      return { type: 'marker' }
    }
    if (byFile !== null) {
      return byFile
    }
    id = id === file ? cutAtHash(file) : null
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
  rules: ImportProtectionEnvRules,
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

/** Files that are no code: a pattern can reach them, and nothing compiles them (their name is all a rule reads). */
export const ASSET_FILE_RE =
  /\.(?:css|scss|sass|less|styl|stylus|pcss|postcss|json|json5|yaml|yml|toml|html|svg|png|jpe?g|gif|webp|avif|ico|bmp|woff2?|ttf|otf|eot|mp[34]|webm|ogg|wav|flac|aac|pdf|txt|wasm|zip)(?:\?|$)/i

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

/** Files of no compile whose module holds their data or styles, not a URL (a plain import). */
const DATA_FILE_RE =
  /\.(?:css|scss|sass|less|styl|stylus|pcss|postcss|json|json5|yaml|yml|toml)$/i

/**
 * Whether an id of a file's bytes is a URL of an emitted file (`?url`,
 * `?worker`, an image's import or `?inline`), not text or data a module
 * holds (`?raw`, JSON, styles) nor code (a script's `?inline`): no bundler
 * tells which module a URL came from, so a denied file's URL is never
 * opened (SPEC J6.7).
 */
export function isUrlForm(id: string): boolean {
  if (/[?&]raw(?:&|$)/.test(id)) {
    return false
  }
  if (/[?&](?:url|worker|sharedworker)(?:&|$)/.test(id)) {
    return true
  }
  const { path } = identify(id)
  return ASSET_FILE_RE.test(path) && !DATA_FILE_RE.test(path)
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
export function markerMentioned(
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
