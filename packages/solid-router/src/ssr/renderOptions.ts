import {
  createSsrBoundaryErrorPlugin,
  makeSsrSerovalPlugin,
  ssrBoundaryErrorPlugin,
} from '@tanstack/router-core/ssr/server'
import { isMarkedSsrBoundaryError } from '../ssrBoundaryErrors'
import type { renderToStream } from 'solid-js/web'
import type { AnyRouter, AnySerializationAdapter } from '@tanstack/router-core'

// Adapters are module-level singletons, so their SSR plugins are cached per
// adapter / adapter list rather than rebuilt for every request.
const pluginCache = new WeakMap<
  AnySerializationAdapter,
  ReturnType<typeof makeSsrSerovalPlugin>
>()
const adapterListCache = new WeakMap<
  ReadonlyArray<AnySerializationAdapter>,
  Array<
    | ReturnType<typeof makeSsrSerovalPlugin>
    | ReturnType<typeof createSsrBoundaryErrorPlugin>
  >
>()

const defaultRenderPlugins = [ssrBoundaryErrorPlugin]

function getPlugin(adapter: AnySerializationAdapter) {
  let plugin = pluginCache.get(adapter)
  if (!plugin) {
    plugin = makeSsrSerovalPlugin(adapter)
    pluginCache.set(adapter, plugin)
  }
  return plugin
}

function getPlugins(adapters: ReadonlyArray<AnySerializationAdapter>) {
  let plugins = adapterListCache.get(adapters)
  if (!plugins) {
    // Marked loader errors are intercepted before custom adapters so Solid's
    // synchronous inline `<head>` `_$HY` script never emits `$_TSR.t`
    // references before client `hydrate()` initializes `$_TSR.t`. Deferred
    // `<Await>` / resource data (including adapter-backed Error subclasses)
    // still flows through the user adapters, with the unmarked boundary error
    // sanitizer as fallback for render-time throws (ZodError, notFound, etc.).
    plugins = [
      createSsrBoundaryErrorPlugin(adapters, isMarkedSsrBoundaryError),
      ...adapters.map(getPlugin),
      createSsrBoundaryErrorPlugin(adapters),
    ]
    adapterListCache.set(adapters, plugins)
  }
  return plugins
}

/** Solid renderer options shared by the stream and string paths. */
export function getSolidRenderOptions(router: AnyRouter) {
  const adapters = router.options.serializationAdapters
  return {
    nonce: router.options.ssr?.nonce,
    // `plugins` is honoured by Solid's server runtime but absent from its
    // public option type.
    plugins: adapters?.length ? getPlugins(adapters) : defaultRenderPlugins,
  } as Parameters<typeof renderToStream>[1]
}
