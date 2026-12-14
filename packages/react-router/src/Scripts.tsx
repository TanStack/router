import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import {
  composeSsrBodyScripts,
  deepEqual,
  getClientBodyScripts,
  getSsrBodyScriptParts,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset } from './Asset'
import { useRouter } from './useRouter'
import type { AnyRouteMatch, RouterManagedTag } from '@tanstack/router-core'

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
  let scripts: ReadonlyArray<ScriptRenderAsset>

  if (isServer ?? router.isServer) {
    const parts = getSsrBodyScriptParts(
      router.stores.matches.get(),
      router.ssr?.manifest,
      router.options.ssr?.nonce,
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
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    const selectScripts = React.useCallback(
      (matches: Array<AnyRouteMatch>) =>
        getClientBodyScripts(
          matches,
          router.ssr?.manifest,
          router.options.ssr?.nonce,
          routeScriptAttrs,
        ),
      // `router.options.ssr?.nonce` invalidates the selector when a re-render
      // observes a `router.update` nonce change without a new `matches` snapshot.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [router, router.options.ssr?.nonce],
    )
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    scripts = useSelector(router.stores.matches, selectScripts, {
      compare: deepEqual,
    })
  }

  return (
    <>
      {scripts.map((asset, i) => (
        <Asset {...asset} key={`tsr-scripts-${asset.tag}-${i}`} />
      ))}
    </>
  )
}
