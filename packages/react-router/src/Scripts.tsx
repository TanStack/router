import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  composeSsrBodyScripts,
  getSsrBodyScriptParts,
  replaceEqualDeep,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset } from './Asset'
import { useRouter } from './useRouter'
import type { RouterManagedTag } from '@tanstack/router-core'

type ScriptRenderAsset = RouterManagedTag & {
  preventScriptHoist?: boolean
}

const routeScriptAttrs = { suppressHydrationWarning: true }

/**
 * Render body script tags collected from route matches and SSR manifests.
 * During streaming SSR, `<Scripts>` marks where late hydration scripts may
 * begin to be inserted.
 */
export const Scripts = () => {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce
  let scripts: Array<ScriptRenderAsset>

  if (isServer ?? router.isServer) {
    const parts = getSsrBodyScriptParts(
      router.stores.matches.get(),
      router.ssr?.manifest,
      nonce,
      routeScriptAttrs,
    )
    for (const script of parts[1]) {
      if (typeof script.attrs?.src === 'string') {
        const scriptWithHoist = script as ScriptRenderAsset
        scriptWithHoist.preventScriptHoist = true
      }
    }
    scripts = composeSsrBodyScripts(
      parts,
      router.serverSsr?.takeInitialHydrationScriptTags(),
    )
  } else {
    const prevRef =
      // @ts-expect-error -- init to undefined without writing `undefined` to shave bytes
      // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
      React.useRef<Array<ScriptRenderAsset>>()
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const selectScripts = React.useCallback(
      (matches: Array<any>) =>
        (prevRef.current = replaceEqualDeep(
          prevRef.current,
          composeSsrBodyScripts(
            getSsrBodyScriptParts(
              matches,
              router.ssr?.manifest,
              nonce,
              routeScriptAttrs,
            ),
          ),
        )),
      [nonce, router],
    )
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    scripts = useSelector(router.stores.matches, selectScripts)
  }

  return (
    <>
      {scripts.map((asset, i) => (
        <Asset {...asset} key={`tsr-scripts-${asset.tag}-${i}`} />
      ))}
    </>
  )
}
