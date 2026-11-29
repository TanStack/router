import {
  OWNED_QUERY_KEYS,
  isSplitGroupValue,
} from '@tanstack/router-utils/compiler'
import { tssHydrate } from '../hydration-constants'

const splitKey = OWNED_QUERY_KEYS.split

/**
 * Whether a module's query (without its `?`) makes the module's chunk a
 * chunk of its route file in the manifest: the query names a split group
 * of the file (`tsr-split=component`), which the route module imports
 * lazily. A module the file's split code shares (`shared---…`) does not:
 * split code that needs it imports
 * it statically, so the route reaches it through its chunks' imports, and
 * its other importers (another route's chunk, a lazy module, a Hydrate
 * boundary's chunk) are no chunks of the route. The key is literal and the
 * first value counts, as `URLSearchParams` reads them.
 */
export function isRouteSplitQuery(query: string): boolean {
  if (!query.includes(splitKey)) {
    return false
  }
  const value = new URLSearchParams(query).get(splitKey)
  return value !== null && isSplitGroupValue(value)
}

/**
 * The route files of a chunk's modules of a route's split groups
 * (`isRouteSplitQuery`) and the hydration ids of its modules, each once, in
 * first-seen order, from each module's resource with its query.
 * `routeFileOf`: a split module's route file (default: its resource's path).
 */
export function routeMetadataOfModules<T>(
  modules: Iterable<T>,
  resourceOf: (module: T) => string,
  routeFileOf: (module: T, path: string) => string = (_, path) => path,
) {
  const routeFilePaths = new Set<string>()
  const hydrationIds = new Set<string>()
  for (const module of modules) {
    const resource = resourceOf(module)
    const queryIndex = resource.indexOf('?')
    if (queryIndex < 0) {
      continue
    }
    const query = resource.slice(queryIndex + 1)
    if (isRouteSplitQuery(query)) {
      routeFilePaths.add(routeFileOf(module, resource.slice(0, queryIndex)))
    }
    const hydrationId =
      query.includes(tssHydrate) && new URLSearchParams(query).get(tssHydrate)
    if (hydrationId) {
      hydrationIds.add(hydrationId)
    }
  }
  return {
    routeFilePaths: [...routeFilePaths],
    hydrationIds: [...hydrationIds],
  }
}
