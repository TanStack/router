import { onMount } from 'solid-js'
import { DEV_STYLES_ATTR } from '@tanstack/router-core'
import { HeadContent as BaseHeadContent } from './HeadContent'
import type { HeadContentProps } from './HeadContent'

/**
 * @description The `HeadContent` component is used to render meta tags, links, and scripts for the current route.
 * When using full document hydration (hydrating from `<html>`), this component should be rendered in the `<body>`
 * to ensure it's part of the reactive tree and updates correctly during client-side navigation.
 * It keeps the tags in the `<head>` element.
 *
 * Development version: the styles that the server adds for the first paint go
 * as soon as the modules of the page have added theirs.
 */
export function HeadContent(props: HeadContentProps) {
  onMount(() => {
    document
      .querySelectorAll(`link[${DEV_STYLES_ATTR}]`)
      .forEach((element) => element.remove())
  })
  return <BaseHeadContent {...props} />
}
