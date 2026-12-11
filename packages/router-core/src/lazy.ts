import { isServer } from '@tanstack/router-core/isServer'
import { isModuleNotFoundError } from './utils'

/**
 * A split-off module. Calling it imports the module once and reuses it. A
 * failed import is kept in `error` until the next call retries it.
 */
export type LazyImport<T> = {
  (): Promise<T>
  value?: T
  error?: unknown
}

/**
 * Share one `import()` between all loads of a split-off module. Browsers
 * settle `import()` of an already loaded module in a later task, so importing
 * again would delay every use.
 */
export function _lazyImport<T>(importer: () => Promise<T>): LazyImport<T> {
  let pending: Promise<T> | undefined
  const load: LazyImport<T> = () => {
    if (!pending) {
      load.error = undefined
      pending = importer().then(
        (value) => (load.value = value),
        (error) => {
          pending = undefined
          throw (load.error = error)
        },
      )
    }
    return pending
  }
  return load
}

/**
 * Back a split-off route component with a shared import. Its `preload`
 * imports the component, and a client that loaded it has nothing to preload.
 */
export function _lazyComponent(
  component: any,
  importer: () => Promise<Record<PropertyKey, any>>,
  exportName: PropertyKey = 'default',
): LazyImport<any> {
  return (component.preload = _lazyImport(() =>
    importer().then((module) => {
      if (!(isServer ?? typeof window === 'undefined')) {
        component.preload = undefined
      }
      return module[exportName]
    }),
  ))
}

let reloadingFor: unknown

/**
 * A document from an older deployment can request split-off modules that no
 * longer exist. Reload it once per missing module. Returns whether this error
 * started the reload, so its route renders nothing instead of the error. A
 * later failure, e.g. after a canceled reload, shows the error.
 */
export function _reloadOnMissingModule(error: any): boolean {
  if (
    !(isServer ?? typeof window === 'undefined') &&
    isModuleNotFoundError(error)
  ) {
    try {
      const key = 'tanstack_router_reload:' + error.message
      if (!sessionStorage[key]) {
        sessionStorage[key] = 1
        location.reload()
        reloadingFor = error
      }
    } catch {}
    return error === reloadingFor
  }
  return false
}

/**
 * Lazily import a module function and forward arguments to it, retaining
 * parameter and return types for the selected export key.
 */
export function lazyFn<
  T extends Record<string, (...args: Array<any>) => any>,
  TKey extends keyof T = 'default',
>(
  fn: () => Promise<T>,
  key?: TKey,
): (...args: Parameters<T[TKey]>) => Promise<Awaited<ReturnType<T[TKey]>>> {
  const load = _lazyImport(fn)
  // The router calls `preload` to import a split loader before it runs.
  return Object.assign(
    async (...args: Parameters<T[TKey]>) =>
      (load.value ?? (await load()))[key || 'default'](...args),
    { preload: load },
  )
}
