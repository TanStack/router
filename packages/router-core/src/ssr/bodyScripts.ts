import { addMatchTags } from '../head'
import { _getAssetMatches } from '../failure-placement'
import type { Manifest, RouterManagedTag } from '../manifest'
import type { AnyRouteMatch } from '../Matches'
import type { InitialHydrationScriptTags } from './hydrationScripts'

type ScriptTags = Array<RouterManagedTag>
export type SsrBodyScriptParts = readonly [ScriptTags, ScriptTags]

export function getSsrBodyScriptParts(
  matches: Array<AnyRouteMatch>,
  manifest: Manifest | undefined,
  nonce: string | undefined,
): SsrBodyScriptParts {
  const routeScripts: ScriptTags = []
  const manifestScripts: ScriptTags = []
  for (const { routeId, scripts } of _getAssetMatches(matches)) {
    addMatchTags(routeScripts, 'script', scripts, nonce)
    for (const { attrs, children } of manifest?.routes[routeId]?.scripts ??
      []) {
      manifestScripts.push({
        tag: 'script',
        attrs: { ...attrs, nonce },
        children,
      })
    }
  }
  return [routeScripts, manifestScripts]
}

export function composeSsrBodyScripts(
  [routeScripts, manifestScripts]: SsrBodyScriptParts,
  initialHydrationScripts?: InitialHydrationScriptTags,
): Array<RouterManagedTag> {
  if (!initialHydrationScripts) {
    return [...routeScripts, ...manifestScripts]
  }
  const scripts = [
    ...initialHydrationScripts.before,
    ...routeScripts,
    ...manifestScripts,
  ]
  if (initialHydrationScripts.boundary) {
    scripts.push(initialHydrationScripts.boundary)
  }
  return scripts
}
