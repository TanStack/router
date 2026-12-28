import * as Solid from 'solid-js'
import {
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import type {
  GetStoreConfig,
  RouterReadableStore,
  RouterWritableStore,
} from '@tanstack/router-core'

export const getStoreFactory: GetStoreConfig = (opts) => {
  if (isServer ?? opts.isServer) {
    return {
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }
  }

  // router-core writes stores and re-reads them synchronously mid-pipeline,
  // while Solid 2 defers signal commits to its scheduler and may hold a
  // commit across a suspended transition (serving the committed world to
  // screen readers and the held world to readers inside the transition).
  // Reactive readers (`Solid.getObserver()`) read directly from Solid's
  // signals/memos so each world stays consistent; imperative readers read
  // from the synchronous shadow / epoch cache so mid-pipeline reads are
  // fresh without flushing after every core batch.
  let writeEpoch = 0

  function createSolidMutableStore<TValue>(
    initialValue: TValue,
  ): RouterWritableStore<TValue> {
    const [signal, setSignal] = Solid.createSignal(initialValue as any)
    let current = initialValue

    return {
      get: () => (Solid.getObserver() ? signal() : current),
      set: (next: TValue | ((prev: TValue) => TValue)) => {
        current =
          typeof next === 'function'
            ? (next as (prev: TValue) => TValue)(current)
            : next
        writeEpoch++
        setSignal(() => current)
      },
    }
  }

  function createSolidReadonlyStore<TValue>(
    read: () => TValue,
  ): RouterReadableStore<TValue> {
    const memo = Solid.createRoot(() => Solid.createMemo(read))
    let cache: TValue
    let cachedAt = -1

    return {
      get: () => {
        if (Solid.getObserver()) {
          return memo()
        }
        if (cachedAt !== writeEpoch) {
          cache = read()
          cachedAt = writeEpoch
        }
        return cache
      },
    }
  }

  return {
    createMutableStore: createSolidMutableStore,
    createReadonlyStore: createSolidReadonlyStore,
    batch: (fn) => fn(),
  }
}
