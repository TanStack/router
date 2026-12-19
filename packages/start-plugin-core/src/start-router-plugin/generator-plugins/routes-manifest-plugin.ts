import { rootRouteId } from '@tanstack/router-core'

import type { GeneratorPlugin } from '@tanstack/router-generator'
import type { ResolvedStartConfig } from '../../types'

/**
 * this plugin builds the routes manifest and stores it on globalThis
 * so that it can be accessed later (e.g. from a vite plugin)
 */
export function routesManifestPlugin(
  config: ResolvedStartConfig,
): GeneratorPlugin {
  return {
    name: 'routes-manifest-plugin',
    onRouteTreeChanged: ({ routeTree, rootRouteNode, routeNodes, acc }) => {
      let lazyRouteFiles: Map<string, string> | undefined
      const routes: typeof globalThis.TSS_ROUTES_MANIFEST = {
        [rootRouteId]: {
          filePath: rootRouteNode.fullPath,
          children: routeTree.map((d) => d.routePath!),
        },
      }
      for (const node of routeNodes) {
        const routePath = node.routePath!
        routes[routePath] = {
          filePath: node.fullPath,
          children: node.children?.map((child) => child.routePath!),
        }
        // Generated .lazy imports have no tsr-split query.
        const lazy = acc.routePiecesByPath[routePath]?.lazy
        if (lazy) {
          lazyRouteFiles ??= new Map()
          lazyRouteFiles.set(lazy.fullPath, node.fullPath)
        }
      }

      config.lazyRouteFiles = lazyRouteFiles
      globalThis.TSS_ROUTES_MANIFEST = routes
    },
  }
}
