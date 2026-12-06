import { deepEqual, hasOwn } from './utils'
import type { NoInfer, PickOptional } from './utils'
import type {
  SearchMiddleware,
  SearchMiddlewareContext,
  SearchMiddlewareMeta,
} from './route'
import type { IsRequiredParams } from './link'

type SearchMiddlewareNextWithMeta<TSearchSchema> = (
  newSearch: TSearchSchema,
  collectMeta: true,
) => { search: TSearchSchema; meta: SearchMiddlewareMeta }

function setOwn(
  target: Record<string, any>,
  key: string,
  value: any,
): Record<string, any> {
  if (key === '__proto__') {
    return { ...target, [key]: value }
  }
  target[key] = value
  return target
}

function isRemoved(
  search: Record<string, any>,
  meta: SearchMiddlewareMeta,
  key: string,
): boolean {
  return Boolean(
    meta.removedAny?.has(key) ||
    (meta.removed?.has(key) &&
      ((meta.explicit && hasOwn.call(meta.explicit, key)) ||
        deepEqual(search[key], meta.removed.get(key)))),
  )
}

/**
 * Retain specified search params across navigations.
 *
 * If `keys` is `true`, retain all current params. Otherwise, copy only the
 * listed keys from the current search into the next search.
 *
 * @param keys `true` to retain all, or a list of keys to retain.
 * @returns A search middleware suitable for route `search.middlewares`.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/retainSearchParamsFunction
 */
export function retainSearchParams<TSearchSchema extends object>(
  keys: Array<keyof TSearchSchema> | true,
): SearchMiddleware<TSearchSchema> {
  return ({ search, next }) => {
    const { search: resultSearch, meta } = (
      next as unknown as SearchMiddlewareNextWithMeta<TSearchSchema>
    )(search, true)

    if (keys === true) {
      let copy: Record<string, any> = { ...search, ...resultSearch }
      if (meta.removed) {
        for (const key of meta.removed.keys()) {
          if (isRemoved(search, meta, key)) {
            delete copy[key]
          }
        }
      }
      if (meta.removedAny) {
        for (const key of meta.removedAny) {
          delete copy[key]
        }
      }
      if (meta.defaulted) {
        for (const key of meta.defaulted.keys()) {
          if (hasOwn.call(search, key) && !isRemoved(search, meta, key)) {
            copy = setOwn(copy, key, search[key as keyof TSearchSchema])
          }
        }
      }
      return copy as TSearchSchema
    }

    let copy: Record<string, any> = { ...resultSearch }
    // add missing keys from search to copy
    for (const key of keys) {
      if (
        hasOwn.call(search, key) &&
        !isRemoved(search, meta, key as string) &&
        (!hasOwn.call(copy, key) ||
          (meta.defaulted?.has(key as string) &&
            deepEqual(copy[key as string], meta.defaulted.get(key as string))))
      ) {
        copy = setOwn(copy, key as string, search[key])
      }
    }
    return copy as TSearchSchema
  }
}

/**
 * Remove optional or default-valued search params from navigations.
 *
 * - Pass `true` (only if there are no required search params) to strip all.
 * - Pass an array to always remove those optional keys.
 * - Pass an object of default values; keys equal (deeply) to the defaults are removed.
 *
 * @returns A search middleware suitable for route `search.middlewares`.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/stripSearchParamsFunction
 */
export function stripSearchParams<
  TSearchSchema,
  TOptionalProps = PickOptional<NoInfer<TSearchSchema>>,
  const TValues = Partial<NoInfer<TSearchSchema>> | Array<keyof TOptionalProps>,
  const TInput = IsRequiredParams<TSearchSchema> extends never
    ? TValues | true
    : TValues,
>(input: NoInfer<TInput>): SearchMiddleware<TSearchSchema> {
  return (({ search, next, meta }: SearchMiddlewareContext<TSearchSchema>) => {
    if (input === true) {
      Object.keys(search as object).forEach((key) => {
        if (meta) {
          ;(meta.removedAny ||= new Set()).add(key)
        }
      })
      return {}
    }
    const nextResult = next(search)
    const result = { ...nextResult } as Record<string, unknown>
    if (Array.isArray(input)) {
      input.forEach((key) => {
        delete result[key as string]
        if (meta) {
          ;(meta.removedAny ||= new Set()).add(key as string)
        }
      })
    } else {
      Object.entries(input as Record<string, unknown>).forEach(
        ([key, value]) => {
          if (deepEqual(result[key], value)) {
            delete result[key]
            if (meta) {
              ;(meta.removed ||= new Map()).set(key, value)
            }
          }
        },
      )
    }
    return result as any
  }) as SearchMiddleware<TSearchSchema>
}
