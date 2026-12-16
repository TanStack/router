import { useSelector } from '@tanstack/react-store'
import {
  composeSsrBodyScripts,
  deepEqual,
  getSsrBodyScriptParts,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Script, renderServerScript } from './Asset'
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
    for (const script of parts[1]) {
      if (typeof script.attrs?.src === 'string') {
        const scriptWithHoist = script as ScriptRenderAsset
        scriptWithHoist.preventScriptHoist = true
      }
    }
    return renderServerScripts(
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

function renderServerScripts(scripts: Array<ScriptRenderAsset>) {
  return (
    <>
      {scripts.map((asset, i) =>
        renderServerScript(
          asset.attrs,
          asset.children,
          asset.preventScriptHoist,
          `tsr-scripts-${asset.tag}-${i}`,
        ),
      )}
    </>
  )
}
