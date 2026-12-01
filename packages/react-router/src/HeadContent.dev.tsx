'use client'

import * as React from 'react'
import { DEV_STYLES_ATTR } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset, renderServerAssets } from './Asset'
import { useRouter } from './useRouter'
import { useHydrated } from './ClientOnly'
import { buildTagsFromMatches, useTags } from './headContentUtils'
import type { HeadContentProps } from './HeadContent'

/**
 * Render route-managed head tags (title, meta, links, styles, head scripts).
 * Place inside the document head of your app shell.
 *
 * Development version: filters out dev styles link after hydration and
 * includes a fallback cleanup effect for hydration mismatch cases.
 *
 * @link https://tanstack.com/router/latest/docs/framework/react/guide/document-head-management
 */
export function HeadContent(props: HeadContentProps) {
  const router = useRouter()
  const nonce = router.options.ssr?.nonce

  if (isServer ?? router.isServer) {
    return renderServerAssets(
      buildTagsFromMatches(
        router,
        nonce,
        router.stores.matches.get(),
        props.assetCrossOrigin,
      ),
      nonce,
    )
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const tags = useTags(props.assetCrossOrigin)
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  const hydrated = useHydrated()

  // Fallback cleanup for hydration mismatch cases
  // Runs when hydration completes to remove any orphaned dev styles links from DOM
  // eslint-disable-next-line react-hooks/rules-of-hooks -- condition is static
  React.useEffect(() => {
    if (hydrated) {
      document
        .querySelectorAll(`link[${DEV_STYLES_ATTR}]`)
        .forEach((el) => el.remove())
    }
  }, [hydrated])

  // Filter out dev styles after hydration
  const filteredTags = hydrated
    ? tags.filter(
        (tag) => tag.tag !== 'link' || tag.attrs?.[DEV_STYLES_ATTR] !== true,
      )
    : tags

  return (
    <>
      {filteredTags.map((tag) => (
        <Asset {...tag} key={`tsr-meta-${JSON.stringify(tag)}`} nonce={nonce} />
      ))}
    </>
  )
}
