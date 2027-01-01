'use client'

import * as React from 'react'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset, renderServerAssets } from './Asset'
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

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  if (isServer ?? useRouter().isServer) {
    return renderServerAssets(tags)
  }

  return (
    <>
      {tags.map((tag) => (
        <Asset {...tag} key={JSON.stringify(tag)} />
      ))}
    </>
  )
}
