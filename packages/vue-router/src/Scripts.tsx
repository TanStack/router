import * as Vue from 'vue'
import {
  composeSsrBodyScripts,
  getSsrBodyScriptParts,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useDocumentTags } from './Asset'
import { useRouterStore } from './routerStores'
import { useRouter } from './useRouter'

/**
 * During streaming SSR, `<Scripts>` marks where late hydration scripts may
 * begin to be inserted.
 */
export const Scripts = Vue.defineComponent({
  name: 'Scripts',
  setup() {
    const router = useRouter()
    const matches = useRouterStore(router, router.stores.published)
    return useDocumentTags(() =>
      composeSsrBodyScripts(
        getSsrBodyScriptParts(
          Vue.toRaw(matches.value),
          router.ssr?.manifest,
          router.options.ssr?.nonce,
        ),
        (isServer ?? router.isServer)
          ? router.serverSsr?.takeInitialHydrationScriptTags()
          : undefined,
      ),
    )
  },
})
