import * as Vue from 'vue'
import { isServer } from '@tanstack/router-core/isServer'
import { rootScrollScript } from './matchContext'
import { ScriptOnce } from './ScriptOnce'

export const Body = Vue.defineComponent({
  name: 'Body',
  setup(_, { slots }) {
    const script =
      (isServer ?? typeof window === 'undefined')
        ? Vue.inject(rootScrollScript, undefined)
        : undefined
    const renderApp = () =>
      Vue.h('div', { 'data-allow-mismatch': '' }, slots.default?.())
    return (isServer ?? typeof window === 'undefined')
      ? () => {
          const root = Vue.h('div', { id: '__app' }, renderApp())
          return Vue.h(
            'body',
            null,
            script ? [root, Vue.h(ScriptOnce, { children: script })] : root,
          )
        }
      : renderApp
  },
})
