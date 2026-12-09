import { createPlugin } from 'seroval'
import { isNotFound } from '../../not-found'
import type { Plugin, PluginInfo, SerovalNode } from 'seroval'
import type { AnySerializationAdapter } from './transformer'

export interface ErrorNode extends PluginInfo {
  message: SerovalNode
}

export interface BoundaryErrorNode extends PluginInfo {
  message: SerovalNode
}

function isSerializablePrimitiveCause(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
}

function getSafeErrorMessage(value: Error): string {
  return typeof value.message === 'string'
    ? value.message
    : String(value.message ?? '')
}

function getCustomErrorName(value: Error): string | undefined {
  return typeof value.name === 'string' && value.name && value.name !== 'Error'
    ? value.name
    : undefined
}

function isDomException(value: Error): boolean {
  return typeof DOMException !== 'undefined' && value instanceof DOMException
}

function containsAdapterValue(
  value: unknown,
  adapters: ReadonlyArray<AnySerializationAdapter> | undefined,
  seen?: Set<unknown>,
): boolean {
  // Seroval only invokes plugin `test()` on objects and functions.
  if (
    !adapters?.length ||
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return false
  }
  for (const adapter of adapters) {
    try {
      if (adapter.test(value)) {
        return true
      }
    } catch {
      return true
    }
  }
  if (typeof value !== 'object') {
    return false
  }
  const visited = seen ?? new Set<unknown>()
  if (visited.has(value)) {
    return false
  }
  visited.add(value)
  if (Array.isArray(value)) {
    return value.some((item) => containsAdapterValue(item, adapters, visited))
  }
  if (value instanceof Map) {
    for (const [k, v] of value) {
      if (
        containsAdapterValue(k, adapters, visited) ||
        containsAdapterValue(v, adapters, visited)
      ) {
        return true
      }
    }
    return false
  }
  if (value instanceof Set) {
    for (const item of value) {
      if (containsAdapterValue(item, adapters, visited)) {
        return true
      }
    }
    return false
  }
  for (const key of Object.keys(value)) {
    if (
      containsAdapterValue(
        (value as Record<string, unknown>)[key],
        adapters,
        visited,
      )
    ) {
      return true
    }
  }
  return false
}

function getSerializableCause(
  value: Error,
  adapters?: ReadonlyArray<AnySerializationAdapter>,
): [true, unknown] | [false] {
  if (!Object.prototype.hasOwnProperty.call(value, 'cause')) {
    return [false]
  }
  const cause = value.cause
  if (isSerializablePrimitiveCause(cause)) {
    return [true, cause]
  }
  if (isNotFound(cause)) {
    const sanitized: Record<string, unknown> = { isNotFound: true }
    if (cause.routeId !== undefined) {
      sanitized.routeId = cause.routeId
    }
    if (
      cause.data !== undefined &&
      !containsAdapterValue(cause.data, adapters)
    ) {
      sanitized.data = cause.data
    }
    if (cause.global !== undefined) {
      sanitized.global = cause.global
    }
    if (cause._global !== undefined) {
      sanitized._global = cause._global
    }
    return [true, sanitized]
  }
  // Solid's `castError` wraps thrown non-Error, non-string values as
  // `new Error('Unknown error', { cause: thrown })`. Forward that cause when
  // it does not depend on deferred `$_TSR.t` serialization adapters so plain
  // objects survive hydration without breaking Solid's synchronous inline
  // `_$HY` script (which executes before client `hydrate()` sets `$_TSR.t`).
  if (
    value.constructor === Error &&
    value.message === 'Unknown error' &&
    Object.keys(value).length === 0 &&
    !(cause instanceof Error) &&
    !containsAdapterValue(cause, adapters)
  ) {
    return [true, cause]
  }
  return [false]
}

/**
 * this plugin serializes only the `message` part of an Error
 * this helps with serializing e.g. a ZodError which has functions attached that cannot be serialized
 */
export const ShallowErrorPlugin = /* @__PURE__ */ createPlugin<
  Error,
  ErrorNode
>({
  tag: '$TSR/Error',
  test(value) {
    return value instanceof Error
  },
  parse: {
    sync(value, ctx) {
      return {
        message: ctx.parse(value.message),
      }
    },
    async async(value, ctx) {
      return {
        message: await ctx.parse(value.message),
      }
    },
    stream(value, ctx) {
      return {
        message: ctx.parse(value.message),
      }
    },
  },
  serialize(node, ctx) {
    return 'new Error(' + ctx.serialize(node.message) + ')'
  },
  deserialize(node, ctx) {
    return new Error(ctx.deserialize(node.message))
  },
})

/**
 * Create a server-side boundary error serializer for framework SSR runtimes
 * (e.g. Solid's ErrorBoundary `ctx.serialize`). Strips stacks, extra
 * properties, non-serializable fields (such as function properties on
 * ZodError), and values handled by deferred `$_TSR.t` serialization adapters
 * while preserving primitive `cause` values, sanitized `notFound()` payloads,
 * and plain-object `castError` causes.
 *
 * When `shouldMatch` is provided, only `Error` instances matching the
 * predicate are intercepted — allowing a marked-error pass to precede user
 * serialization adapters without flattening errors inside `<Await>` data.
 */
/* @__NO_SIDE_EFFECTS__ */
export function createSsrBoundaryErrorPlugin(
  serializationAdapters?: ReadonlyArray<AnySerializationAdapter>,
  shouldMatch?: (value: Error) => boolean,
): Plugin<Error, BoundaryErrorNode> {
  return /* @__PURE__ */ createPlugin<Error, BoundaryErrorNode>({
    tag: shouldMatch ? '$TSR/MarkedBoundaryError' : '$TSR/BoundaryError',
    test(value) {
      return (
        value instanceof Error &&
        !isDomException(value) &&
        (!shouldMatch || shouldMatch(value))
      )
    },
    parse: {
      sync(value, ctx) {
        const node: BoundaryErrorNode = {
          message: ctx.parse(getSafeErrorMessage(value)),
        }
        const name = getCustomErrorName(value)
        if (name) {
          node.name = ctx.parse(name)
        }
        const cause = getSerializableCause(value, serializationAdapters)
        if (cause[0]) {
          node.cause = ctx.parse(cause[1])
        }
        return node
      },
      async async(value, ctx) {
        const node: BoundaryErrorNode = {
          message: await ctx.parse(getSafeErrorMessage(value)),
        }
        const name = getCustomErrorName(value)
        if (name) {
          node.name = await ctx.parse(name)
        }
        const cause = getSerializableCause(value, serializationAdapters)
        if (cause[0]) {
          node.cause = await ctx.parse(cause[1])
        }
        return node
      },
      stream(value, ctx) {
        const node: BoundaryErrorNode = {
          message: ctx.parse(getSafeErrorMessage(value)),
        }
        const name = getCustomErrorName(value)
        if (name) {
          node.name = ctx.parse(name)
        }
        const cause = getSerializableCause(value, serializationAdapters)
        if (cause[0]) {
          node.cause = ctx.parse(cause[1])
        }
        return node
      },
    },
    serialize(node, ctx) {
      const message = ctx.serialize(node.message)
      const base =
        'cause' in node
          ? 'new Error(' +
            message +
            ',{cause:' +
            ctx.serialize(node.cause) +
            '})'
          : 'new Error(' + message + ')'
      return 'name' in node
        ? 'Object.assign(' + base + ',{name:' + ctx.serialize(node.name) + '})'
        : base
    },
    deserialize(node, ctx) {
      const error =
        'cause' in node
          ? new Error(ctx.deserialize(node.message), {
              cause: ctx.deserialize(node.cause),
            })
          : new Error(ctx.deserialize(node.message))
      if ('name' in node) {
        error.name = ctx.deserialize(node.name)
      }
      return error
    },
  })
}

export const ssrBoundaryErrorPlugin =
  /* @__PURE__ */ createSsrBoundaryErrorPlugin()
