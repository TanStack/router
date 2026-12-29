import { MetaProvider } from '@solidjs/meta'
import { For } from 'solid-js'
import { isServer } from '@tanstack/router-core/isServer'
import { Asset } from './Asset'
import { useTags } from './headContentUtils'
import { renderSsrScrollRestoration } from './scroll-restoration'
import { useRouter } from './useRouter'
import type { AnyRouter, AssetCrossOriginConfig } from '@tanstack/router-core'

export interface HeadContentProps {
  assetCrossOrigin?: AssetCrossOriginConfig
}

// Keep the client constant undefined so the server-only script can be dropped.
const renderHeadScrollRestoration =
  isServer === false
    ? undefined
    : (router: AnyRouter) => renderSsrScrollRestoration(router, 'head')

/**
 * @description The `HeadContent` component is used to render meta tags, links, and scripts for the current route.
 * When using full document hydration (hydrating from `<html>`), this component should be rendered in the `<body>`
 * to ensure it's part of the reactive tree and updates correctly during client-side navigation.
 * The component uses portals internally to render content into the `<head>` element.
 */
export function HeadContent(props: HeadContentProps) {
  const router = useRouter()
  const tags = useTags(props.assetCrossOrigin)

  return (
    <>
      <MetaProvider>
        <For each={tags()}>{(tag) => <Asset {...tag} />}</For>
      </MetaProvider>
      {renderHeadScrollRestoration?.(router)}
    </>
  )
}
