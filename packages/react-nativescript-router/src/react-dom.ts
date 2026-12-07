import { reconciler } from '@nativescript-community/react'

/** NativeScript renderer equivalent of `react-dom.flushSync`. */
export function flushSync<T>(callback: () => T): T {
  return reconciler.flushSyncFromReconciler(callback)
}
