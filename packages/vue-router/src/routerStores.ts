import { readonly, toRef } from 'vue'
import { batch, createAtom, useSelector } from '@tanstack/vue-store'
import {
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import type { Ref } from 'vue'
import type {
  AnyRouter,
  GetStoreConfig,
  RouterReadableStore,
} from '@tanstack/router-core'
import type { Readable } from '@tanstack/vue-store'

declare module '@tanstack/router-core' {
  export interface RouterReadableStore<TValue> extends Readable<TValue> {}
}

export const getStoreFactory: GetStoreConfig = (opts) => {
  if (isServer ?? opts.isServer) {
    return {
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }
  }
  return {
    createMutableStore: createAtom,
    createReadonlyStore: createAtom,
    batch,
  }
}

// A getter ref has no effect or dependency of its own. The readonly view
// unwraps nested refs just like useSelector on the client.
export function serverRef<T>(value: T): Readonly<Ref<T>> {
  return readonly(toRef(() => value)) as Readonly<Ref<T>>
}

export function useRouterStore<T, TSelected = T>(
  router: AnyRouter,
  store: RouterReadableStore<T>,
  select?: (value: T) => TSelected,
): Readonly<Ref<TSelected>> {
  if (isServer ?? router.isServer) {
    const value = store.get()
    return serverRef(select ? select(value) : value) as Readonly<Ref<TSelected>>
  }
  return useSelector(store, select)
}
