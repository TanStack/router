import * as Vue from 'vue'
import { _lazyComponent, _reloadOnMissingModule } from '@tanstack/router-core'
import { Outlet } from './Match'
import { ClientOnly } from './ClientOnly'
import type { AsyncRouteComponent } from './route'

export function lazyRouteComponent<
  T extends Record<string, any>,
  TKey extends keyof T = 'default',
>(
  importer: () => Promise<T>,
  exportName?: TKey,
  ssr?: () => boolean,
): T[TKey] extends (props: infer TProps) => any
  ? AsyncRouteComponent<TProps>
  : never {
  // On the server, a component without SSR is neither imported nor rendered.
  const skipSsr = () => typeof document === 'undefined' && ssr?.() === false
  // Create a lazy component wrapper using defineComponent so it works in Vue SFC templates
  const lazyComp = Vue.defineComponent({
    name: 'LazyRouteComponent',
    setup(props: any) {
      // Create refs to track component state
      // Use shallowRef for component to avoid making it reactive (Vue warning)
      const loaded = skipSsr() ? () => null : load.value
      const component = Vue.shallowRef<any>(loaded && Vue.markRaw(loaded))
      const errorState = Vue.ref<any>(load.error)
      const loading = Vue.ref(!component.value && !errorState.value)

      // Setup effect to load the component when this component is used
      Vue.onMounted(() => {
        if (!component.value && !errorState.value) {
          loading.value = true

          load().then(
            (result) => {
              // Use markRaw to prevent Vue from making the component reactive
              component.value = result && Vue.markRaw(result)
              loading.value = false
            },
            (err) => {
              errorState.value = err
              loading.value = false
            },
          )
        }
      })

      // Return a render function
      return () => {
        if (errorState.value) {
          if (_reloadOnMissingModule(errorState.value)) {
            return null
          }
          throw errorState.value
        }

        // If we're still loading or don't have a component yet, use a suspense pattern
        if (loading.value || !component.value) {
          return Vue.h('div', null) // Empty div while loading
        }

        // If SSR is disabled for this component
        if (ssr?.() === false) {
          return Vue.h(
            ClientOnly,
            {
              fallback: Vue.h(Outlet),
            },
            {
              default: () => Vue.h(component.value, props),
            },
          )
        }

        // Regular render with the loaded component
        return Vue.h(component.value, props)
      }
    },
  })

  const load = _lazyComponent(lazyComp, importer, exportName)
  if (ssr) {
    lazyComp.preload = () => (skipSsr() ? Promise.resolve() : load())
  }

  return lazyComp as any
}
