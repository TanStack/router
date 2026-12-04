import path from 'node:path'
import { createTokenRegex, routeModulePath } from '../utils'
import { RouteGenerationError, displayFile } from '../errors'
import { routePieces } from '../types'
import {
  isRootRouteFile,
  getRouteNodes as physicalGetRouteNodes,
} from './physical/getRouteNodes'
import { getRouteNodes as virtualGetRouteNodes } from './virtual/getRouteNodes'
import { rootPathId } from './physical/rootPathId'
import type { Config } from '../config'
import type { Logger } from '../logger'
import type { RouteNode, RoutePieceName, ScanRoots } from '../types'

/** What one scan of the routes found. Immutable once returned. */
export interface ScanResult {
  rootRouteNode: RouteNode
  /** Every route file and file-less virtual route but the root route. */
  routeNodes: ReadonlyArray<RouteNode>
}

/**
 * Scans the routes directory (or the virtual route config): which route
 * files exist and which route each one is, by the routing conventions.
 * Virtual route config modules are evaluated anew on every scan. `roots`
 * gets the directories the scan lists besides the routes directory, each
 * before it is read: those of a scan that fails too.
 */
export async function scanRoutes(
  config: Config,
  root: string,
  logger: Logger,
  roots: ScanRoots,
): Promise<ScanResult> {
  const tokenRegexes = {
    indexTokenSegmentRegex: createTokenRegex(config.indexToken, {
      type: 'segment',
    }),
    routeTokenSegmentRegex: createTokenRegex(config.routeToken, {
      type: 'segment',
    }),
  }
  const result = config.virtualRouteConfig
    ? await virtualGetRouteNodes(config, root, tokenRegexes, logger, roots)
    : await physicalGetRouteNodes(config, root, tokenRegexes, logger, roots)

  if (result.rootRouteNode === undefined) {
    throw new RouteGenerationError(
      config.virtualRouteConfig
        ? `The virtual route configuration has no root route. Make its root a \`rootRoute('${rootPathId}.${config.disableTypes ? 'js' : 'tsx'}', [ … ])\`.`
        : `The routes have no root route. Add the file ${path.join(config.routesDirectory, `${rootPathId}.${config.disableTypes ? 'js' : 'tsx'}`)}.`,
    )
  }

  // A root route file is no route of the tree but its root: the routes
  // directory's own (a `physical()` mount's, beside the virtual root route
  // file it may be) or one in a `__root/` directory beside it.
  const routeNodes = result.routeNodes.filter((node) => !isRootRouteFile(node))
  checkRouteFilesUsedOnce(
    [result.rootRouteNode, ...routeNodes],
    config.addExtensions,
  )
  warnDuplicatePieces(result.routeNodes, root, logger)

  return { rootRouteNode: result.rootRouteNode, routeNodes }
}

/**
 * The piece each piece file of `nodes` supplies its route (file-less virtual
 * routes aside): its kind, except a lazy `.vue` file (scanned as a
 * `component` piece), which is its route's component unless a `.component`
 * piece of the route is there, and then its lazy route (SPEC J1.17: its
 * default export is a lazy route object, as earlier versions wired it).
 */
export function pieceSlotsOf(
  nodes: Iterable<RouteNode>,
): Map<RouteNode, RoutePieceName> {
  const pieces = [...nodes].filter(
    (node) =>
      !node.isVirtual &&
      (routePieces as ReadonlyArray<string>).includes(node._fsRouteType),
  )
  const componentPieceOf = new Set(
    pieces
      .filter((node) => node._fsRouteType === 'component' && !node._lazyVue)
      .map((node) => node.routePath),
  )
  return new Map(
    pieces.map((node) => [
      node,
      node._lazyVue && componentPieceOf.has(node.routePath)
        ? 'lazy'
        : (node._fsRouteType as RoutePieceName),
    ]),
  )
}

/**
 * Two files supplying one piece of one route (`a.lazy.tsx` and
 * `a/lazy.tsx`, `a.lazy.vue` beside `a.component.vue` and `a/lazy.ts`): the
 * tree imports one of them, so edits of the other never show.
 */
function warnDuplicatePieces(
  nodes: ReadonlyArray<RouteNode>,
  root: string,
  logger: Logger,
) {
  const filesBySlot = new Map<string, Array<string>>()
  for (const [node, piece] of pieceSlotsOf(nodes)) {
    const slot = `${node.routePath ?? ''}\0${piece}`
    filesBySlot.set(slot, [
      ...(filesBySlot.get(slot) ?? []),
      displayFile(node.fullPath, root),
    ])
  }
  for (const [slot, files] of filesBySlot) {
    if (files.length > 1) {
      const [routePath, piece] = slot.split('\0')
      logger.warn(
        `[tanstack-router] The route "${routePath}" has several ${piece} files: ${files.join(', ')}. The route tree imports one of them; keep one.`,
      )
    }
  }
}

/**
 * A route file is one route: a virtual route config naming a file twice
 * (two `route()` entries, two `physical()` mounts of one directory, a
 * `__virtual.ts` entry for a file the directory scan routes too) is an error
 * naming the file (SPEC J1.7). The route tree imports a file by its path
 * without the extension (`routeModulePath`: unless `addExtensions` keeps it
 * or the file is a Vue component), so two files
 * that differ only by their extension are one module: used for two routes,
 * they are an error naming both files. (Two such files of ONE route are
 * left to the route uniqueness check.)
 */
function checkRouteFilesUsedOnce(
  nodes: ReadonlyArray<RouteNode>,
  addExtensions: Config['addExtensions'],
) {
  const usesByModule = new Map<string, Array<{ file: string; route: string }>>()
  for (const node of nodes) {
    if (node.isVirtual) {
      continue
    }
    const module = routeModulePath(node.fullPath, addExtensions)
    const uses = usesByModule.get(module) ?? []
    uses.push({
      file: node.fullPath,
      route: node.routePath ?? `/${rootPathId}`,
    })
    usesByModule.set(module, uses)
  }
  const reused = [...usesByModule.values()].filter(
    (uses) =>
      uses.length > 1 &&
      (new Set(uses.map(({ file }) => file)).size < uses.length ||
        new Set(uses.map(({ route }) => route)).size > 1),
  )
  if (reused.length) {
    const lines = reused.flatMap((uses) => {
      const routesByFile = new Map<string, Array<string>>()
      for (const { file, route } of uses) {
        routesByFile.set(file, [...(routesByFile.get(file) ?? []), route])
      }
      return [...routesByFile].map(
        ([file, routes]) =>
          ` ${file}: ${routes.map((route) => `"${route}"`).join(', ')}`,
      )
    })
    throw new RouteGenerationError(
      `A route file can be used for one route only (files differing only by their extension are imported as one module). Files used for several routes:\n${lines.join('\n')}\n`,
    )
  }
}
