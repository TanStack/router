import { hash } from 'node:crypto'
import { tsrSplit } from '@tanstack/router-plugin'
import { tssHydrate } from '../hydration-constants'
import { getCssAssetSource } from '../start-manifest-plugin/inlineCss'
import { RSBUILD_ENVIRONMENT_NAMES } from './planning'
import {
  getRebuiltModulesAndImporters,
  mayHaveReResolvedImports,
} from './rebuilt-modules'
import type { RsbuildPluginAPI, Rspack } from '@rsbuild/core'
import type {
  GetConfigFn,
  NormalizedClientBuild,
  NormalizedClientChunk,
} from '../types'

type ProcessAssetsContext = Parameters<
  Parameters<RsbuildPluginAPI['processAssets']>[1]
>[0]
type RspackCompilation = Rspack.Compilation
type RspackCompilationChunk = Rspack.Chunk
type RspackModule = Rspack.Module

const backslashRegex = /\\/g
const dependencyPathRegex = /[\\/]node_modules[\\/]/

/**
 * Convert an OS native path to the POSIX form used by the generated route tree.
 */
function toPosixPath(filePath: string): string {
  return filePath.replace(backslashRegex, '/')
}

/**
 * Extract route file paths from rspack module identifiers.
 *
 * In rspack, module identifiers contain query params similar to Vite's moduleIds.
 * We look for the `tsr-split` query to identify route-split chunks.
 */
function getRouteFilePathsFromModules(
  modules: Array<RspackModule>,
): Array<string> {
  let routeFilePaths: Array<string> | undefined
  let seen: Set<string> | undefined

  for (const mod of modules) {
    const identifier = mod.identifier()

    // rspack module identifiers include loader prefixes separated by '!'.
    // The actual file path (with query string) is after the last '!'.
    // Example: "builtin:swc-loader??ruleSet[...]!.../transform.js??...!.../rsc-basic.tsx?tsr-split=component"
    const lastBangIndex = identifier.lastIndexOf('!')
    const resourcePart =
      lastBangIndex >= 0 ? identifier.slice(lastBangIndex + 1) : identifier

    const queryIndex = resourcePart.indexOf('?')
    if (queryIndex < 0) continue

    const query = resourcePart.slice(queryIndex + 1)
    if (!query.includes(tsrSplit)) continue
    if (!new URLSearchParams(query).has(tsrSplit)) continue

    const nameForCondition = mod.nameForCondition()

    // rspack reports module paths using the OS separator, while the generated route
    // tree records every route `filePath` with POSIX separators. Normalize before the
    // path becomes a manifest key, otherwise no route matches its chunk on Windows and
    // every route loses its stylesheets and preloads.
    const routeFilePath = toPosixPath(
      nameForCondition ?? resourcePart.slice(0, queryIndex),
    )

    if (seen?.has(routeFilePath)) continue

    if (!routeFilePaths || !seen) {
      routeFilePaths = []
      seen = new Set()
    }

    routeFilePaths.push(routeFilePath)
    seen.add(routeFilePath)
  }

  return routeFilePaths ?? []
}

function getHydrationIdsFromModules(
  modules: Array<RspackModule>,
): Array<string> {
  let hydrationIds: Array<string> | undefined
  let seen: Set<string> | undefined

  for (const mod of modules) {
    const identifier = mod.identifier()
    const lastBangIndex = identifier.lastIndexOf('!')
    const resourcePart =
      lastBangIndex >= 0 ? identifier.slice(lastBangIndex + 1) : identifier

    const queryIndex = resourcePart.indexOf('?')
    if (queryIndex < 0) continue

    const query = resourcePart.slice(queryIndex + 1)
    if (!query.includes(tssHydrate)) continue

    const hydrationId = new URLSearchParams(query).get(tssHydrate)
    if (!hydrationId || seen?.has(hydrationId)) continue

    if (!hydrationIds || !seen) {
      hydrationIds = []
      seen = new Set()
    }

    hydrationIds.push(hydrationId)
    seen.add(hydrationId)
  }

  return hydrationIds ?? []
}

/**
 * Returns true for Rspack/webpack HMR runtime chunks that should never be
 * surfaced to the Start manifest. These files are emitted on every rebuild
 * (e.g. `index.<hash>.hot-update.mjs`) and must not be treated as the entry
 * chunk, route preloads, or sibling imports.
 */
function isHotUpdateAsset(file: string): boolean {
  return file.includes('.hot-update.')
}

/**
 * True for any JS/MJS asset that should be included in the manifest.
 * Excludes HMR runtime patches.
 */
function isManifestJsAsset(file: string): boolean {
  if (!file.endsWith('.js') && !file.endsWith('.mjs')) return false
  return !isHotUpdateAsset(file)
}

/**
 * Get all JS file names from a chunk.
 */
function getChunkJsFiles(chunk: RspackCompilationChunk): Array<string> {
  const jsFiles: Array<string> = []
  for (const file of chunk.files) {
    if (isManifestJsAsset(file)) {
      jsFiles.push(file)
    }
  }
  return jsFiles
}

/**
 * Get unique CSS file names from both primary and auxiliary chunk assets.
 */
function getChunkCssFiles(chunk: RspackCompilationChunk): Array<string> {
  const cssFiles: Array<string> = []
  const seen = new Set<string>()

  for (const file of [...chunk.auxiliaryFiles, ...chunk.files]) {
    if (file.endsWith('.css') && !seen.has(file)) {
      seen.add(file)
      cssFiles.push(file)
    }
  }

  return cssFiles
}

/**
 * Include inner modules so concatenation does not hide route metadata or
 * static dependency edges.
 */
function getModulesIncludingConcatenated(
  modules: Array<RspackModule>,
): Array<RspackModule> {
  const allModules = new Set(modules)
  for (const module of allModules) {
    const concatenatedModules = (
      module as RspackModule & { modules?: Array<RspackModule> }
    ).modules
    if (concatenatedModules) {
      for (const concatenatedModule of concatenatedModules) {
        allModules.add(concatenatedModule)
      }
    }
  }

  return Array.from(allModules)
}

/**
 * Compute dynamicImports for a chunk by traversing its chunk groups'
 * childrenIterable (async/dynamic import edges).
 *
 * In rspack, a chunk belongs to one or more ChunkGroups. Each ChunkGroup
 * has childrenIterable — child ChunkGroups representing dynamic import()
 * points. The JS files from those child groups' chunks are the
 * dynamicImports (analogous to Rollup's OutputChunk.dynamicImports).
 */
function computeDynamicImports(chunk: RspackCompilationChunk): Array<string> {
  const dynamicImportFiles: Array<string> = []
  const seen = new Set<string>()

  for (const group of chunk.groupsIterable) {
    for (const childGroup of group.childrenIterable) {
      for (const childChunk of childGroup.chunks) {
        for (const file of childChunk.files) {
          if (isManifestJsAsset(file) && !seen.has(file)) {
            seen.add(file)
            dynamicImportFiles.push(file)
          }
        }
      }
    }
  }

  return dynamicImportFiles
}

/**
 * Compute the emitted chunks reached by active static module dependencies.
 * Dependencies nested in async blocks are deliberately excluded: those are
 * represented by chunk-group children in `dynamicImports` instead.
 */
function computeStaticDependencyChunks(
  compilation: RspackCompilation,
  chunk: RspackCompilationChunk,
  chunksOfModule: (module: RspackModule) => Array<RspackCompilationChunk>,
): Array<RspackCompilationChunk> {
  const importedChunks: Array<RspackCompilationChunk> = []
  const seen = new Set<RspackCompilationChunk>([chunk])
  const modules = getModulesIncludingConcatenated(
    compilation.chunkGraph.getChunkModules(chunk),
  )
  const localModules = new Set(modules)
  const runtime = Array.from(chunk.runtime)
  // A shared chunk can belong to several route groups. Group membership
  // limits where dependencies can be loaded from; it does not establish
  // an import from the shared chunk back to every route in those groups.
  // A chunk counts as available only when every group of this chunk (or
  // one of its ancestors) has it: a module duplicated into each route's
  // chunk is satisfied per group, by that group's own chunk, so neither
  // route's chunk is a dependency of the shared chunk (#8780).
  let availableChunks: Set<RspackCompilationChunk> | undefined
  for (const group of chunk.groupsIterable) {
    const groupChunks = new Set<RspackCompilationChunk>()
    const ancestors = new Set([group])
    for (const ancestor of ancestors) {
      for (const availableChunk of ancestor.chunks) {
        groupChunks.add(availableChunk)
      }
      for (const parent of ancestor.getParents()) {
        ancestors.add(parent)
      }
    }
    if (availableChunks === undefined) {
      availableChunks = groupChunks
    } else {
      for (const availableChunk of availableChunks) {
        if (!groupChunks.has(availableChunk)) {
          availableChunks.delete(availableChunk)
        }
      }
    }
  }
  availableChunks ??= new Set()

  // Every connection to a module adds the same chunks, so a module counts
  // once, from its first active connection (an inactive one adds nothing and
  // leaves the module to a later active one).
  const counted = new Set<RspackModule>()
  for (const module of modules) {
    for (const dependency of module.dependencies) {
      const connection = compilation.moduleGraph.getConnection(dependency)
      const importedModule = connection?.module
      if (
        !connection ||
        !importedModule ||
        localModules.has(importedModule) ||
        counted.has(importedModule)
      ) {
        continue
      }
      if (connection.getActiveState(runtime) === false) {
        continue
      }
      counted.add(importedModule)

      for (const importedChunk of chunksOfModule(importedModule)) {
        if (availableChunks.has(importedChunk) && !seen.has(importedChunk)) {
          seen.add(importedChunk)
          importedChunks.push(importedChunk)
        }
      }
    }
  }

  return importedChunks
}

type GetStaticDependencyChunks = (
  chunk: RspackCompilationChunk,
) => Array<RspackCompilationChunk>

/**
 * Memoize static dependency resolution per chunk. Every chunk is resolved once
 * for its own `imports`, and CSS-only chunks are resolved again from each
 * importer that reaches them. A module's chunks are read once, for every chunk
 * that imports it. Both memos live as long as the resolver, which is created
 * per normalized compilation.
 */
function createStaticDependencyChunkResolver(
  compilation: RspackCompilation,
): GetStaticDependencyChunks {
  const cache = new Map<RspackCompilationChunk, Array<RspackCompilationChunk>>()
  const moduleChunks = new Map<RspackModule, Array<RspackCompilationChunk>>()
  const chunksOfModule = (module: RspackModule) => {
    let chunks = moduleChunks.get(module)
    if (!chunks) {
      chunks = Array.from(
        compilation.chunkGraph.getModuleChunksIterable(module),
      )
      moduleChunks.set(module, chunks)
    }
    return chunks
  }

  return (chunk) => {
    let importedChunks = cache.get(chunk)
    if (!importedChunks) {
      importedChunks = computeStaticDependencyChunks(
        compilation,
        chunk,
        chunksOfModule,
      )
      cache.set(chunk, importedChunks)
    }
    return importedChunks
  }
}

/**
 * Collect CSS from dependency chunks that have no JavaScript asset of their
 * own, preserving dependency-before-importer order across nested CSS chunks.
 */
function computeCssOnlyDependencyFiles(
  getStaticDependencyChunks: GetStaticDependencyChunks,
  chunks: Array<RspackCompilationChunk>,
): Array<string> {
  const cssFiles: Array<string> = []
  const seenChunks = new Set<RspackCompilationChunk>()
  const seenFiles = new Set<string>()

  const visit = (chunk: RspackCompilationChunk) => {
    if (seenChunks.has(chunk) || getChunkJsFiles(chunk).length > 0) {
      return
    }
    seenChunks.add(chunk)

    for (const importedChunk of getStaticDependencyChunks(chunk)) {
      visit(importedChunk)
    }

    for (const cssFile of getChunkCssFiles(chunk)) {
      if (!seenFiles.has(cssFile)) {
        seenFiles.add(cssFile)
        cssFiles.push(cssFile)
      }
    }
  }

  for (const chunk of chunks) {
    visit(chunk)
  }

  return cssFiles
}

/**
 * Normalize an rspack compilation into a NormalizedClientBuild.
 *
 * Iterates ALL chunks in the compilation (initial + async), not just
 * entrypoint chunks, to ensure route-split async chunks are included.
 */
export function normalizeRspackClientBuild(
  compilation: RspackCompilation,
  inlineCssEnabled = false,
): NormalizedClientBuild {
  const chunksByFileName = new Map<string, NormalizedClientChunk>()
  let cssContentByFileName: Map<string, string> | undefined
  let entryChunkFileName: string | undefined

  // Collect all initial JS file names from the main entry for computing
  // the entry chunk's `imports` (vendor/shared sibling chunks).
  const entrypoint = compilation.entrypoints.get('index')
  const initialJsFileNames: Array<string> = []
  const entryChunkSet = new Set<RspackCompilationChunk>()
  if (entrypoint) {
    for (const chunk of entrypoint.chunks) {
      entryChunkSet.add(chunk)
      for (const file of chunk.files) {
        if (isManifestJsAsset(file)) {
          initialJsFileNames.push(file)
        }
      }
    }
  }

  const getStaticDependencyChunks =
    createStaticDependencyChunkResolver(compilation)

  // Iterate ALL chunks (initial + async) to capture route-split chunks
  for (const chunk of compilation.chunks) {
    const modules = getModulesIncludingConcatenated(
      compilation.chunkGraph.getChunkModules(chunk),
    )
    const routeFilePaths = getRouteFilePathsFromModules(modules)
    const hydrationIds = getHydrationIdsFromModules(modules)
    const cssFiles = getChunkCssFiles(chunk)

    // The entry chunk is the one named 'index' in the 'index' entrypoint
    const isEntryChunk = chunk.name === 'index' && entryChunkSet.has(chunk)

    const jsFiles = getChunkJsFiles(chunk)
    if (jsFiles.length === 0) continue

    // Compute dynamicImports from chunk group children
    const dynamicImports = computeDynamicImports(chunk)
    const staticDependencyChunks = getStaticDependencyChunks(chunk)
    const dependencyCssFiles = computeCssOnlyDependencyFiles(
      getStaticDependencyChunks,
      staticDependencyChunks,
    ).filter((cssFile) => !cssFiles.includes(cssFile))
    if (dependencyCssFiles.length > 0) {
      cssFiles.unshift(...dependencyCssFiles)
    }

    for (const file of jsFiles) {
      // For the entry chunk, `imports` contains all sibling initial chunks
      // (vendor/shared). For other chunks, it contains the emitted chunks
      // reached through active static module dependencies.
      const imports = isEntryChunk
        ? initialJsFileNames.filter((f) => f !== file)
        : staticDependencyChunks.flatMap(getChunkJsFiles)

      const normalizedChunk: NormalizedClientChunk = {
        fileName: file,
        isEntry: isEntryChunk,
        imports,
        dynamicImports,
        css: [],
        routeFilePaths,
        hydrationIds,
      }

      chunksByFileName.set(file, normalizedChunk)

      if (isEntryChunk && !entryChunkFileName) {
        entryChunkFileName = file
      }
    }

    for (const cssFile of cssFiles) {
      for (const file of jsFiles) {
        const existing = chunksByFileName.get(file)
        if (existing && !existing.css.includes(cssFile)) {
          existing.css.push(cssFile)
        }
      }
    }
  }

  if (!entryChunkFileName) {
    throw new Error('No entry file found in rspack client build')
  }

  if (inlineCssEnabled) {
    cssContentByFileName = new Map()
    for (const asset of compilation.getAssets()) {
      if (!asset.name.endsWith('.css')) {
        continue
      }

      const css = getCssAssetSource(asset.source.source())
      if (css !== undefined) {
        cssContentByFileName.set(asset.name, css)
      }
    }
  }

  // In RSC mode, CSS from server components is associated with the 'rsc'
  // client entry chunk (not the main 'index' entry). The manifest builder
  // merges the entry chunk's CSS into __root__, so by appending RSC CSS
  // to the entry chunk, those stylesheets get loaded on all pages.
  // CSS may appear in either `files` or `auxiliaryFiles` depending on
  // rspack's CSS extraction strategy.
  const rscEntrypoint = compilation.entrypoints.get('rsc')

  if (rscEntrypoint && entryChunkFileName) {
    const mainEntryChunk = chunksByFileName.get(entryChunkFileName)
    if (mainEntryChunk) {
      for (const rscChunk of rscEntrypoint.chunks) {
        const allFiles = [...rscChunk.files, ...rscChunk.auxiliaryFiles]
        for (const file of allFiles) {
          if (file.endsWith('.css') && !mainEntryChunk.css.includes(file)) {
            mainEntryChunk.css.push(file)
          }
        }
      }
    }
  }

  return {
    entryChunkFileName,
    chunksByFileName,
    cssContentByFileName,
  }
}

/**
 * Registers a processAssets hook to capture the client build stats
 * after compilation. Returns a getter for the captured build.
 */
export function registerClientBuildCapture(
  api: RsbuildPluginAPI,
  getConfig: GetConfigFn,
): {
  getClientBuild: () => NormalizedClientBuild | undefined
} {
  let clientBuild: NormalizedClientBuild | undefined
  // `previous` is only reusable by the compilation that directly follows it.
  let snapshot: (DevClientBuildSnapshot & { previous: boolean }) | undefined

  if (api.context.action === 'dev') {
    api.modifyRspackConfig((config, utils) => {
      if (utils.environment.name !== RSBUILD_ENVIRONMENT_NAMES.client) {
        return
      }
      config.plugins.push({
        apply(compiler: Rspack.Compiler) {
          compiler.hooks.thisCompilation.tap(
            'TanStackStartClientBuildSnapshot',
            () => {
              if (snapshot) {
                snapshot = snapshot.previous
                  ? undefined
                  : { ...snapshot, previous: true }
              }
            },
          )
        },
      })
    })
  }

  api.processAssets(
    {
      stage: 'report',
      environments: [RSBUILD_ENVIRONMENT_NAMES.client],
    },
    (context: ProcessAssetsContext) => {
      if (api.context.action !== 'dev') {
        clientBuild = normalizeRspackClientBuild(
          context.compilation,
          getConfig().startConfig.server.build.inlineCss.enabled,
        )
        return
      }

      const { compilation, compiler } = context
      const chunkGraph = getChunkGraphFingerprint(compilation)
      const previous =
        snapshot?.previous && !mayHaveReResolvedImports(compiler, compilation)
          ? snapshot
          : undefined
      const edgesByModule =
        previous?.edgesByModule ?? getModuleEdgeSignatures(compilation)
      const edgesChanged =
        !previous || updateRebuiltEdgeSignatures(compilation, edgesByModule)

      if (previous && !edgesChanged && chunkGraph === previous.chunkGraph) {
        snapshot = { ...previous, previous: false }
        clientBuild = previous.clientBuild
        return
      }

      snapshot = undefined
      clientBuild = normalizeRspackClientBuild(compilation, false)
      snapshot = { clientBuild, chunkGraph, edgesByModule, previous: false }
    },
  )

  return {
    getClientBuild: () => clientBuild,
  }
}

interface DevClientBuildSnapshot {
  clientBuild: NormalizedClientBuild
  chunkGraph: string
  // Digests: identifiers include loader chains hundreds of characters long.
  edgesByModule: Map<string, string>
}

function getChunkKey(chunk: RspackCompilationChunk): string {
  return `${chunk.id ?? ''}:${chunk.name ?? ''}`
}

function getGroupKey(group: Rspack.ChunkGroup): string {
  return group.chunks.map(getChunkKey).join(',')
}

/**
 * Every chunk-graph input to normalization other than module edges. Order
 * within a line is kept; lines are sorted because HMR rebuilds can reorder
 * chunks without changing them. Only the files normalization reads count, so
 * HMR updates and other assets don't.
 */
function getChunkGraphFingerprint(compilation: RspackCompilation): string {
  const lines: Array<string> = []

  for (const chunk of compilation.chunks) {
    lines.push(
      [
        getChunkKey(chunk),
        Array.from(chunk.runtime).join(','),
        getChunkJsFiles(chunk).join(','),
        getChunkCssFiles(chunk).join(','),
        compilation.chunkGraph.getChunkModules(chunk).length,
      ].join('|'),
    )
  }
  for (const group of compilation.chunkGroups) {
    lines.push(
      [
        getGroupKey(group),
        group.getParents().map(getGroupKey).join(';'),
        Array.from(group.childrenIterable, getGroupKey).join(';'),
      ].join('|'),
    )
  }
  for (const [name, entrypoint] of compilation.entrypoints) {
    lines.push(`${name}|${getGroupKey(entrypoint)}`)
  }

  return lines.sort().join('\n')
}

/**
 * Reads, per module, the identifiers of its active static imports for each
 * runtime it is emitted in, and of its dynamic imports with the chunks they
 * load; identifiers carry the queries that hold route metadata. Dependency
 * modules are not rebuilt in development, so their signatures are neither
 * recorded nor reusable.
 */
function createEdgeSignatureReader(compilation: RspackCompilation) {
  const identifiers = new Map<RspackModule, string>()
  const runtimes = new Map<
    RspackCompilationChunk,
    { runtime: Array<string>; key: string }
  >()
  const getIdentifier = (module: RspackModule) => {
    let identifier = identifiers.get(module)
    if (identifier === undefined) {
      identifier = module.identifier()
      identifiers.set(module, identifier)
    }
    return identifier
  }

  return {
    getKey(module: RspackModule) {
      return hash('sha1', getIdentifier(module), 'base64')
    },
    isDependency(module: RspackModule) {
      const identifier = getIdentifier(module)
      return dependencyPathRegex.test(
        identifier.slice(identifier.lastIndexOf('!') + 1),
      )
    },
    getSignature(module: RspackModule) {
      const parts: Array<string> = []
      const seenRuntimes = new Set<string>()

      for (const chunk of compilation.chunkGraph.getModuleChunksIterable(
        module,
      )) {
        let entry = runtimes.get(chunk)
        if (!entry) {
          const runtime = Array.from(chunk.runtime)
          entry = { runtime, key: runtime.join(',') }
          runtimes.set(chunk, entry)
        }
        if (seenRuntimes.has(entry.key)) {
          continue
        }
        seenRuntimes.add(entry.key)
        parts.push(entry.key)

        for (const dependency of module.dependencies) {
          const connection = compilation.moduleGraph.getConnection(dependency)
          const importedModule = connection?.module
          if (
            importedModule &&
            connection.getActiveState(entry.runtime) !== false
          ) {
            parts.push(getIdentifier(importedModule))
          }
        }
      }

      // A new dynamic import target can keep the chunk's name and module count.
      const blocks = [...module.blocks]
      for (const block of blocks) {
        blocks.push(...block.blocks)
        // Named chunks can trade modules without changing name, size or order.
        const group = compilation.chunkGraph.getBlockChunkGroup(block)
        parts.push(`chunks:${group ? getGroupKey(group) : ''}`)
        for (const dependency of block.dependencies) {
          const importedModule =
            compilation.moduleGraph.getConnection(dependency)?.module
          if (importedModule) {
            parts.push(`async:${getIdentifier(importedModule)}`)
          }
        }
      }

      return hash('sha1', parts.join('\n'), 'base64')
    },
  }
}

function getModuleEdgeSignatures(
  compilation: RspackCompilation,
): Map<string, string> {
  const reader = createEdgeSignatureReader(compilation)
  const signatures = new Map<string, string>()
  for (const module of compilation.modules) {
    if (!reader.isDependency(module)) {
      signatures.set(reader.getKey(module), reader.getSignature(module))
    }
  }
  return signatures
}

/**
 * Only rebuilt modules and their importers can change edges between directly
 * consecutive development compilations.
 */
function updateRebuiltEdgeSignatures(
  compilation: RspackCompilation,
  edgesByModule: Map<string, string>,
): boolean {
  const reader = createEdgeSignatureReader(compilation)
  let changed = false
  for (const module of getRebuiltModulesAndImporters(compilation)) {
    if (reader.isDependency(module)) {
      changed = true
      continue
    }
    const key = reader.getKey(module)
    const signature = reader.getSignature(module)
    if (edgesByModule.get(key) !== signature) {
      edgesByModule.set(key, signature)
      changed = true
    }
  }
  return changed
}
