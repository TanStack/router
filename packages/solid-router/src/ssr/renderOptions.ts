import { isNotFound } from '@tanstack/router-core'
import { makeSsrSerovalPlugin } from '@tanstack/router-core/ssr/server'
import {
  SsrBoundaryError,
  finishLoaderError,
  getLoaderSource,
} from '../ssrBoundaryErrors'
import type { renderToStream } from 'solid-js/web'
import type { AnyRouter, AnySerializationAdapter } from '@tanstack/router-core'

type RenderPlugin = ReturnType<typeof makeSsrSerovalPlugin>
type BoundaryNode = Parameters<RenderPlugin['serialize']>[0]
type Adapters = ReadonlyArray<AnySerializationAdapter>

// Solid's inline hydration script runs before router hydration initializes
// the adapter registry. Only plain data can accompany a render error here.
function isPlainData(
  value: unknown,
  adapters: Adapters,
  seen = new Map<object, boolean>(),
): boolean {
  if (value === null || typeof value !== 'object') {
    return typeof value !== 'function' && typeof value !== 'symbol'
  }
  // A second visit on the active path is a cycle; completed subtrees are safe.
  const valid = seen.get(value)
  if (valid !== undefined) {
    return valid
  }
  const proto = Object.getPrototypeOf(value)
  if (
    (proto !== Object.prototype && proto !== null && !Array.isArray(value)) ||
    adapters.some((adapter) => adapter.test(value))
  ) {
    return false
  }
  seen.set(value, false)
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    if (
      !('value' in descriptor) ||
      !isPlainData(descriptor.value, adapters, seen)
    ) {
      return false
    }
  }
  seen.set(value, true)
  return true
}

function getCause(error: Error, adapters: Adapters) {
  try {
    const cause = error.cause
    if (isNotFound(cause)) {
      const { routeId, data, global, _global } = cause
      return {
        isNotFound: true,
        routeId,
        global,
        _global,
        data: isPlainData(data, adapters) ? data : undefined,
      }
    }
    return isPlainData(cause, adapters) ? cause : undefined
  } catch {
    // A throwing getter or adapter must not replace the original error.
    return undefined
  }
}

function boundaryPlugin(router: AnyRouter): RenderPlugin {
  const request = router.serverSsr
  const adapters = router.options.serializationAdapters ?? []
  return {
    tag: '$TSR/SolidBoundary',
    test: (value) =>
      value instanceof Error &&
      (value instanceof SsrBoundaryError ||
        !!(request && getLoaderSource(request, value))),
    parse: {
      stream(caught: Error, ctx): BoundaryNode {
        const boundary = caught instanceof SsrBoundaryError ? caught : undefined
        const error = boundary?.original ?? caught
        const source = boundary?.source
        if (!boundary && request) {
          // An application boundary consumes an Error, not a router match
          // reference. Its server fallback still receives the original.
          finishLoaderError(request)
        }
        // Router hydration already revives loader values, including adapters.
        // Unadapted Error instances are message-only there, so preserve their
        // name and safe cause inline when needed.
        if (
          source &&
          (!(source.error instanceof Error) ||
            (error.name === 'Error' && !('cause' in error)) ||
            adapters.some((adapter) => adapter.test(error)))
        ) {
          return { v: ctx.parse(source.index), id: ctx.parse(source.id) }
        }
        const node: BoundaryNode = { v: ctx.parse(String(error.message)) }
        if (
          typeof DOMException !== 'undefined' &&
          error instanceof DOMException
        ) {
          node.dom = ctx.parse(error.name)
        } else if (error.name !== 'Error') {
          node.name = ctx.parse(String(error.name))
        }
        if ('cause' in error) {
          const cause = getCause(error, adapters)
          if (cause !== undefined) {
            node.cause = ctx.parse(cause)
          }
        }
        return node
      },
    },
    serialize(node, ctx) {
      const value = ctx.serialize(node.v)
      if (node.id) {
        return `[${value},${ctx.serialize(node.id)}]`
      }
      if (node.dom) {
        return `new DOMException(${value},${ctx.serialize(node.dom)})`
      }
      const cause = node.cause ? `,{cause:${ctx.serialize(node.cause)}}` : ''
      const error = `new Error(${value}${cause})`
      return node.name
        ? `Object.assign(${error},{name:${ctx.serialize(node.name)}})`
        : error
    },
    deserialize: undefined as never,
  }
}

const pluginCache = new WeakMap<AnySerializationAdapter, RenderPlugin>()

/** Solid renderer options shared by the stream and string paths. */
export function getSolidRenderOptions(router: AnyRouter) {
  const plugins = [boundaryPlugin(router)]
  for (const adapter of router.options.serializationAdapters ?? []) {
    let plugin = pluginCache.get(adapter)
    if (!plugin) {
      plugin = makeSsrSerovalPlugin(adapter)
      pluginCache.set(adapter, plugin)
    }
    plugins.push(plugin)
  }
  return {
    nonce: router.options.ssr?.nonce,
    // `plugins` is honoured by Solid's server runtime but absent from its
    // public option type.
    plugins,
  } as Parameters<typeof renderToStream>[1]
}
