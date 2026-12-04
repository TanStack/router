import path from 'node:path'
import * as fsp from 'node:fs/promises'
import {
  cleanPath,
  createRoutePathSegmentMetadata,
  determineInitialRoutePath,
  escapeRegExp,
  hasEscapedLeadingUnderscore,
  isUnder,
  joinRoutePathSegmentMetadata,
  removeExt,
  replaceBackslash,
  routePathToVariable,
  unwrapBracketWrappedSegment,
} from '../../utils'
import { getRouteNodes as getRouteNodesVirtual } from '../virtual/getRouteNodes'
import { loadConfigFile } from '../virtual/loadConfigFile'
import { virtualRouteSubtreeSchema } from '../virtual/config'
import { configError } from '../../config'
import { logging } from '../../logger'
import { routeOptionPieces, routePieces } from '../../types'
import { RouteGenerationError } from '../../errors'
import { rootPathId } from './rootPathId'
import type { Logger } from '../../logger'
import type { VirtualRootRoute } from '@tanstack/virtual-file-routes'
import type {
  FsRouteType,
  GetRouteNodesResult,
  RouteNode,
  ScanRoots,
} from '../../types'
import type { Config } from '../../config'

/**
 * Pre-compiled segment regexes for matching token patterns against route segments.
 * These are created once per scan (`scanRoutes`) and passed through to avoid
 * repeated regex compilation during route crawling.
 */
export interface TokenRegexBundle {
  indexTokenSegmentRegex: RegExp
  routeTokenSegmentRegex: RegExp
}

/** A route file named as a route group (`(group).tsx`): its name ends there. */
const disallowedRouteGroupConfiguration = /\([^)]+\)\.(ts|js|tsx|jsx|vue)$/

/** The file extensions of route files. */
export const routeFileExtension = /\.(tsx|ts|jsx|js|vue)$/

const virtualConfigFileRegExp = /__virtual\.[mc]?[jt]s$/
export function isVirtualConfigFile(fileName: string): boolean {
  return virtualConfigFileRegExp.test(fileName)
}

/**
 * Whether the physical scan lists a directory entry (file or directory) of
 * this name: not hidden, not starting with `routeFileIgnorePrefix`, starting
 * with `routeFilePrefix` when set, not matching `routeFileIgnorePattern`.
 */
export function listsEntryNamed(
  config: Pick<
    Config,
    'routeFilePrefix' | 'routeFileIgnorePrefix' | 'routeFileIgnorePattern'
  >,
): (name: string) => boolean {
  const { routeFilePrefix, routeFileIgnorePrefix, routeFileIgnorePattern } =
    config
  const routeFileIgnoreRegExp = new RegExp(routeFileIgnorePattern ?? '', 'g')
  return (name) => {
    if (
      name.startsWith('.') ||
      (routeFileIgnorePrefix && name.startsWith(routeFileIgnorePrefix))
    ) {
      return false
    }
    if (routeFilePrefix && !name.startsWith(routeFilePrefix)) {
      return false
    }
    return !routeFileIgnorePattern || !name.match(routeFileIgnoreRegExp)
  }
}

/**
 * Whether a physical scan of `dir` may list `file`: one under it whose every
 * path segment below it the scan lists (`listsEntryNamed`: none under a
 * `-components/` directory). Paths absolute and `/`-separated.
 */
export function listsPathUnder(
  listed: (name: string) => boolean,
  dir: string,
  file: string,
): boolean {
  return (
    isUnder(file, dir) &&
    file
      // (past the separator, which a volume root's path ends with)
      .slice(dir.length + (dir.endsWith('/') ? 0 : 1))
      .split('/')
      .every(listed)
  )
}

/**
 * Whether a scan of the routes directory `dir` (the config's, absolute and
 * `/`-separated) may list `file`: one the physical scan lists, or any file
 * under it when a `virtualRouteConfig` names the routes (it may name any).
 * A router plugin instance claims the split ids of such files that are no
 * route (SPEC J2.13); an instance whose routes directory is inside this one,
 * ignored by its scan, claims its own.
 */
export function routesDirectoryMayList(
  config: Pick<
    Config,
    | 'routeFilePrefix'
    | 'routeFileIgnorePrefix'
    | 'routeFileIgnorePattern'
    | 'virtualRouteConfig'
  >,
  dir: string,
): (file: string) => boolean {
  if (config.virtualRouteConfig !== undefined) {
    return (file) => isUnder(file, dir)
  }
  const listed = listsEntryNamed(config)
  return (file) => listsPathUnder(listed, dir, file)
}

export async function getRouteNodes(
  config: Pick<
    Config,
    | 'routesDirectory'
    | 'routeFilePrefix'
    | 'routeFileIgnorePrefix'
    | 'routeFileIgnorePattern'
    | 'disableLogging'
    | 'routeToken'
    | 'indexToken'
  >,
  root: string,
  tokenRegexes: TokenRegexBundle,
  logger: Logger = logging({ disabled: config.disableLogging }),
  roots: ScanRoots = { physicalDirectories: [], subtreeDirectories: [] },
): Promise<GetRouteNodesResult> {
  const { routeFilePrefix } = config
  const listed = listsEntryNamed(config)

  const routeNodes: Array<RouteNode> = []

  async function recurse(dir: string): Promise<Array<RouteNode>> {
    const fullDir = path.resolve(config.routesDirectory, dir)
    // Sorted by name: the scan's output order is the same whatever order the
    // filesystem lists entries in (SPEC J1.5).
    let dirList = (await fsp.readdir(fullDir, { withFileTypes: true })).sort(
      (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    )

    dirList = dirList.filter((d) => listed(d.name))

    const virtualConfigFile = dirList.find((dirent) => {
      return dirent.isFile() && isVirtualConfigFile(dirent.name)
    })

    if (virtualConfigFile !== undefined) {
      roots.subtreeDirectories.push(fullDir)
      const subtreeFile = path.resolve(fullDir, virtualConfigFile.name)
      const virtualRouteConfigExport = await loadConfigFile(subtreeFile)
      // (`defineVirtualSubtreeConfig`: the routes, a promise of them, or a
      // function returning either)
      const subtree = virtualRouteSubtreeSchema.safeParse(
        await (typeof virtualRouteConfigExport.default === 'function'
          ? virtualRouteConfigExport.default()
          : virtualRouteConfigExport.default),
      )
      if (!subtree.success) {
        throw configError(
          subtree.error.issues,
          `default export of ${subtreeFile} (an array of routes)`,
        )
      }
      const dummyRoot: VirtualRootRoute = {
        type: 'root',
        file: '',
        children: subtree.data,
      }
      const { routeNodes: virtualRouteNodes } = await getRouteNodesVirtual(
        {
          ...config,
          routesDirectory: fullDir,
          virtualRouteConfig: dummyRoot,
        },
        root,
        tokenRegexes,
        logger,
        roots,
      )
      virtualRouteNodes.forEach((node) => {
        const normalizedDir = dir === './' ? '' : dir
        const filePath = replaceBackslash(
          path.join(normalizedDir, node.filePath),
        )
        const { routePath: prefixPath, originalRoutePath: originalPrefixPath } =
          normalizedDir
            ? determineInitialRoutePath(normalizedDir)
            : { routePath: '', originalRoutePath: '' }
        const routePath = cleanPath(`${prefixPath}${node.routePath}`)

        node.variableName = routePathToVariable(
          cleanPath(`${prefixPath}/${removeExt(node.filePath)}`),
        )
        node._routePathSegmentMetadata = joinRoutePathSegmentMetadata(
          routePath,
          prefixPath,
          createRoutePathSegmentMetadata(prefixPath, originalPrefixPath),
          node._routePathSegmentMetadata,
        )
        node.routePath = routePath
        // Keep originalRoutePath aligned with routePath for escape detection
        if (node.originalRoutePath) {
          node.originalRoutePath = cleanPath(
            `${originalPrefixPath}${node.originalRoutePath}`,
          )
        }
        node.filePath = filePath
        // Virtual subtree nodes (from __virtual.ts) are embedded in a
        // physical directory tree. They should use path-based parent
        // inference, not the explicit virtual parent tracking. Clear any
        // _virtualParentRoutePath that was set at construction time.
        delete node._virtualParentRoutePath
      })

      return virtualRouteNodes
    }

    // Entries are scanned concurrently; each one's nodes are collected in
    // its own slot and appended in directory order.
    const nodesByEntry = await Promise.all(
      dirList.map(async (dirent): Promise<Array<RouteNode>> => {
        const fullPath = replaceBackslash(path.join(fullDir, dirent.name))
        const relativePath = path.posix.join(dir, dirent.name)

        if (dirent.isDirectory()) {
          return recurse(relativePath)
        } else if (routeFileExtension.test(fullPath)) {
          const filePath = replaceBackslash(path.join(dir, dirent.name))
          const filePathNoExt = removeExt(filePath)
          const {
            routePath: initialRoutePath,
            originalRoutePath: initialOriginalRoutePath,
          } = determineInitialRoutePath(filePathNoExt)

          let routePath = initialRoutePath
          let originalRoutePath = initialOriginalRoutePath

          if (routeFilePrefix) {
            routePath = routePath.replaceAll(routeFilePrefix, '')
            originalRoutePath = originalRoutePath.replaceAll(
              routeFilePrefix,
              '',
            )
          }

          if (disallowedRouteGroupConfiguration.test(dirent.name)) {
            throw new RouteGenerationError(
              `A route configuration for a route group was found at \`${fullPath}\`. This is not supported. Did you mean to use a layout/pathless route instead?`,
            )
          }

          const meta = getRouteMeta(routePath, originalRoutePath, tokenRegexes)
          const variableName = meta.variableName
          let routeType: FsRouteType = meta.fsRouteType

          if (routeType === 'lazy') {
            routePath = routePath.replace(/\/lazy$/, '')
            originalRoutePath = originalRoutePath.replace(/\/lazy$/, '')
          }

          // this check needs to happen after the lazy route has been cleaned up
          // since the routePath is used to determine if a route is pathless
          if (
            isValidPathlessLayoutRoute(
              routePath,
              originalRoutePath,
              routeType,
              tokenRegexes,
            )
          ) {
            routeType = 'pathless_layout'
          }

          // A `.lazy.vue` single-file component is the lazily loaded
          // component of its route (its default export), not a lazy route
          // module (SPEC J1.17).
          const isVueFile = filePath.endsWith('.vue')
          const lazyVue = isVueFile && routeType === 'lazy'
          if (lazyVue) {
            routeType = 'component'
          }

          // Only show deprecation warning for .tsx/.ts files, not .vue files
          // Vue files using .component.vue is the Vue-native way
          if (!isVueFile) {
            if (
              (routeOptionPieces as ReadonlyArray<FsRouteType>).includes(
                routeType,
              )
            ) {
              logger.warn(
                `WARNING: The \`.${routeType}.tsx\` suffix used for the ${filePath} file is deprecated. Use the new \`.lazy.tsx\` suffix instead.`,
              )
            }
          }

          // Get the last segment of originalRoutePath to check for escaping
          const originalSegments = originalRoutePath.split('/').filter(Boolean)
          const lastOriginalSegmentForSuffix =
            originalSegments[originalSegments.length - 1] || ''

          const { routeTokenSegmentRegex, indexTokenSegmentRegex } =
            tokenRegexes

          const routePathSegments = routePath.split('/').filter(Boolean)
          const lastRouteSegment =
            routePathSegments[routePathSegments.length - 1] || ''

          const suffixToStrip = routePieces.find((suffix) => {
            const endsWithSuffix = routePath.endsWith(`/${suffix}`)
            // A suffix is escaped if wrapped in brackets in the original: [lazy] means literal "lazy"
            const isEscaped =
              lastOriginalSegmentForSuffix.startsWith('[') &&
              lastOriginalSegmentForSuffix.endsWith(']') &&
              unwrapBracketWrappedSegment(lastOriginalSegmentForSuffix) ===
                suffix
            return endsWithSuffix && !isEscaped
          })

          const routeTokenCandidate = unwrapBracketWrappedSegment(
            lastOriginalSegmentForSuffix,
          )
          const isRouteTokenEscaped =
            lastOriginalSegmentForSuffix !== routeTokenCandidate &&
            routeTokenSegmentRegex.test(routeTokenCandidate)

          const shouldStripRouteToken =
            routeTokenSegmentRegex.test(lastRouteSegment) &&
            !isRouteTokenEscaped

          const stripLastSegment = (segment: string) => {
            routePath = routePath.replace(
              new RegExp(`/${escapeRegExp(segment)}$`),
              '',
            )
            originalRoutePath = originalRoutePath.replace(
              new RegExp(`/${escapeRegExp(segment)}$`),
              '',
            )
          }

          if (suffixToStrip) {
            stripLastSegment(suffixToStrip)
            // A piece of a directory route (`posts/route.component.vue`)
            // belongs to the route itself: its route token goes too.
            const originalSegmentsAfter = originalRoutePath
              .split('/')
              .filter(Boolean)
            const lastOriginalAfter =
              originalSegmentsAfter[originalSegmentsAfter.length - 1] || ''
            const lastAfter = routePath.split('/').filter(Boolean).pop() || ''
            if (
              routeTokenSegmentRegex.test(lastAfter) &&
              lastOriginalAfter === lastAfter
            ) {
              stripLastSegment(lastAfter)
            }
          } else if (shouldStripRouteToken) {
            stripLastSegment(lastRouteSegment)
          }

          // Check if the index token should be treated specially or as a literal path
          // Escaping stays literal-only: if the last original segment is bracket-wrapped,
          // treat it as literal even if it matches the token regex.
          const lastOriginalSegment =
            originalRoutePath.split('/').filter(Boolean).pop() || ''

          const indexTokenCandidate =
            unwrapBracketWrappedSegment(lastOriginalSegment)
          const isIndexEscaped =
            lastOriginalSegment !== indexTokenCandidate &&
            indexTokenSegmentRegex.test(indexTokenCandidate)

          if (!isIndexEscaped) {
            const updatedRouteSegments = routePath.split('/').filter(Boolean)
            const updatedLastRouteSegment =
              updatedRouteSegments[updatedRouteSegments.length - 1] || ''

            if (indexTokenSegmentRegex.test(updatedLastRouteSegment)) {
              if (routePathSegments.length === 1) {
                routePath = '/'
              }

              // For layout routes, don't use '/' fallback - an empty path means
              // "layout for the parent path" which is important for physical() mounts
              // where route.tsx at root should have empty path, not '/'
              const isLayoutRoute = routeType === 'layout'

              routePath =
                routePath.replace(
                  new RegExp(`/${escapeRegExp(updatedLastRouteSegment)}$`),
                  '/',
                ) || (isLayoutRoute ? '' : '/')

              originalRoutePath =
                originalRoutePath.replace(
                  new RegExp(`/${escapeRegExp(indexTokenCandidate)}$`),
                  '/',
                ) || (isLayoutRoute ? '' : '/')
            }
          }

          return [
            {
              filePath,
              fullPath,
              routePath,
              variableName,
              _fsRouteType: routeType,
              ...(lazyVue && { _lazyVue: true as const }),
              originalRoutePath,
              _routePathSegmentMetadata: createRoutePathSegmentMetadata(
                routePath,
                originalRoutePath,
              ),
            },
          ]
        }
        return []
      }),
    )

    return nodesByEntry.flat()
  }

  routeNodes.push(...(await recurse('./')))

  // The root route file: the routes directory's own `__root` file over a
  // `__root/` directory's route file. A piece of the root route
  // (`__root.lazy.tsx`, `__root.component.vue`) is none: without a root
  // route file, the scan reports the missing root route.
  const rootRouteNode =
    routeNodes.find((d) => isRootRouteFile(d) && !d.filePath.includes('/')) ??
    routeNodes.find(isRootRouteFile)
  if (rootRouteNode) {
    rootRouteNode._fsRouteType = '__root'
    rootRouteNode.variableName = 'root'
  }

  return { rootRouteNode, routeNodes, ...roots }
}

/**
 * Whether a scanned file is a root route file: a `__root` route file, not
 * one of the root route's pieces (`__root.component.tsx`, ...).
 */
export function isRootRouteFile(node: RouteNode) {
  return (
    node.routePath === `/${rootPathId}` &&
    !(routePieces as ReadonlyArray<FsRouteType>).includes(node._fsRouteType)
  )
}

/**
 * Determines the metadata for a given route path based on the provided configuration.
 *
 * @param routePath - The determined initial routePath (with brackets removed).
 * @param originalRoutePath - The original route path (may contain brackets for escaped content).
 * @param tokenRegexes - Pre-compiled token regexes for matching.
 * @returns An object containing the type of the route and the variable name derived from the route path.
 */
function getRouteMeta(
  routePath: string,
  originalRoutePath: string,
  tokenRegexes: TokenRegexBundle,
): {
  // `__root` is can be more easily determined by filtering down to routePath === /${rootPathId}
  // `pathless` is needs to determined after `lazy` has been cleaned up from the routePath
  fsRouteType: Extract<
    FsRouteType,
    | 'static'
    | 'layout'
    | 'lazy'
    | 'loader'
    | 'component'
    | 'pendingComponent'
    | 'errorComponent'
    | 'notFoundComponent'
  >
  variableName: string
} {
  let fsRouteType: FsRouteType = 'static'

  // Get the last segment from the original path to check for escaping
  const originalSegments = originalRoutePath.split('/').filter(Boolean)
  const lastOriginalSegment =
    originalSegments[originalSegments.length - 1] || ''

  const { routeTokenSegmentRegex } = tokenRegexes

  // Helper to check if a specific suffix is escaped (literal-only)
  // A suffix is escaped if the original segment is wrapped in brackets: [lazy] means literal "lazy"
  const isSuffixEscaped = (suffix: string): boolean => {
    return (
      lastOriginalSegment.startsWith('[') &&
      lastOriginalSegment.endsWith(']') &&
      unwrapBracketWrappedSegment(lastOriginalSegment) === suffix
    )
  }

  const routeSegments = routePath.split('/').filter(Boolean)
  const lastRouteSegment = routeSegments[routeSegments.length - 1] || ''

  const routeTokenCandidate = unwrapBracketWrappedSegment(lastOriginalSegment)
  const isRouteTokenEscaped =
    lastOriginalSegment !== routeTokenCandidate &&
    routeTokenSegmentRegex.test(routeTokenCandidate)

  if (routeTokenSegmentRegex.test(lastRouteSegment) && !isRouteTokenEscaped) {
    // layout routes, i.e `/foo/route.tsx` or `/foo/_layout/route.tsx`
    fsRouteType = 'layout'
  } else {
    // a piece, i.e. `/foo.lazy.tsx`, `/foo.component.tsx`
    fsRouteType =
      routePieces.find(
        (piece) => routePath.endsWith(`/${piece}`) && !isSuffixEscaped(piece),
      ) ?? fsRouteType
  }

  // Use originalRoutePath for variable name when any segment is fully
  // bracket-wrapped (e.g. [index], [route], [_]auth) to avoid collisions
  // with their non-escaped counterparts that get special token treatment
  const hasFullyEscapedSegment = originalSegments.some(
    (seg) =>
      seg.startsWith('[') &&
      seg.endsWith(']') &&
      !seg.slice(1, -1).includes('[') &&
      !seg.slice(1, -1).includes(']'),
  )
  const variableName = routePathToVariable(
    hasFullyEscapedSegment ? originalRoutePath : routePath,
  )

  return { fsRouteType, variableName }
}

/**
 * Used to validate if a route is a pathless layout route
 * @param normalizedRoutePath Normalized route path, i.e `/foo/_layout/route.tsx` and `/foo._layout.route.tsx` to `/foo/_layout/route`
 * @param originalRoutePath Original route path with brackets for escaped content
 * @param routeType The route type determined from file extension
 * @param tokenRegexes Pre-compiled token regexes for matching
 * @returns Boolean indicating if the route is a pathless layout route
 */
function isValidPathlessLayoutRoute(
  normalizedRoutePath: string,
  originalRoutePath: string,
  routeType: FsRouteType,
  tokenRegexes: TokenRegexBundle,
): boolean {
  if (routeType === 'lazy') {
    return false
  }

  const segments = normalizedRoutePath.split('/').filter(Boolean)
  const originalSegments = originalRoutePath.split('/').filter(Boolean)

  if (segments.length === 0) {
    return false
  }

  const lastRouteSegment = segments[segments.length - 1]!
  const lastOriginalSegment =
    originalSegments[originalSegments.length - 1] || ''
  const secondToLastRouteSegment = segments[segments.length - 2]
  const secondToLastOriginalSegment =
    originalSegments[originalSegments.length - 2]

  // If segment === __root, then exit as false
  if (lastRouteSegment === rootPathId) {
    return false
  }

  const { routeTokenSegmentRegex, indexTokenSegmentRegex } = tokenRegexes

  // If segment matches routeToken and secondToLastSegment is a string that starts with _, then exit as true
  // Since the route is actually a configuration route for a layout/pathless route
  // i.e. /foo/_layout/route.tsx === /foo/_layout.tsx
  // But if the underscore is escaped, it's not a pathless layout
  if (
    routeTokenSegmentRegex.test(lastRouteSegment) &&
    typeof secondToLastRouteSegment === 'string' &&
    typeof secondToLastOriginalSegment === 'string'
  ) {
    // Check if the underscore is escaped
    if (hasEscapedLeadingUnderscore(secondToLastOriginalSegment)) {
      return false
    }
    return secondToLastRouteSegment.startsWith('_')
  }

  // Segment starts with _ but check if it's escaped
  // If the original segment has [_] at the start, the underscore is escaped and it's not a pathless layout
  if (hasEscapedLeadingUnderscore(lastOriginalSegment)) {
    return false
  }

  return (
    !indexTokenSegmentRegex.test(lastRouteSegment) &&
    !routeTokenSegmentRegex.test(lastRouteSegment) &&
    lastRouteSegment.startsWith('_')
  )
}
