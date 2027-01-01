import * as Vue from 'vue'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type { AnyRouter } from '@tanstack/router-core'

/** A script that removes its element as soon as it has run. */
export function renderScriptOnce(router: AnyRouter, children: string) {
  return Vue.h('script', {
    nonce: router.options.ssr?.nonce,
    innerHTML: children + ';document.currentScript.remove()',
  })
}

export const ScriptOnce = Vue.defineComponent({
  name: 'ScriptOnce',
  props: {
    children: {
      type: String,
      required: true,
    },
  },
  setup(props) {
    const router = useRouter()
    return () =>
      (isServer ?? router.isServer)
        ? [renderScriptOnce(router, props.children)]
        : []
  },
})
