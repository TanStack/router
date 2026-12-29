import * as Vue from 'vue'
import { getScrollRestorationScriptForRouter } from '@tanstack/router-core/scroll-restoration-script'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { ScriptOnce } from './ScriptOnce'
import type { AnyRouter } from '@tanstack/router-core'

type SsrScrollRestorationState = {
  emitted: boolean
}

const ssrScrollRestorationKey: Vue.InjectionKey<SsrScrollRestorationState> =
  Symbol('tsr-ssr-scroll-restoration')

export function provideSsrScrollRestorationState() {
  Vue.provide(ssrScrollRestorationKey, { emitted: false })
}

export function injectSsrScrollRestorationState() {
  return Vue.inject(ssrScrollRestorationKey, null)
}

export function takeSsrScrollRestorationScript(
  router: AnyRouter,
  ssrState: SsrScrollRestorationState | null,
): string | null {
  if (!(isServer ?? router.isServer) || !router.options.scrollRestoration) {
    return null
  }

  if (ssrState?.emitted) {
    return null
  }

  const script = getScrollRestorationScriptForRouter(router)
  if (!script) {
    return null
  }

  if (ssrState) {
    ssrState.emitted = true
  }

  return script
}

export const ScrollRestoration = Vue.defineComponent({
  name: 'ScrollRestoration',
  setup() {
    const router = useRouter()
    const ssrState = injectSsrScrollRestorationState()

    return () => {
      const script = takeSsrScrollRestorationScript(router, ssrState)

      if (script) {
        return <ScriptOnce children={script} />
      }

      return null
    }
  },
})
