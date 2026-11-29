import { getCssAssetSource } from '../../start-manifest-plugin/inlineCss'
import { routeMetadataOfModules } from '../../start-manifest-plugin/routeChunks'
import type { Rollup } from 'vite'
import type { NormalizedClientBuild, NormalizedClientChunk } from '../../types'

export function normalizeViteClientChunk(
  chunk: Rollup.OutputChunk,
): NormalizedClientChunk {
  return {
    fileName: chunk.fileName,
    isEntry: chunk.isEntry,
    imports: chunk.imports,
    dynamicImports: chunk.dynamicImports,
    css: Array.from(chunk.viteMetadata?.importedCss ?? []),
    ...routeMetadataOfModules(chunk.moduleIds, (id) => id),
  }
}

export function normalizeViteClientChunks(
  clientBundle: Rollup.OutputBundle,
): ReadonlyMap<string, NormalizedClientChunk> {
  const chunksByFileName = new Map<string, NormalizedClientChunk>()

  for (const fileName in clientBundle) {
    const bundleEntry = clientBundle[fileName]!
    if (bundleEntry.type !== 'chunk') {
      continue
    }

    const normalizedChunk = normalizeViteClientChunk(bundleEntry)
    chunksByFileName.set(normalizedChunk.fileName, normalizedChunk)
  }

  return chunksByFileName
}

/**
 * The client bundle's one entry chunk: a bundle with none, or several (a
 * second input or output of the client), is not a client build Start can
 * describe. Asked before the bundle is written too: a rejected build writes
 * nothing.
 */
export function clientEntryOf(clientBundle: Rollup.OutputBundle): string {
  let entryChunkFileName: string | undefined
  for (const output of Object.values(clientBundle)) {
    if (output.type === 'chunk' && output.isEntry) {
      if (entryChunkFileName) {
        throw new Error(
          `multiple entries detected: ${entryChunkFileName} ${output.fileName}`,
        )
      }
      entryChunkFileName = output.fileName
    }
  }
  if (!entryChunkFileName) {
    throw new Error('No entry file found')
  }
  return entryChunkFileName
}

export function normalizeViteClientBuild(
  clientBundle: Rollup.OutputBundle,
  inlineCssEnabled = false,
): NormalizedClientBuild {
  const entryChunkFileName = clientEntryOf(clientBundle)
  const chunksByFileName = normalizeViteClientChunks(clientBundle)
  let cssContentByFileName: Map<string, string> | undefined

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

  return {
    entryChunkFileName,
    chunksByFileName,
    cssContentByFileName,
  }
}
