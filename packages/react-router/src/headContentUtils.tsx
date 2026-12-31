import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import { _getHeadTags, deepEqual } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type {
  AnyRouteMatch,
  AssetCrossOriginConfig,
} from '@tanstack/router-core'

/**
 * Build the head/link/meta/script tags from the renderable presented prefix.
 * Used internally by `HeadContent`.
 */
export const useTags = (assetCrossOrigin?: AssetCrossOriginConfig) => {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce
  const getTags = (matches: Array<AnyRouteMatch>) =>
    _getHeadTags(matches, router.ssr?.manifest, nonce, assetCrossOrigin)

  if (isServer ?? router.isServer) {
    return getTags(router.stores.published.get())
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  return useSelector(
    router.stores.published,
    // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
    React.useCallback(getTags, [assetCrossOrigin, nonce, router]),
    { compare: deepEqual },
  )
}
