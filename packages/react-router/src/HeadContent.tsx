'use client'

import * as React from 'react'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset, renderServerAssets } from './Asset'
import { ScrollRestoration } from './scroll-restoration'
import { useRouter } from './useRouter'
import { useTags } from './headContentUtils'
import type { AssetCrossOriginConfig } from '@tanstack/router-core'

export interface HeadContentProps {
  assetCrossOrigin?: AssetCrossOriginConfig
}

/**
 * Render route-managed head tags (title, meta, links, styles, head scripts).
 * Place inside the document head of your app shell.
 * @link https://tanstack.com/router/latest/docs/framework/react/guide/document-head-management
 */
export function HeadContent(props: HeadContentProps) {
  const tags = useTags(props.assetCrossOrigin)
  const router = useRouter()
  const nonce = router.options.ssr?.nonce

  if (isServer ?? router.isServer) {
    return router.options.scrollRestoration ? (
      <>
        {renderServerAssets(tags, nonce)}
        <ScrollRestoration placement="head" />
      </>
    ) : (
      renderServerAssets(tags, nonce)
    )
  }

  return (
    <>
      {tags.map((tag) => (
        <Asset {...tag} key={`tsr-meta-${JSON.stringify(tag)}`} nonce={nonce} />
      ))}
    </>
  )
}
