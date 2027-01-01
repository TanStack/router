import { validateSearch } from './router'
import { deepEqual, hasOwn } from './utils'
import type { NoInfer, PickOptional } from './utils'
import type {
  AnyRoute,
  SearchFilter,
  SearchMiddleware,
  SearchMiddlewareContext,
} from './route'
import type { IsRequiredParams } from './link'

type SearchChain = {
  /** What the destination asks for. */
  explicit?: unknown
  /** Params that only `validateSearch` sets. */
  defaulted?: Record<string, unknown>
  /** Params that are stripped when they have this value. */
  removed?: Record<string, unknown>
  /** Params that are stripped with any value. */
  removedAny?: Record<string, unknown>
}

// What the middlewares of the running chain did to the search, for the ones
// around them. It is no part of their context, so it also reaches them through
// a middleware that calls them with a context of its own, or that comes from
// another copy of this package. No chain ever waits.
const running: unique symbol = Symbol.for('tanstack.search')
const scope = globalThis as { [running]?: SearchChain }

// TODO remove preSearchFilters and postSearchFilters in v2
const applyFilters = (filters: Array<SearchFilter<any>> = [], search: any) =>
  filters.reduce((prev, filter) => filter(prev), search)

// Keep this separate from recursive execution to limit JIT compiler memory.
// A counted loop instead of `for...of`: Maglev's inlined array iteration
// deoptimizes on route option shapes and recompiles later, whereas indexed
// reads stay optimized once compiled.
export function getSearchMiddlewares(
  destRoutes: ReadonlyArray<AnyRoute>,
  includeValidateSearch: boolean | undefined,
): Array<SearchMiddleware<any>> {
  const middlewares: Array<SearchMiddleware<any>> = []
  for (let i = 0; i < destRoutes.length; i++) {
    const {
      search,
      preSearchFilters,
      postSearchFilters,
      validateSearch: routeValidateSearch,
    } = destRoutes[i]!.options
    if (search) {
      middlewares.push(...(search.middlewares ?? []))
    } else if (preSearchFilters || postSearchFilters) {
      middlewares.push(({ search, next }) =>
        applyFilters(
          postSearchFilters,
          next(applyFilters(preSearchFilters, search)),
        ),
      )
    }

    if (includeValidateSearch && routeValidateSearch) {
      middlewares.push(({ search, next }) => {
        let result = next(search)
        try {
          const validated = validateSearch(routeValidateSearch, result)

          for (const key in validated) {
            if (!hasOwn.call(result, key)) {
              ;(scope[running]!.defaulted ||= {})[key] = validated[key]
            }
          }
          result = { ...result, ...validated }
        } catch {
          // ignore errors here because they are already handled in matchRoutes
        }
        return result
      })
    }
  }

  return middlewares
}

/** Runs the middlewares of a destination around the search it asks for. */
export function applySearchMiddlewares(
  middlewares: Array<SearchMiddleware<any>>,
  search: any,
  resolve: (search: any) => any,
): any {
  // A middleware can build another location.
  const outer = scope[running]
  const chain: SearchChain = (scope[running] = {})
  try {
    return middlewares.reduceRight<SearchMiddlewareContext<any>['next']>(
      (next, middleware) => (search) => middleware({ search, next }),
      (search) => (chain.explicit = resolve(search)),
    )(search)
  } finally {
    scope[running] = outer
  }
}

const has = <T>(object: T | undefined, key: string): object is T =>
  (object && hasOwn.call(object, key)) as boolean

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
    const inner: any = next(search)
    // `next` has filled it.
    const { removed, removedAny, defaulted, explicit } = scope[running] ?? {}
    // Params that stay keep their place in the URL.
    const result: any = { ...(keys === true && search), ...inner }
    for (const key of (keys === true ? Object.keys(result) : keys) as Array<
      keyof TSearchSchema & string
    >) {
      // The destination decides about its params, but not through a default.
      if (
        !has(inner, key) ||
        (has(defaulted, key) &&
          // `deepEqual` does not find that `NaN` equals `NaN`.
          (Object.is(inner[key], defaulted[key]) ||
            deepEqual(inner[key], defaulted[key])))
      ) {
        if (
          has(removedAny, key) ||
          (has(removed, key) &&
            (has(explicit, key) || deepEqual(search[key], removed[key])))
        ) {
          // An inner middleware keeps it out of the URL.
          delete result[key]
        } else if (has(search, key)) {
          result[key] = search[key]
        }
      }
    }
    return result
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
  return (({ search, next }: SearchMiddlewareContext<TSearchSchema>) => {
    const chain = scope[running] ?? {}
    if (input === true) {
      chain.removedAny = { ...(search as object) }
      return {}
    }
    const nextResult = next(search)
    const result = { ...nextResult } as Record<string, unknown>
    if (Array.isArray(input)) {
      input.forEach((key) => {
        delete result[key as string]
        ;(chain.removedAny ||= {})[key as string] = true
      })
    } else {
      Object.entries(input as Record<string, unknown>).forEach(
        ([key, value]) => {
          if (deepEqual(result[key], value)) {
            delete result[key]
            ;(chain.removed ||= {})[key] = value
          }
        },
      )
    }
    return result as any
  }) as SearchMiddleware<TSearchSchema>
}
