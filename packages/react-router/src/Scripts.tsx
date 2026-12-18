import { useSelector } from '@tanstack/react-store'
import {
  composeSsrBodyScripts,
  deepEqual,
  getSsrBodyScriptParts,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Script, renderServerAssets } from './Asset'
import { useRouter } from './useRouter'
import type { RouterManagedTag } from '@tanstack/router-core'

type ScriptRenderAsset = RouterManagedTag & {
  preventScriptHoist?: boolean
}

/**
 * Render body script tags collected from route matches and SSR manifests.
 * During streaming SSR, `<Scripts>` marks where late hydration scripts may
 * begin to be inserted.
 */
export const Scripts = () => {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce

  if (isServer ?? router.isServer) {
    const activeMatches = router.stores.published.get()
    const parts = getSsrBodyScriptParts(
      activeMatches,
      router.ssr?.manifest,
      nonce,
    )
    const manifestScripts: Array<ScriptRenderAsset> = parts[1]
    for (const script of manifestScripts) {
      if (typeof script.attrs?.src === 'string') {
        script.preventScriptHoist = true
      }
    }
    return renderServerAssets(
      composeSsrBodyScripts(
        parts,
        router.serverSsr?.takeInitialHydrationScriptTags(),
      ),
    )
  }

  const getScripts = (matches: Array<any>) => {
    const [routeScripts, manifestScripts] = getSsrBodyScriptParts(
      matches,
      router.ssr?.manifest,
      nonce,
    )
    return [...routeScripts, ...manifestScripts]
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const scripts = useSelector(router.stores.published, getScripts, {
    compare: deepEqual,
  })

  return (
    <>
      {scripts.map((asset, i) => (
        <Script key={`tsr-scripts-${asset.tag}-${i}`} asset={asset} />
      ))}
    </>
  )
}
