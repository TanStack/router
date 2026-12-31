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
  //
  // Each store keeps a synchronous shadow so imperative reads (no observer)
  // and pre-flush or hydration-time writes (such as `router.update({ basepath })`
  // during `RouterProvider` render or registry priming before `hydrate()`)
  // are visible immediately without forcing a synchronous flush. Once Solid
  // holds a commit (`isPending` on the underlying signal/memo), reactive
  // reads return Solid's signal/memo value directly so committed screen
  // readers and held transition readers never mix worlds. Reading the
  // underlying signal/memo unconditionally also lets untracked `isPending()`
  // probes observe held transitions.
  let writeEpoch = 0

  function createSolidMutableStore<TValue>(
    initialValue: TValue,
  ): RouterWritableStore<TValue> {
    const [signal, setSignal] = Solid.createSignal(initialValue as any)
    let current = initialValue
    let dirty = false

    return {
      get: () => {
        const settled = signal()
        if (!Solid.getObserver()) {
          return current
        }
        if (dirty) {
          if (settled === current) {
            dirty = false
          } else if (!Solid.runWithOwner(null, () => Solid.isPending(signal))) {
            return current
          }
        }
        return settled
      },
      set: (next: TValue | ((prev: TValue) => TValue)) => {
        current =
          typeof next === 'function'
            ? (next as (prev: TValue) => TValue)(current)
            : next
        dirty = true
        writeEpoch++
        setSignal(() => current)
      },
    }
  }

  function createSolidReadonlyStore<TValue>(
    read: () => TValue,
  ): RouterReadableStore<TValue> {
    let lastValue: TValue
    const memo = Solid.createRoot(() =>
      Solid.createMemo(() => {
        lastValue = read()
        return lastValue
      }),
    )
    let cache: TValue
    let cachedAt = -1

    return {
      get: () => {
        const settled = memo()
        if (!Solid.getObserver()) {
          if (cachedAt !== writeEpoch) {
            cache = Solid.untrack(read)
            cachedAt = writeEpoch
          }
          return cache
        }
        if (
          settled !== lastValue &&
          !Solid.runWithOwner(null, () => Solid.isPending(memo))
        ) {
          return lastValue
        }
        return settled
      },
    }
  }

  return {
    createMutableStore: createSolidMutableStore,
    createReadonlyStore: createSolidReadonlyStore,
    batch: (fn) => fn(),
  }
}
