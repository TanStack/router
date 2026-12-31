import * as Solid from 'solid-js'
import { _openLocation, getLocationChangeInfo } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'

export function Transitioner() {
  const router = useRouter()

  if (isServer ?? router.isServer) {
    return null
  }

  let settleCurrent: ((rendered: boolean) => void) | undefined
  router.startTransition = (fn) => {
    settleCurrent?.(false)

    return new Promise((resolve, reject) => {
      const settle = (rendered: boolean) => {
        if (settleCurrent !== settle) {
          return
        }
        settleCurrent = undefined
        resolve(rendered)
      }
      const fail = (cause: unknown) => {
        if (settleCurrent !== settle) {
          return
        }
        settleCurrent = undefined
        reject(cause)
      }
      settleCurrent = settle

      void Solid.startTransition(() => {
        // A newer publication may supersede this deferred callback.
        if (settleCurrent === settle) {
          try {
            fn()
          } catch (cause) {
            fail(cause)
          }
        }
      }).then(() => settle(true), fail)
    })
  }

  Solid.onCleanup(() => {
    settleCurrent?.(false)
  })

  // The mount effects of the page run first and can navigate already.
  Solid.onCleanup(router.history.subscribe(router.load))

  Solid.onMount(() => {
    const loaded = _openLocation(router)
    if (loaded) {
      router.emit({
        type: 'onRendered',
        ...getLocationChangeInfo(loaded, loaded),
      })
    }
  })

  return null
}
