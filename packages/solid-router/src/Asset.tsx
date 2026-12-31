import * as Solid from 'solid-js'
import { ssr, useAssets } from 'solid-js/web'
import { _createTagUpdater, _renderTags } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type { RouterManagedTag } from '@tanstack/router-core'

/**
 * Keeps tags in the document for as long as the component is there. The server
 * renders them in the head. Without `head`, the scripts that the browser runs
 * are in the place of the component. Returns what the component renders.
 */
export function useDocumentTags(
  getTags: () => Array<RouterManagedTag>,
  head?: boolean,
): Solid.JSX.Element {
  const router = useRouter()

  if (isServer ?? router.isServer) {
    const tags = getTags()
    const render = (scripts?: boolean) =>
      ssr(_renderTags(tags, scripts)) as unknown as Solid.JSX.Element
    // Solid removes what it finds in the place of the component as soon as
    // something next to it changes. That is too early for all other tags.
    const html = render(head ? undefined : false)
    useAssets(() => html)
    return head ? null : render(true)
  }

  for (const scripts of [false, true]) {
    const update = _createTagUpdater(scripts, !!router.ssr, head)
    // A script runs when the page is in the document.
    const effect = scripts ? Solid.createEffect : Solid.createRenderEffect
    effect(() => update(getTags()))
    // Outside of an effect, it would run as soon as a transition starts to
    // prepare what replaces the component.
    Solid.createRenderEffect(() => Solid.onCleanup(() => update()))
  }
  return null
}

export function Asset(tag: RouterManagedTag): Solid.JSX.Element {
  return useDocumentTags(() => [tag])
}
