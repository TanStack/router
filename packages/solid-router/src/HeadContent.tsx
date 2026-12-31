import { useDocumentTags } from './Asset'
import { useTags } from './headContentUtils'
import type { AssetCrossOriginConfig } from '@tanstack/router-core'

export interface HeadContentProps {
  assetCrossOrigin?: AssetCrossOriginConfig
}

/**
 * @description The `HeadContent` component is used to render meta tags, links, and scripts for the current route.
 * When using full document hydration (hydrating from `<html>`), this component should be rendered in the `<body>`
 * to ensure it's part of the reactive tree and updates correctly during client-side navigation.
 * It keeps the tags in the `<head>` element.
 */
export function HeadContent(props: HeadContentProps) {
  return useDocumentTags(useTags(props.assetCrossOrigin), true)
}
