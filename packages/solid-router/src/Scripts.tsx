import * as Solid from 'solid-js'
import {
  composeSsrBodyScripts,
  getSsrBodyScriptParts,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useDocumentTags } from './Asset'
import { useRouter } from './useRouter'

/**
 * During streaming SSR, `<Scripts>` marks where late hydration scripts may
 * begin to be inserted.
 */
export const Scripts = () => {
  const router = useRouter()
  const scripts = Solid.createMemo(() =>
    composeSsrBodyScripts(
      getSsrBodyScriptParts(
        router.stores.published.get(),
        router.ssr?.manifest,
        router.options.ssr?.nonce,
      ),
      (isServer ?? router.isServer)
        ? router.serverSsr?.takeInitialHydrationScriptTags()
        : undefined,
    ),
  )
  return useDocumentTags(scripts)
}
