import * as Vue from 'vue'
import { _createTagUpdater, _renderTags } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type { RouterManagedTag } from '@tanstack/router-core'

/**
 * Keeps tags in the document for as long as the component is there. The server
 * renders them in the place of the component. Returns its render function.
 */
export function useDocumentTags(
  getTags: () => Array<RouterManagedTag>,
  head?: boolean,
) {
  const router = useRouter()

  if (isServer ?? router.isServer) {
    const tags = getTags()
    return () => [Vue.createStaticVNode(_renderTags(tags), tags.length)]
  }

  const tags = Vue.computed(getTags)
  for (const scripts of [false, true]) {
    const update = _createTagUpdater(scripts, !!router.ssr, head)
    Vue.watchEffect(() => update(tags.value), {
      // A script runs when the page is in the document.
      flush: scripts ? 'post' : 'pre',
    })
    Vue.onUnmounted(() => update())
  }
  // Vue takes over what the document has here, from `<!--[-->` to `<!--]-->`,
  // without a look at it.
  const rendered: Array<Vue.VNode> = []
  let node: any = Vue.getCurrentInstance()!.vnode.el
  while ((node = node?.nextSibling) && node.data !== ']') {
    rendered.push(Vue.h(node.localName))
  }
  return () => rendered
}

export const Asset = Vue.defineComponent({
  name: 'Asset',
  props: ['tag', 'attrs', 'children', 'inlineCss'],
  setup: (props) => useDocumentTags(() => [props as RouterManagedTag]),
}) as unknown as (tag: RouterManagedTag) => any
