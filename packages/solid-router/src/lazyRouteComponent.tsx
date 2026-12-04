import { Dynamic } from 'solid-js/web'
import { lazy } from 'solid-js'
import { _lazyComponent, _reloadOnMissingModule } from '@tanstack/router-core'
import type { AsyncRouteComponent } from './route'

export function lazyRouteComponent<
  T extends Record<string, any>,
  TKey extends keyof T = 'default',
>(
  importer: () => Promise<T>,
  exportName?: TKey,
): T[TKey] extends (props: infer TProps) => any
  ? AsyncRouteComponent<TProps>
  : never {
  const load = _lazyComponent(Lazy, importer, exportName)

  function Lazy(props: any) {
    if (load.value || load.error) {
      return render(props)
    }

    return <Loadable {...props} />
  }

  // Both preload and lazy resolution end here without starting another load.
  function render(props: any) {
    if (load.error) {
      if (_reloadOnMissingModule(load.error)) {
        return null
      }
      throw load.error
    }

    return <Dynamic component={load.value} {...props} />
  }

  const Loadable = lazy(async () => {
    // `render` handles a failed import, including the missing-module reload.
    await load().catch(() => {})
    if (process.env.NODE_ENV !== 'production' && !load.value && !load.error) {
      throw new Error(
        `lazyRouteComponent: export "${String(exportName ?? 'default')}" not found`,
      )
    }
    return { default: render }
  })

  return Lazy as any
}
