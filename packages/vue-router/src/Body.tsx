import * as Vue from 'vue'
import { isServer } from '@tanstack/router-core/isServer'

export const Body = Vue.defineComponent({
  name: 'Body',
  setup(_, { slots }) {
    return () => {
      const page = Vue.h(
        'div',
        { 'data-allow-mismatch': '' },
        slots.default?.(),
      )
      return (isServer ?? typeof window === 'undefined')
        ? // What `<Html>` renders in the browser.
          Vue.h('body', Vue.h('div', { id: '__app' }, [[page, null]]))
        : page
    }
  },
})
