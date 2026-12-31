import * as Solid from 'solid-js'
import { _getHeadTags } from '@tanstack/router-core'
import { useRouter } from './useRouter'
import type { AssetCrossOriginConfig } from '@tanstack/router-core'

/**
 * Build the head/link/meta/script tags from the renderable presented prefix.
 * Used internally by `HeadContent`.
 */
export const useTags = (assetCrossOrigin?: AssetCrossOriginConfig) => {
  const router = useRouter()
  return Solid.createMemo(() =>
    _getHeadTags(
      router.stores.published.get(),
      router.ssr?.manifest,
      router.options.ssr?.nonce,
      assetCrossOrigin,
    ),
  )
}
