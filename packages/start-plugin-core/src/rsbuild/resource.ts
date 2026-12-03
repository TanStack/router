import {
  SCRIPT_ASSET_QUERY_RE,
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
 * dropped. `type`, Rspack's type of the module when there is one: a
 * script's module Rspack types as a script is the file's code whatever
 * asset query its request has (`x.ts?url`, `?sharedworker`: Rsbuild's
 * script rules run it; `?raw` and `with { type: 'text' }` are
 * `asset/source`), so the query goes. A resolution has no type yet (an
 * importer's plan): the query stays, and the module's own compile judges
 * the file.
 */
export function canonicalResource(resource: string, type?: string): string {
  const normalized = webpackResourceId(resource)
  const q = normalized.indexOf('?')
  if (q === -1) {
    return normalized
  }
  const code =
    type?.startsWith('javascript') === true &&
    langFromId(normalized.slice(0, q)) !== null
  const query = normalized
    .slice(q + 1)
    .replace(/\?/g, '&')
    .split('&')
    .filter(
      (part) =>
        part !== '' &&
        !part.startsWith(RSC_PROXY_QUERY) &&
        !(code && SCRIPT_ASSET_QUERY_RE.test(`?${part}`)),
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
