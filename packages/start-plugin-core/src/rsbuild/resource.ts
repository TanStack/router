import {
  langFromId,
  normalizePath,
  pathOfId,
  webpackResourceId,
} from '@tanstack/router-utils/compiler'

/**
 * A module resource as a compiler id. Rspack's RSC plugin requests a
 * `'use server-entry'` module's original content under its own query,
 * appended with a second `?` (`file?tss-serverfn-split?rsc-server-entry-proxy=true`):
 * the identity parser reads one query, so later `?` become `&`, and that
 * query names no other source (the same text, the same plan: the server fn
 * registry must point the resolver at `file?tss-serverfn-split`), so it is
 * dropped. So are the asset queries Rsbuild's script rules ignore on a
 * script (`x.ts?url`, `?sharedworker`: the file's code, which Vite's would
 * not be; it honours `?raw` and `?worker`).
 */
export function canonicalResource(resource: string): string {
  const normalized = webpackResourceId(resource)
  const q = normalized.indexOf('?')
  if (q === -1) {
    return normalized
  }
  const script = langFromId(normalized.slice(0, q)) !== null
  const query = normalized
    .slice(q + 1)
    .replace(/\?/g, '&')
    .split('&')
    .filter(
      (part) =>
        part !== '' &&
        !part.startsWith(RSC_PROXY_QUERY) &&
        !(script && IGNORED_SCRIPT_QUERIES.has(part)),
    )
    .join('&')
  return query.length > 0
    ? `${normalized.slice(0, q)}?${query}`
    : normalized.slice(0, q)
}

/**
 * The file of a module resource, as the plans and records spell it
 * (`identify(canonicalResource(resource)).path`: the id before its query),
 * without parsing the query: the check asks it of every module of a
 * compilation.
 */
export function resourcePath(resource: string): string {
  return pathOfId(webpackResourceId(resource))
}

/** Rspack's RSC plugin's query on a server entry's original module. */
const RSC_PROXY_QUERY = 'rsc-server-entry-proxy'

/** The asset queries (`SCRIPT_ASSET_QUERY_RE`) under which Rsbuild runs a script's code. */
const IGNORED_SCRIPT_QUERIES = new Set(['url', 'sharedworker'])

/**
 * Whether a module (by its resource, or its `nameForCondition()`) is at one
 * of `files`, paths Start builds (on Windows, a virtual module's
 * `${root}/node_modules/.virtual/…` keeps the root's backslashes): the
 * resource as a compiler id (`canonicalResource`: slashes, a `#` unescaped)
 * against the files normalized. The resource as Rspack hands it has the
 * platform's separators and escapes a `#` (#9038).
 */
export function resourceAtFiles(
  files: Iterable<string>,
): (resource: string) => boolean {
  const ids = new Set([...files].map(normalizePath))
  return (resource) => ids.has(canonicalResource(resource))
}
