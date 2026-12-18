import { isServer } from '@tanstack/router-core/isServer'
import {
  findRouteMatch,
  processRouteMasks,
  processRouteTree,
} from './new-process-route-tree'
import { trimPathRight } from './path'
import { createSieveCache } from './sieve-cache'
import type { ProcessRouteTreeResult } from './new-process-route-tree'
import type { AnyRoute, RouteMask } from './route'
import type { RootRouteId } from './root'
import type { RoutesById } from './routeInfo'
import type { TrailingSlashOption } from './router'

declare global {
  // Older bundles store the pathname cache inside the compiled tree.
  // eslint-disable-next-line no-var
  var __TSR_CACHE_V2__:
    | {
        routeTree: AnyRoute
        caseSensitive: boolean | undefined
        trailingSlash?: TrailingSlashOption
        processRouteTreeResult: ProcessRouteTreeResult<any>
        maskedTrees?: WeakMap<
          Array<RouteMask<any>>,
          ProcessRouteTreeResult<any>
        >
      }
    | undefined
}

export function getServerRouteTree<TRouteTree extends AnyRoute>(
  routeTree: TRouteTree,
  caseSensitive: boolean | undefined,
  routeMasks?: Array<RouteMask<TRouteTree>>,
  trailingSlash?: TrailingSlashOption,
): ProcessRouteTreeResult<TRouteTree> {
  let cached = globalThis.__TSR_CACHE_V2__
  if (!cached) {
    cached = {
      routeTree,
      caseSensitive,
      processRouteTreeResult: processRouteTree(routeTree, caseSensitive),
    }
    // Initializing a route can itself construct a router.
    globalThis.__TSR_CACHE_V2__ ??= cached
  } else if (
    cached.routeTree !== routeTree ||
    cached.caseSensitive !== caseSensitive
  ) {
    const result = processRouteTree(routeTree, caseSensitive)
    if (routeMasks) {
      processRouteMasks(routeMasks, result.processedTree)
    }
    return result
  }

  let result = cached.processRouteTreeResult
  if (routeMasks) {
    // Mask callbacks may capture request data. Only reuse the same list.
    const variants = (cached.maskedTrees ??= new WeakMap())
    let masked = variants.get(routeMasks)
    if (!masked) {
      masked = { ...result, processedTree: { ...result.processedTree } }
      processRouteMasks(routeMasks, masked.processedTree)
      variants.set(routeMasks, masked)
    }
    result = masked
  }

  // Only routers resolve outgoing paths. Let the first router choose the policy.
  if (trailingSlash) {
    cached.trailingSlash ??= trailingSlash
    if (cached.trailingSlash !== trailingSlash) {
      return { ...result, resolvePathCache: createSieveCache(1000) }
    }
  }
  return result
}

type ResolvedRoute<TRouteTree extends AnyRoute> =
  RoutesById<TRouteTree>[Exclude<keyof RoutesById<TRouteTree>, RootRouteId>]

/**
 * Resolve a router-internal pathname to the winning route definition, including
 * partial parent matches. A miss returns undefined, not a fallback root.
 * @experimental
 */
export function createRouteResolver<TRouteTree extends AnyRoute>({
  routeTree,
  caseSensitive = false,
}: {
  routeTree: TRouteTree
  caseSensitive?: boolean
}) {
  // Hot updates can replace a parser without replacing the route object.
  const prepared =
    process.env.NODE_ENV === 'development'
      ? undefined
      : (isServer ?? typeof document === 'undefined')
        ? getServerRouteTree(routeTree, caseSensitive)
        : processRouteTree(routeTree, caseSensitive)

  return (pathname: string) =>
    findRouteMatch(
      trimPathRight(pathname),
      prepared ?? processRouteTree(routeTree, caseSensitive),
      true,
    )?.route as ResolvedRoute<TRouteTree> | undefined
}
