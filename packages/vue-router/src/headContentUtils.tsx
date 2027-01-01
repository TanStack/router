import { toRaw } from 'vue'
import { _getHeadTags } from '@tanstack/router-core'
import { useRouterStore } from './routerStores'
import { useRouter } from './useRouter'
import type { AssetCrossOriginConfig } from '@tanstack/router-core'

/** A getter for the tags of the pages that are rendered. */
export const useTags = (assetCrossOrigin?: AssetCrossOriginConfig) => {
  const router = useRouter()
  const matches = useRouterStore(router, router.stores.published)
  return () =>
    _getHeadTags(
      // Without the proxies of a readonly ref.
      toRaw(matches.value),
      router.ssr?.manifest,
      router.options.ssr?.nonce,
      assetCrossOrigin,
    )
}
