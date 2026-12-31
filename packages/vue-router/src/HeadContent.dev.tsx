import * as Vue from 'vue'
import { DEV_STYLES_ATTR } from '@tanstack/router-core'
import { useDocumentTags } from './Asset'
import { useTags } from './headContentUtils'
import type { AssetCrossOriginConfig } from '@tanstack/router-core'

/**
 * @description The `HeadContent` component is used to render meta tags, links, and scripts for the current route.
 * It should be rendered in the `<head>` of your document.
 *
 * Development version: the styles that the server adds for the first paint go
 * as soon as the modules of the page have added theirs.
 */
export const HeadContent = Vue.defineComponent({
  name: 'HeadContent',
  props: {
    assetCrossOrigin: {
      type: [String, Object] as Vue.PropType<AssetCrossOriginConfig>,
      default: undefined,
    },
  },
  setup(props) {
    Vue.onMounted(() => {
      document
        .querySelectorAll(`link[${DEV_STYLES_ATTR}]`)
        .forEach((element) => element.remove())
    })
    return useDocumentTags(useTags(props.assetCrossOrigin), true)
  },
})
