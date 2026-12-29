import * as Vue from 'vue'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { useRouter } from './useRouter'
import { ScriptOnce } from './ScriptOnce'

type SsrScrollRestorationState = {
  emittedInHead: boolean
}

const ssrScrollRestorationKey: Vue.InjectionKey<SsrScrollRestorationState> =
  Symbol('tsr-ssr-scroll-restoration')

export function provideSsrScrollRestorationState() {
  Vue.provide(ssrScrollRestorationKey, { emittedInHead: false })
}

export const ScrollRestoration = Vue.defineComponent({
  name: 'ScrollRestoration',
  props: {
    placement: {
      type: String as Vue.PropType<'head' | 'match'>,
      default: 'match',
    },
  },
  setup(props) {
    const router = useRouter()
    const ssrState = Vue.inject(ssrScrollRestorationKey, null)

    return () => {
      if (props.placement === 'match' && ssrState?.emittedInHead) {
        return null
      }

      const script = getScrollRestorationScriptForRouter(router)

      if (script) {
        if (props.placement === 'head' && ssrState) {
          ssrState.emittedInHead = true
        }
        return <ScriptOnce children={script} />
      }

      return null
    }
  },
})
