import * as Vue from 'vue'
import { _openLocation, getLocationChangeInfo } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import type { AnyRouteMatch } from '@tanstack/router-core'

export function useTransitionerSetup() {
  const router = useRouter()
  if (isServer ?? router.isServer) {
    return
  }

  let transitionOwner: Array<AnyRouteMatch> | undefined
  router.startTransition = async (fn, expected) => {
    transitionOwner = expected
    fn()
    await Vue.nextTick()
    return transitionOwner === expected
  }

  Vue.onMounted(() => {
    Vue.onUnmounted(router.history.subscribe(router.load))
    const loaded = _openLocation(router)
    if (loaded) {
      router.emit({
        type: 'onRendered',
        ...getLocationChangeInfo(loaded, loaded),
      })
    }
  })
}

/** @deprecated Use useTransitionerSetup() instead. */
export const Transitioner = Vue.defineComponent({
  name: 'Transitioner',
  setup() {
    useTransitionerSetup()
    return () => null
  },
})
