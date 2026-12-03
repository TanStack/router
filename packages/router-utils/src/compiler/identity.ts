/**
 * Source identity, derived ids and revisions.
 *
 * The canonical id is the host id minus only the compiler-owned query keys.
 * Foreign query keys (order, values), `\0` prefixes and virtual ids stay
 * verbatim, so `page.tsx?flavour=b` and `page.tsx?flavour=a` are distinct
 * sources, and `page.tsx?flavour=b&tsr-split=component` plans with
 * `page.tsx?flavour=b`.
 */
import { hash } from 'node:crypto'
import { SCRIPT_EXTENSIONS, langOfExtension } from '../syntax'
import type { Lang } from '../syntax'

type DerivedKind = 'split' | 'shared' | 'hydrate' | 'provider' | 'handler'

export interface DerivedQuery {
  kind: DerivedKind
  /**
   * Split keys (`component~loader`), hydrate id, or '' for the shared
   * module and a provider.
   */
  value: string
}

export interface SourceIdentity {
  /** The id the bundler passed (path?query, \0virtual, …) minus ONLY the compiler-owned query keys. */
  canonicalId: string
  /** canonicalId without any query — fs watching, path-based rules, map `sources` only. */
  path: string
  /** The foreign query of the canonical id, without the leading `?` ('' when none). */
  foreignQuery: string
  derived: DerivedQuery | null
  /**
   * What an import of a denied file lifted (`REAL_QUERY_KEY`): `all`, the
   * file as written; `file`, its file rule only (its marker still judged).
   * Kept in `canonicalId` (a module of its own), absent from `foreignQuery`.
   */
  real: RealLift | null
  lang: Lang | null
}

export type RealLift = 'all' | 'file'

export type { Lang }

export interface PlanKey {
  env: string
  canonicalId: string
  configKey: string
}

export const OWNED_QUERY_KEYS = {
  split: 'tsr-split',
  hydrate: 'tss-hydrate',
  provider: 'tss-serverfn-split',
  handler: 'tss-serverfn-handler',
} as const

const OWNED_KEY_SET = new Set<string>(Object.values(OWNED_QUERY_KEYS))

/**
 * An id's query carrying one of the compiler-owned keys (a derived module
 * id), as a host's hook filter tests it before `identify` reads the id.
 */
export const OWNED_QUERY_RE = new RegExp(
  `(?:^|[?&])(?:${[...OWNED_KEY_SET].join('|')})(?:=|&|$)`,
)

/**
 * The query key of a denied file's module that an import vouched for
 * (import protection): `F?tss-real`, the file as written; `F?tss-real=file`,
 * the file with only its file rule lifted. Printed by a plan (`realId`,
 * `realSpecifier`), never by hand.
 */
export const REAL_QUERY_KEY = 'tss-real'

/**
 * Splits a host id into path, query and fragment. A project path may carry
 * `#` (`C#`, `project #2`), and Vite and Rspack hand such ids with the `#`
 * as it is: a `#` is a URL fragment only after the query. (`?` cannot be
 * part of a Windows path; on other systems a `?` in the project path is not
 * supported by the bundlers either.)
 */
function splitQuery(id: string): { base: string; query: string; hash: string } {
  const q = id.indexOf('?')
  if (q === -1) {
    return { base: id, query: '', hash: '' }
  }
  const rest = id.slice(q + 1)
  const hashAt = rest.indexOf('#')
  if (hashAt === -1) {
    return { base: id.slice(0, q), query: rest, hash: '' }
  }
  return {
    base: id.slice(0, q),
    query: rest.slice(0, hashAt),
    hash: rest.slice(hashAt),
  }
}

/**
 * The format of the owned `tsr-split` value, the Babel splitter's
 * that apps' chunk naming reads (`/routes/<file>.tsx?tsr-split=<a>---<b>`):
 * a split group's options, sorted, joined by `---`. The modules the Babel splitter had no
 * counterpart for are named in that style with a value no route option
 * has (the options are a closed set of identifiers: `splitRouteIdentNodes`
 * of the router plugin): `shared`, the one module a file's outputs share.
 * One owner: a
 * later switch of the format is this module alone (the compiler's cache keys
 * follow its built code: `compilerCacheKey`).
 */
const KEY_SEPARATOR = '---'
const SHARED_VALUE = 'shared'

function parseDerived(key: string, value: string): DerivedQuery | null {
  if (key === OWNED_QUERY_KEYS.hydrate) {
    return { kind: 'hydrate', value }
  }
  if (key === OWNED_QUERY_KEYS.provider) {
    return { kind: 'provider', value }
  }
  if (key === OWNED_QUERY_KEYS.handler) {
    return { kind: 'handler', value }
  }
  if (key === OWNED_QUERY_KEYS.split) {
    if (value === SHARED_VALUE) {
      return { kind: 'shared', value: '' }
    }
    return { kind: 'split', value: splitKeys(value) }
  }
  return null
}

/**
 * Whether a decoded `tsr-split` value names a split group (`component---loader`),
 * not the module the file's outputs share (`shared`).
 */
export function isSplitGroupValue(value: string): boolean {
  return parseDerived(OWNED_QUERY_KEYS.split, value)?.kind === 'split'
}

/** `a---b` → the planners' `a~b`. */
function splitKeys(value: string): string {
  return value.split(KEY_SEPARATOR).join('~')
}

function ownedQueryPair(q: DerivedQuery): string {
  switch (q.kind) {
    case 'split':
      return `${OWNED_QUERY_KEYS.split}=${q.value.split('~').join(KEY_SEPARATOR)}`
    case 'shared':
      return `${OWNED_QUERY_KEYS.split}=${SHARED_VALUE}`
    case 'hydrate':
      return `${OWNED_QUERY_KEYS.hydrate}=${q.value}`
    case 'provider':
      return q.value
        ? `${OWNED_QUERY_KEYS.provider}=${q.value}`
        : OWNED_QUERY_KEYS.provider
    case 'handler':
      return OWNED_QUERY_KEYS.handler
  }
}

/** A path with forward slashes, as the hosts and planners compare paths. */
export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/')
}

/**
 * `identify(id).path` without parsing the query (a path ends at the first
 * `?`: `splitQuery`): what the caches index keys and read lists by, read
 * per entry of every read list a check asks.
 */
export function pathOfId(id: string): string {
  const q = id.indexOf('?')
  return q === -1 ? id : id.slice(0, q)
}

/** Maps a host id to its canonical identity. Never canonicalises virtual ids beyond their owned keys. */
export function identify(hostId: string): SourceIdentity {
  const { base, query, hash } = splitQuery(hostId)
  let derived: DerivedQuery | null = null
  let real: RealLift | null = null
  const foreign: Array<string> = []
  const kept: Array<string> = []
  if (query.length > 0) {
    for (const part of query.split('&')) {
      if (part.length === 0) {
        continue
      }
      const eq = part.indexOf('=')
      const key = eq === -1 ? part : part.slice(0, eq)
      const value = eq === -1 ? '' : part.slice(eq + 1)
      if (OWNED_KEY_SET.has(key)) {
        // Several owned keys on one id: the last one wins; earlier ones are dropped.
        derived = parseDerived(key, value)
      } else if (key === REAL_QUERY_KEY) {
        real = value === 'file' ? 'file' : 'all'
        kept.push(part)
      } else {
        foreign.push(part)
        kept.push(part)
      }
    }
  }
  const canonicalId =
    base + (kept.length > 0 ? `?${kept.join('&')}` : '') + hash
  return {
    canonicalId,
    path: base,
    foreignQuery: foreign.join('&'),
    derived,
    real,
    lang: langFromId(hostId),
  }
}

/** `query` with `pair` added as an owned key is: before a trailing language key (`lang.ts`), else last. */
function withPair(query: string, pair: string): string {
  if (query.length === 0) {
    return pair
  }
  const last = query.lastIndexOf('&') + 1
  if (/^lang\.\w+$/.test(query.slice(last))) {
    return `${query.slice(0, last)}${pair}&${query.slice(last)}`
  }
  return `${query}&${pair}`
}

/** An id without `REAL_QUERY_KEY`: the module of the file that no import vouched for. */
export function plainId(id: string): string {
  if (!id.includes(REAL_QUERY_KEY)) {
    return id
  }
  const { base, query, hash } = splitQuery(id)
  const parts = query
    .split('&')
    .filter(
      (part) =>
        part !== REAL_QUERY_KEY && !part.startsWith(`${REAL_QUERY_KEY}=`),
    )
  return `${base}${parts.length > 0 && parts.join('') !== '' ? `?${parts.join('&')}` : ''}${hash}`
}

/** The id of a denied file's module an import vouched for, lifting `lift` (`REAL_QUERY_KEY`); the plain id for none. */
export function realId(id: string, lift: RealLift | null): string {
  const plain = plainId(id)
  if (lift === null) {
    return plain
  }
  const { base, query, hash } = splitQuery(plain)
  const pair = lift === 'all' ? REAL_QUERY_KEY : `${REAL_QUERY_KEY}=file`
  return `${base}?${withPair(query, pair)}${hash}`
}

/**
 * Adds the owned key to the canonical id's existing query; never reorders or
 * drops foreign keys. A trailing language key (`Page.vue?vue&type=script&lang.ts`,
 * how `@vitejs/plugin-vue` serves an SFC block) stays last: other plugins
 * pick the transform by the id's ending.
 */
export function deriveId(canonicalId: string, q: DerivedQuery): string {
  const { base, query, hash } = splitQuery(canonicalId)
  return `${base}?${withPair(query, ownedQueryPair(q))}${hash}`
}

/**
 * The specifier an output of a file imports another output of that file by
 * (`targetId`: a derived id, or the canonical id for the env module): its
 * absolute path, as the Babel splitter imported split modules, with the query verbatim.
 * A `#` (`C#`, `project #2`) is escaped as `\0#`, the escape of
 * webpack-family requests (a `#` there starts a fragment). A `!` separates
 * loaders in such a request and has no escape: a path with one is imported
 * by its basename (`./route.tsx?…`), relative to the importer, its own file.
 * The Vite hosts resolve both forms with `resolveSameFileSpecifier`. Printed
 * only through the string printer (`specifierLiteral`).
 */
export function sameFileSpecifier(targetId: string): string {
  return realSpecifier(targetId, targetId)
}

/**
 * The specifier `importerId` imports `targetId` by, another file's module
 * included (`realId`: an import vouched for), printed as
 * `sameFileSpecifier` prints its own (another file's path is absolute,
 * whatever it holds).
 */
export function realSpecifier(targetId: string, importerId: string): string {
  const { base, query, hash } = splitQuery(targetId)
  const own = base.includes('!') && base === pathOfId(importerId)
  const path = own ? `./${base.slice(base.lastIndexOf('/') + 1)}` : base
  return `${path.replace(/#/g, '\0#')}${query.length > 0 ? `?${query}` : ''}${hash}`
}

/** An absolute path, POSIX or Windows (normalized: forward slashes). */
const ABSOLUTE_PATH_RE = /^(?:\/|[A-Za-z]:\/)/

/** A specifier `realSpecifier` may have printed that only `resolveSameFileSpecifier` resolves right: an owned key, the real key, or an escaped `#`. */
export const SAME_FILE_SPECIFIER_RE = new RegExp(
  `\0#|[?&](?:${[...Object.values(OWNED_QUERY_KEYS), REAL_QUERY_KEY].join('|')})(?:=|&|$)`,
)

/**
 * Resolves a specifier of `sameFileSpecifier` (Vite hosts; webpack and
 * Rspack resolve it themselves) to the id it names, without the file
 * system: only when it names the importer's own file. Null for any other
 * specifier: a browser URL (`/src/routes/a.tsx?tsr-split=component`, Vite
 * dev) looks absolute too and is Vite's to resolve.
 */
export function resolveSameFileSpecifier(
  specifier: string,
  importer: string | undefined,
): string | null {
  if (!importer) {
    return null
  }
  const own = normalizePath(identify(importer).path)
  let id = specifier.replace(/\0#/g, '#')
  if (id.startsWith('./')) {
    id = own.slice(0, own.lastIndexOf('/') + 1) + id.slice(2)
  }
  // (a vouched import names another file: `realSpecifier`)
  const target = identify(id)
  return normalizePath(target.path) === own ||
    (target.real !== null && ABSOLUTE_PATH_RE.test(target.path))
    ? id
    : null
}

/**
 * Bundler queries under which a file's module may not be its code: its
 * text, URL, inline data or a worker of it (`x.ts?raw`, `x.svg?inline`).
 * Which ones a script honours: `SCRIPT_ASSET_QUERY_RE` (`isAssetId`).
 */
export const ASSET_QUERY_RE =
  /[?&](?:raw|url|inline|worker|sharedworker)(?:&|$)/

/**
 * The asset queries under which a script's module is not its code (Vite's:
 * its text, URL or a worker of it). No bundler inlines a script
 * (`x.ts?inline` is its code); a host whose bundler runs a script's code
 * under another of them folds that query out of its ids (Rsbuild: `?url`,
 * `?sharedworker`).
 */
export const SCRIPT_ASSET_QUERY_RE =
  /[?&](?:raw|url|worker|sharedworker)(?:&|$)/

/** Whether an id's module is the file's text, URL, inline data or worker (an asset query it honours), not its code. */
export function isAssetId(id: string): boolean {
  return ASSET_QUERY_RE.test(id) && langFromId(id) === null
}

/** The extensions `langOfExtension` gives a language. */
const SCRIPT_EXTENSION = `(?:${Object.keys(SCRIPT_EXTENSIONS).join('|')})`

/** A query's `lang.<extension>` parameter (a Vue SFC's script block: `x.vue?vue&type=script&lang.ts`). */
const LANG_PARAM_RE = new RegExp(
  String.raw`(?:^|&)lang\.(${SCRIPT_EXTENSION})(?:$|&|=)`,
)

/**
 * The id filter of the ids `langFromId` gives a language, after an id
 * prefix (a regex source that matches no `?`): a script's extension before
 * the query, or a script's `lang.` parameter in it. A script's asset query
 * (`SCRIPT_ASSET_QUERY_RE`) is the filter's own exclusion. One definition
 * for every transform filter of script modules: a host's passes must agree
 * on which modules are scripts.
 */
export function scriptIdRe(prefix = ''): RegExp {
  return new RegExp(
    String.raw`^${prefix}[^?]*(?:\.${SCRIPT_EXTENSION}(?:$|\?)|\?(?:[^#]*&)?lang\.${SCRIPT_EXTENSION}(?:$|[&=#]))`,
  )
}

/** Query-aware language of an id: `.vue?vue&type=script&lang.ts` → 'ts'; non-JS (or a script's asset query, `x.ts?raw`) → null. */
export function langFromId(id: string): Lang | null {
  const { base, query, hash } = splitQuery(id)
  if (query.length > 0) {
    // (a bundler honours no asset query followed by a hash in the id: code)
    if (hash.length === 0 && SCRIPT_ASSET_QUERY_RE.test(`?${query}`)) {
      return null
    }
    const m = LANG_PARAM_RE.exec(query)
    if (m) {
      return langOfExtension(m[1]!)
    }
  }
  const dot = base.lastIndexOf('.')
  if (dot === -1) {
    return null
  }
  return langOfExtension(base.slice(dot + 1))
}

/** Whether the path is CommonJS by extension (`.cjs`, `.cts`): a safe non-transform (J4.16). */
export function isCommonJsPath(path: string): boolean {
  return /\.c[jt]s$/.test(path)
}

/** Content revision of an input text (plan freshness; never consumer invalidation). */
export function revision(code: string): string {
  return hash('sha1', code, 'base64url').slice(0, 22)
}

/** Stable digest of plain data (canonical JSON with sorted keys). */
export function digestOf(value: unknown): string {
  return hash('sha1', canonicalJson(value), 'base64url').slice(0, 22)
}

/**
 * JSON of plain data (strings, numbers, booleans, null, arrays and plain
 * objects) with sorted keys; a key whose value is `undefined` is left out,
 * as JSON does. Anything else throws: it has no faithful JSON, and two
 * different values would read as one.
 */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) {
    return 'null'
  }
  if (typeof value !== 'object') {
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      throw new TypeError(`canonicalJson: not plain data (${typeof value})`)
    }
    return JSON.stringify(value)
  }
  let out: string
  if (Array.isArray(value)) {
    out = '['
    for (let i = 0; i < value.length; i++) {
      if (i > 0) {
        out += ','
      }
      out += canonicalJson(value[i])
    }
    return out + ']'
  }
  const proto: unknown = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError('canonicalJson: not plain data (an object of a class)')
  }
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length > 1) {
    keys.sort()
  }
  out = '{'
  for (const key of keys) {
    const v = record[key]
    if (v !== undefined) {
      out +=
        (out.length > 1 ? ',' : '') +
        JSON.stringify(key) +
        ':' +
        canonicalJson(v)
    }
  }
  return out + '}'
}

/**
 * The key of an import edge: unique per (environment, importer, specifier,
 * form, origin) within a request. A plain join (one key per edge
 * per output on every compile); an id derived from it hashes it
 * (`edgeModuleKey`).
 */
export function edgeKeyOf(
  env: string,
  importer: string,
  rawSpecifier: string,
  form: string,
  origin = 'source',
): string {
  return `${env}\0${importer}\0${rawSpecifier}\0${form}\0${origin}`
}

export function planKeyString(key: PlanKey): string {
  return `${key.env}\0${key.canonicalId}\0${key.configKey}`
}
