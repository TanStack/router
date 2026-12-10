import { dehydrateSsrMatchId } from './ssr/ssr-match-id'

export type AssetCrossOrigin = 'anonymous' | 'use-credentials'
export type ScriptFormat = 'module' | 'iife'

export const DEV_STYLES_ATTR = 'data-tanstack-router-dev-styles'

export type AssetCrossOriginConfig =
  | AssetCrossOrigin
  | Partial<Record<'script' | 'stylesheet', AssetCrossOrigin>>

export type ManifestAssetLink =
  | string
  | {
      href: string
      crossOrigin?: AssetCrossOrigin
    }

export function getAssetCrossOrigin(
  assetCrossOrigin: AssetCrossOriginConfig | undefined,
  kind: 'script' | 'stylesheet',
): AssetCrossOrigin | undefined {
  if (!assetCrossOrigin) {
    return undefined
  }

  if (typeof assetCrossOrigin === 'string') {
    return assetCrossOrigin
  }

  return assetCrossOrigin[kind]
}

export function getManifestScriptFormat(
  manifest: { scriptFormat?: ScriptFormat } | undefined,
): ScriptFormat {
  return manifest?.scriptFormat ?? 'module'
}

export function getScriptPreloadAttrs(
  manifest: { scriptFormat?: ScriptFormat } | undefined,
  link: ManifestAssetLink,
  assetCrossOrigin?: AssetCrossOriginConfig,
): {
  rel: 'modulepreload' | 'preload'
  as?: 'script'
  href: string
  fetchPriority: 'low'
  crossOrigin?: AssetCrossOrigin
} {
  const preloadLink = resolveManifestAssetLink(link)
  const crossOrigin =
    getAssetCrossOrigin(assetCrossOrigin, 'script') ?? preloadLink.crossOrigin

  return {
    ...(getManifestScriptFormat(manifest) === 'iife'
      ? { rel: 'preload', as: 'script' }
      : { rel: 'modulepreload' }),
    href: preloadLink.href,
    fetchPriority: 'low',
    ...(crossOrigin ? { crossOrigin } : {}),
  }
}

export function resolveManifestAssetLink(link: ManifestAssetLink) {
  if (typeof link === 'string') {
    return { href: link, crossOrigin: undefined }
  }

  return link
}

export type Manifest = {
  scriptFormat?: ScriptFormat
  inlineStyle?: ManifestInlineCss
  routes: Record<string, ManifestRoute>
}

export type ServerManifest = {
  scriptFormat?: ScriptFormat
  inlineCss?: ServerManifestInlineCss
  routes: Record<string, ServerManifestRoute>
}

export type ServerManifestInlineCss = {
  styles: Record<string, string>
  templates?: Record<string, InlineCssTemplate>
}

export type InlineCssTemplate = {
  strings: Array<string>
  urls: Array<string>
}

export type ManifestRoute = {
  filePath?: string
  preloads?: Array<ManifestAssetLink>
  scripts?: Array<ManifestScript>
  css?: Array<ManifestCssLink>
}

export type ServerManifestRoute = ManifestRoute

export type ManifestRouteAssets = Pick<
  ManifestRoute,
  'preloads' | 'scripts' | 'css'
>

export type RouterManagedTitleTag = {
  tag: 'title'
  attrs?: Record<string, any>
  children: string
}

export type RouterManagedMetaTag = {
  tag: 'meta'
  attrs?: Record<string, any>
  children?: never
}

export type RouterManagedLinkTag = {
  tag: 'link'
  attrs?: Record<string, any>
  children?: never
}

export type RouterManagedScriptTag = {
  tag: 'script'
  attrs?: Record<string, any>
  children?: string
}

export type ManifestScript = Omit<RouterManagedScriptTag, 'tag'>

export type RouterManagedStyleTag = {
  tag: 'style'
  attrs?: Record<string, any>
  children?: string
  inlineCss?: true
}

export type RouterManagedTag =
  | RouterManagedTitleTag
  | RouterManagedMetaTag
  | RouterManagedLinkTag
  | RouterManagedScriptTag
  | RouterManagedStyleTag

export function appendUniqueUserTags(
  target: Array<RouterManagedTag>,
  tags: Array<RouterManagedTag>,
) {
  if (tags.length === 0) {
    return
  }

  if (tags.length === 1) {
    target.push(tags[0]!)
    return
  }

  const seen = new Set<string>()
  for (const tag of tags) {
    const key = JSON.stringify(tag)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    target.push(tag)
  }
}

export type ManifestCssLink =
  | string
  | {
      href: string
      crossOrigin?: AssetCrossOrigin
      [DEV_STYLES_ATTR]?: true
    }

export type ManifestInlineCss = {
  attrs?: Record<string, any>
  children?: string
}

export type RouterManagedInlineCssTag = RouterManagedStyleTag & {
  inlineCss: true
}

/**
 * Encode a route id as an SSR manifest key that cannot be read as a
 * relative URL by crawlers (#9110), without collisions.
 *
 * Match ids use the simpler `'/' -> '#'` encoding (`dehydrateSsrMatchId`,
 * #6742), but that is not injective for route ids: a custom id may itself
 * contain `'#'` (route init preserves it), so `'/a#b'` and `'/a/b'` would
 * both encode to `'#a#b'` and share one manifest entry. Escaping `'#'`
 * first and mapping `'/'` to the two-char `'#-''` makes this a prefix
 * code — `'##'` is a literal `'#'`, `'#-'` is a separator — so distinct
 * route ids always produce distinct keys, still with no `'/'` emitted.
 * There is no decoder: lookup applies this function to the raw route id
 * (see `getManifestRoute`).
 */
export function encodeManifestRouteKey(routeId: string): string {
  return routeId.replaceAll('#', '##').replaceAll('/', '#-')
}

/**
 * Look up a route's manifest entry by its raw route id.
 *
 * Dehydrated SSR manifests key routes by `encodeManifestRouteKey(routeId)`,
 * so the encoded key is tried first. The match-id form ('/' -> '#') is
 * still accepted for manifests dehydrated before this encoding existed,
 * as is the raw key for manifests that were never dehydrated (SSR-rendered
 * head/script collection, hand-built manifests in tests). Internal route
 * ids are never mutated.
 */
export function getManifestRoute(
  manifest: Manifest | undefined,
  routeId: string,
): ManifestRoute | undefined {
  if (!manifest) {
    return undefined
  }
  const encodedRouteId = encodeManifestRouteKey(routeId)
  if (encodedRouteId !== routeId) {
    const route = manifest.routes[encodedRouteId]
    if (route !== undefined) {
      return route
    }
  }
  const dehydratedRouteId = dehydrateSsrMatchId(routeId)
  if (dehydratedRouteId !== routeId && dehydratedRouteId !== encodedRouteId) {
    const route = manifest.routes[dehydratedRouteId]
    if (route !== undefined) {
      return route
    }
  }
  return manifest.routes[routeId]
}

export function getStylesheetHref(asset: ManifestCssLink) {
  return resolveManifestCssLink(asset).href
}

export function resolveManifestCssLink(link: ManifestCssLink) {
  if (typeof link === 'string') {
    return { href: link, crossOrigin: undefined }
  }

  return link
}

export function createInlineCssStyleAsset(css: string): ManifestInlineCss {
  return {
    attrs: {
      suppressHydrationWarning: true,
    },
    children: css,
  }
}

export function createInlineCssPlaceholderAsset(): ManifestInlineCss {
  return {
    attrs: {
      suppressHydrationWarning: true,
    },
  }
}
