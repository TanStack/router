import { tsrSplit } from '@tanstack/router-plugin'
import { tssHydrate } from '../../hydration-constants'
import { getCssAssetSource } from '../../start-manifest-plugin/inlineCss'
import type { Rollup } from 'vite'
import type { NormalizedClientBuild, NormalizedClientChunk } from '../../types'

export function normalizeViteClientChunk(
  chunk: Rollup.OutputChunk,
  lazyRouteFiles?: ReadonlyMap<string, string>,
): NormalizedClientChunk {
  return {
    fileName: chunk.fileName,
    isEntry: chunk.isEntry,
    imports: chunk.imports,
    dynamicImports: chunk.dynamicImports,
    css: Array.from(chunk.viteMetadata?.importedCss ?? []),
    routeFilePaths: getRouteFilePathsFromModuleIds(
      chunk.moduleIds,
      lazyRouteFiles,
    ),
    hydrationIds: getHydrationIdsFromModuleIds(chunk.moduleIds),
  }
}

export function normalizeViteClientChunks(
  clientBundle: Rollup.OutputBundle,
  lazyRouteFiles?: ReadonlyMap<string, string>,
): ReadonlyMap<string, NormalizedClientChunk> {
  const chunksByFileName = new Map<string, NormalizedClientChunk>()

  for (const fileName in clientBundle) {
    const bundleEntry = clientBundle[fileName]!
    if (bundleEntry.type !== 'chunk') {
      continue
    }

    const normalizedChunk = normalizeViteClientChunk(
      bundleEntry,
      lazyRouteFiles,
    )
    chunksByFileName.set(normalizedChunk.fileName, normalizedChunk)
  }

  return chunksByFileName
}

export function normalizeViteClientBuild(
  clientBundle: Rollup.OutputBundle,
  inlineCssEnabled = false,
  lazyRouteFiles?: ReadonlyMap<string, string>,
): NormalizedClientBuild {
  let entryChunkFileName: string | undefined
  const chunksByFileName = normalizeViteClientChunks(
    clientBundle,
    lazyRouteFiles,
  )
  let cssContentByFileName: Map<string, string> | undefined

  for (const chunk of chunksByFileName.values()) {
    if (chunk.isEntry) {
      if (entryChunkFileName) {
        throw new Error(
          `multiple entries detected: ${entryChunkFileName} ${chunk.fileName}`,
        )
      }
      entryChunkFileName = chunk.fileName
    }
  }

  if (inlineCssEnabled) {
    cssContentByFileName = new Map()
    for (const fileName in clientBundle) {
      if (!fileName.endsWith('.css')) {
        continue
      }

      const bundleEntry = clientBundle[fileName]!
      if (bundleEntry.type !== 'asset') {
        continue
      }

      const css = getCssAssetSource(bundleEntry.source)
      if (css !== undefined) {
        cssContentByFileName.set(fileName, css)
      }
    }
  }

  if (!entryChunkFileName) {
    throw new Error('No entry file found')
  }

  return {
    entryChunkFileName,
    chunksByFileName,
    cssContentByFileName,
  }
}

export function getRouteFilePathsFromModuleIds(
  moduleIds: Array<string>,
  lazyRouteFiles?: ReadonlyMap<string, string>,
) {
  let routeFilePaths: Array<string> | undefined
  let seenRouteFilePaths: Set<string> | undefined

  for (const moduleId of moduleIds) {
    const queryIndex = moduleId.indexOf('?')

    let routeFilePath
    if (queryIndex < 0) {
      routeFilePath = lazyRouteFiles?.get(moduleId)
      if (!routeFilePath) {
        continue
      }
    } else {
      const query = moduleId.slice(queryIndex + 1)
      if (
        !query.includes(tsrSplit) ||
        !new URLSearchParams(query).has(tsrSplit)
      ) {
        continue
      }
      routeFilePath = moduleId.slice(0, queryIndex)
    }

    if (seenRouteFilePaths?.has(routeFilePath)) {
      continue
    }

    if (routeFilePaths === undefined || seenRouteFilePaths === undefined) {
      routeFilePaths = []
      seenRouteFilePaths = new Set<string>()
    }

    routeFilePaths.push(routeFilePath)
    seenRouteFilePaths.add(routeFilePath)
  }

  return routeFilePaths ?? []
}

export function getHydrationIdsFromModuleIds(moduleIds: Array<string>) {
  let hydrationIds: Array<string> | undefined
  let seen: Set<string> | undefined

  for (const moduleId of moduleIds) {
    const queryIndex = moduleId.indexOf('?')

    if (queryIndex < 0) {
      continue
    }

    const query = moduleId.slice(queryIndex + 1)

    if (!query.includes(tssHydrate)) {
      continue
    }

    const hydrationId = new URLSearchParams(query).get(tssHydrate)

    if (!hydrationId || seen?.has(hydrationId)) {
      continue
    }

    if (hydrationIds === undefined || seen === undefined) {
      hydrationIds = []
      seen = new Set<string>()
    }

    hydrationIds.push(hydrationId)
    seen.add(hydrationId)
  }

  return hydrationIds ?? []
}
