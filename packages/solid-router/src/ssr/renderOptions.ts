import { makeSsrSerovalPlugin } from '@tanstack/router-core/ssr/server'
import type { renderToStream } from 'solid-js/web'
import type { AnyRouter, AnySerializationAdapter } from '@tanstack/router-core'

const nativeErrors = [
  TypeError,
  RangeError,
  ReferenceError,
  SyntaxError,
  URIError,
  EvalError,
]

// Adapters are module-level singletons, so their SSR plugins are cached per
// adapter rather than rebuilt for every request.
const pluginCache = new WeakMap<
  AnySerializationAdapter,
  ReturnType<typeof makeSsrSerovalPlugin>
>()

function getPlugin(adapter: AnySerializationAdapter) {
  let plugin = pluginCache.get(adapter)
  if (!plugin) {
    plugin = makeSsrSerovalPlugin(adapter)
    pluginCache.set(adapter, plugin)
  }
  return plugin
}

/** Solid renderer options shared by the stream and string paths. */
export function getSolidRenderOptions(router: AnyRouter) {
  let plugins = router.options.serializationAdapters?.map(getPlugin)
  const error = router.stores.published
    .get()
    .find(
      (match) =>
        match.status === 'error' ||
        (match._fallback && !match._notFound && match.status === 'success'),
    )?.error
  if (error instanceof Error && !(error instanceof DOMException)) {
    // Solid serializes rethrows before the outer fallback runs. Let adapters
    // handle them first, otherwise omit private fields and the server stack.
    ;(plugins ??= []).push({
      tag: '$TSR/SolidError',
      test: (value) => value === error,
      parse: {
        stream: (_, ctx) => ({ v: ctx.parse(error.message) }),
      },
      serialize(node, ctx) {
        const type = nativeErrors.find((ctor) => error instanceof ctor)
        return `new ${type?.name ?? 'Error'}(${ctx.serialize(node.v)})`
      },
      deserialize: undefined as never,
    })
  }
  return {
    nonce: router.options.ssr?.nonce,
    // `plugins` is honoured by Solid's server runtime but absent from its
    // public option type.
    plugins,
  } as Parameters<typeof renderToStream>[1]
}
