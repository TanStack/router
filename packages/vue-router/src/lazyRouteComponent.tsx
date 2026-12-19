import * as Vue from 'vue'
import { isModuleNotFoundError } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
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
  let loadPromise: Promise<void> | undefined
  let comp: T[TKey] | T['default'] | null = null
  let failure: { cause: unknown } | undefined
  let attemptedReload = false

  const load = () => {
    // If we're on the server and SSR is disabled for this component
    if ((isServer ?? typeof document === 'undefined') && ssr?.() === false) {
      return Promise.resolve()
    }

    // Use existing promise or create new one
    if (!loadPromise) {
      loadPromise = importer()
        .then((res) => {
          if (!(isServer ?? typeof document === 'undefined')) {
            loadPromise = undefined
            ;(lazyComp as any).preload = undefined
          }
          comp = res[exportName ?? 'default']
          failure = undefined
        })
        .catch((cause) => {
          failure = { cause }
          loadPromise = undefined
        })
    }

    return loadPromise
  }
  const lazyComp = Vue.defineComponent({
    name: 'LazyRouteComponent',
    setup(props: any) {
      const render = () => {
        if (failure) {
          const error = failure.cause
          if (
            !(isServer ?? typeof window === 'undefined') &&
            isModuleNotFoundError(error) &&
            !attemptedReload &&
            typeof sessionStorage !== 'undefined'
          ) {
            const key = `tanstack_router_reload:${(error as Error).message}`
            if (!sessionStorage.getItem(key)) {
              sessionStorage.setItem(key, '1')
              attemptedReload = true
              window.location.reload()
              return null
            }
          }
          throw error
        }
        if (ssr?.() === false) {
          return Vue.h(
            ClientOnly,
            {
              fallback: Vue.h(Outlet),
            },
            {
              default: () => Vue.h(comp!, props),
            },
          )
        }

        return comp ? Vue.h(comp, props) : Vue.h('div')
      }
      // A prior render still needs the last failure during a concurrent retry.
      // A new client mount can join that retry instead.
      if (
        comp ||
        (failure && !loadPromise) ||
        (isServer ?? typeof document === 'undefined')
      ) {
        return render
      }
      const ready = Vue.shallowRef(false)
      Vue.onMounted(async () => {
        if (!comp) {
          await load()
        }
        ready.value = true
      })
      return () => (ready.value ? render() : Vue.h('div'))
    },
  })

  // Add preload method
  lazyComp.preload = load

  return lazyComp as any
}
