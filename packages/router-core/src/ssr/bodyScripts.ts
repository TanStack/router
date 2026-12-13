import { _getAssetMatches } from '../load-client'
import type { Manifest, RouterManagedTag } from '../manifest'
import type { AnyRouteMatch } from '../Matches'
import type { InitialHydrationScriptTags } from './hydrationScripts'

type ScriptTags = Array<RouterManagedTag>
export type SsrBodyScriptParts = readonly [ScriptTags, ScriptTags]

const emptyScripts: ReadonlyArray<RouterManagedTag> = []

export function getSsrBodyScriptParts(
  matches: Array<AnyRouteMatch>,
  manifest: Manifest | undefined,
  nonce: string | undefined,
  routeScriptAttrs?: Record<string, unknown>,
): SsrBodyScriptParts {
  const assetMatches = _getAssetMatches(matches)
  const routeScripts: ScriptTags = []
  const manifestScripts: ScriptTags = []
  for (const match of assetMatches) {
    if (Array.isArray(match.scripts)) {
      for (const script of match.scripts) {
        if (!script) {
          continue
        }
        const { children, ...attrs } = script
        routeScripts.push({
          tag: 'script',
          attrs: { ...attrs, ...routeScriptAttrs, nonce },
          children,
        })
      }
    }
    if (manifest) {
      const assets = manifest.routes[match.routeId]?.scripts
      if (assets) {
        for (const asset of assets) {
          manifestScripts.push({
            tag: 'script',
            attrs: { ...asset.attrs, nonce },
            children: asset.children,
          })
        }
      }
    }
  }
  return [routeScripts, manifestScripts]
}

export function getClientBodyScripts(
  matches: Array<AnyRouteMatch>,
  manifest: Manifest | undefined,
  nonce: string | undefined,
  routeScriptAttrs?: Record<string, unknown>,
): ReadonlyArray<RouterManagedTag> {
  const assetMatches = _getAssetMatches(matches)
  let scripts: ScriptTags | undefined
  for (const match of assetMatches) {
    if (Array.isArray(match.scripts)) {
      for (const script of match.scripts) {
        if (script) {
          const { children, ...attrs } = script
          ;(scripts ??= []).push({
            tag: 'script',
            attrs: { ...attrs, ...routeScriptAttrs, nonce },
            children,
          })
        }
      }
    }
  }
  if (manifest) {
    for (const match of assetMatches) {
      const assets = manifest.routes[match.routeId]?.scripts
      if (assets) {
        for (const asset of assets) {
          ;(scripts ??= []).push({
            tag: 'script',
            attrs: { ...asset.attrs, nonce },
            children: asset.children,
          })
        }
      }
    }
  }
  return scripts ?? emptyScripts
}

export function composeSsrBodyScripts(
  [routeScripts, manifestScripts]: SsrBodyScriptParts,
  initialHydrationScripts?: InitialHydrationScriptTags,
): Array<RouterManagedTag> {
  if (!initialHydrationScripts) {
    return [...routeScripts, ...manifestScripts]
  }
  return [
    ...initialHydrationScripts.before,
    ...routeScripts,
    ...manifestScripts,
    initialHydrationScripts.boundary,
  ]
}
