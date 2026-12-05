import * as React from 'react'
import { _lazyComponent, _reloadOnMissingModule } from '@tanstack/router-core'
import { reactUse } from './utils'
import type { AsyncRouteComponent } from './route'

/**
 * Wrap a dynamic import to create a route component that supports
 * `.preload()` and friendly reload-on-module-missing behavior.
 *
 * @param importer Function returning a module promise
 * @param exportName Named export to use (default: `default`)
 * @returns A lazy route component compatible with TanStack Router
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/lazyRouteComponentFunction
 */
export function lazyRouteComponent<
  T extends Record<string, any>,
  TKey extends keyof T = 'default',
>(
  importer: () => Promise<T>,
  exportName?: TKey,
): T[TKey] extends (props: infer TProps) => any
  ? AsyncRouteComponent<TProps>
  : never {
  const lazyComp = function Lazy(props: any) {
    if (load.error) {
      if (_reloadOnMissingModule(load.error)) {
        return null
      }
      throw load.error
    }
    if (!load.value) {
      if (reactUse) {
        reactUse(load())
      } else {
        throw load()
      }
    }

    return React.createElement(load.value, props)
  }
  const load = _lazyComponent(lazyComp, importer, exportName)

  return lazyComp as any
}
