import {
  useDebugValue,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'

/**
 * ESM equivalent of `use-sync-external-store/shim/with-selector` for React 19,
 * which ships `useSyncExternalStore` natively. The NativeScript HMR dev server
 * serves that package's CJS build per module, where `require('react')` does
 * not reach the React instance, so the dev server is pointed here instead.
 */
export function useSyncExternalStoreWithSelector<TSnapshot, TSelection>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => TSnapshot,
  getServerSnapshot: undefined | null | (() => TSnapshot),
  selector: (snapshot: TSnapshot) => TSelection,
  isEqual?: (a: TSelection, b: TSelection) => boolean,
): TSelection {
  const [inst] = useState(() => ({
    hasValue: false,
    value: undefined as TSelection,
  }))

  const [getSelection, getServerSelection] = useMemo(() => {
    let hasMemo = false
    let memoizedSnapshot: TSnapshot
    let memoizedSelection: TSelection

    const memoizedSelector = (nextSnapshot: TSnapshot): TSelection => {
      if (!hasMemo) {
        hasMemo = true
        memoizedSnapshot = nextSnapshot
        const nextSelection = selector(nextSnapshot)
        if (isEqual !== undefined && inst.hasValue) {
          const currentSelection = inst.value
          if (isEqual(currentSelection, nextSelection)) {
            memoizedSelection = currentSelection
            return currentSelection
          }
        }
        memoizedSelection = nextSelection
        return nextSelection
      }

      const previousSelection = memoizedSelection
      if (Object.is(memoizedSnapshot, nextSnapshot)) {
        return previousSelection
      }

      const nextSelection = selector(nextSnapshot)
      if (isEqual !== undefined && isEqual(previousSelection, nextSelection)) {
        memoizedSnapshot = nextSnapshot
        return previousSelection
      }

      memoizedSnapshot = nextSnapshot
      memoizedSelection = nextSelection
      return nextSelection
    }

    const serverSnapshot = getServerSnapshot ?? undefined
    return [
      () => memoizedSelector(getSnapshot()),
      serverSnapshot ? () => memoizedSelector(serverSnapshot()) : undefined,
    ] as const
  }, [getSnapshot, getServerSnapshot, selector, isEqual, inst])

  const value = useSyncExternalStore(
    subscribe,
    getSelection,
    getServerSelection,
  )

  useEffect(() => {
    inst.hasValue = true
    inst.value = value
  }, [inst, value])
  useDebugValue(value)

  return value
}
