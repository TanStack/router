import { getCssAssetSource } from '../start-manifest-plugin/inlineCss'
import { routeMetadataOfModules } from '../start-manifest-plugin/routeChunks'
import { RSBUILD_ENVIRONMENT_NAMES } from './planning'
import { canonicalResource } from './resource'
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

/** What reads an emitted file's asset info: a compilation. */
interface AssetsOf {
  getAsset: (
    name: string,
  ) => { info: { assetType?: string } } | undefined | void
}

/**
 * Rspack's type of an emitted file, whatever its name (`[id].bundle`,
 * `output.filename.css: '[name].style'`): `javascript`, a stylesheet (`css`
 * of Rspack's CSS, `extract-css` of its `CssExtractRspackPlugin`), `unknown`
 * (a source map).
 *
 * WORKAROUND(rspack): the asset info's `assetType` is typed but
 * undocumented (seen on 2.2.9, 2.3.3), and nothing public tells a chunk's
 * JavaScript from its stylesheets. Upstream: none filed. It can go when
 * Rspack documents a chunk file's type: read that here;
 * `start-build-query-chunk-names.test.ts` must pass unchanged.
 */
function assetTypeOf(compilation: AssetsOf, file: string): string | undefined {
  return compilation.getAsset(file)?.info.assetType
}

/** Whether an emitted file is a stylesheet (`assetTypeOf`). */
function isCssFile(compilation: AssetsOf, file: string): boolean {
  const type = assetTypeOf(compilation, file)
  return type === 'css' || type === 'extract-css'
}

/**
 * The JavaScript files of a compilation's `chunks` (`assetTypeOf`). The
 * assets whose server-fn ids the host patches, whose code decides the
 * callable set, and that the manifest lists.
 */
function chunkJsFiles(
  compilation: AssetsOf,
  chunks: Iterable<{ files: Iterable<string> }>,
): Set<string> {
  const files = new Set<string>()
  for (const chunk of chunks) {
    for (const file of chunk.files) {
      if (assetTypeOf(compilation, file) === 'javascript') {
        files.add(file)
      }
    }
  }
  return files
}

/**
 * The JavaScript assets a compilation emits: its chunks' files and those of
 * its child compilations (a worker's) that it emits too.
 */
export function emittedJsAssets<
  TAsset extends { info: { assetType?: string } },
>(compilation: {
  chunks: Iterable<{ files: Iterable<string> }>
  children: ReadonlyArray<unknown>
  getAsset: (name: string) => TAsset | undefined | void
}): Array<TAsset> {
  const compilations = [compilation]
  const chunks: Array<{ files: Iterable<string> }> = []
  for (const each of compilations) {
    chunks.push(...each.chunks)
    compilations.push(...(each.children as Array<typeof compilation>))
  }
  const assets: Array<TAsset> = []
  for (const file of chunkJsFiles(compilation, chunks)) {
    const asset = compilation.getAsset(file)
    if (asset) {
      assets.push(asset)
    }
  }
  return assets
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
 * The JavaScript files of a chunk the manifest lists: not an HMR runtime
 * patch.
 */
function getChunkJsFiles(
  compilation: AssetsOf,
  chunk: RspackCompilationChunk,
): Array<string> {
  return [...chunkJsFiles(compilation, [chunk])].filter(
    (file) => !isHotUpdateAsset(file),
  )
}

/**
 * Get unique CSS file names from both primary and auxiliary chunk assets.
 */
function getChunkCssFiles(
  compilation: AssetsOf,
  chunk: RspackCompilationChunk,
): Array<string> {
  const cssFiles: Array<string> = []
  const seen = new Set<string>()

  for (const file of [...chunk.auxiliaryFiles, ...chunk.files]) {
    if (isCssFile(compilation, file) && !seen.has(file)) {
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
 * Compute dynamicImports for a chunk (analogous to Rollup's
 * `OutputChunk.dynamicImports`): the JS files of the chunk groups that the
 * async blocks (`import()` points) of the chunk's own modules load.
 *
 * Not the children of the chunk's groups: a shared chunk is in the group of
 * every route that uses it, and those groups' children are every route's
 * `import()` targets, not the shared chunk's.
 */
function computeDynamicImports(
  compilation: RspackCompilation,
  modules: Array<RspackModule>,
): Array<string> {
  const dynamicImportFiles: Array<string> = []
  const seen = new Set<string>()

  for (const module of modules) {
    const blocks = [...module.blocks]
    for (const block of blocks) {
      blocks.push(...block.blocks)
      const group = compilation.chunkGraph.getBlockChunkGroup(block)
      if (!group) {
        continue
      }
      for (const childChunk of group.chunks) {
        for (const file of getChunkJsFiles(compilation, childChunk)) {
          if (!seen.has(file)) {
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
 * the chunk's `dynamicImports` instead.
 */
function computeStaticDependencyChunks(
  compilation: RspackCompilation,
  chunk: RspackCompilationChunk,
  graph: CompilationGraph,
): Array<RspackCompilationChunk> {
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

  const importedChunks: Array<RspackCompilationChunk> = []
  // Only the available chunks other than this one can be found: once all of
  // them are, the module walk has nothing left to add. An entry chunk alone
  // in its group never walks.
  let unfound = availableChunks.size - (availableChunks.has(chunk) ? 1 : 0)
  if (unfound === 0) {
    return importedChunks
  }

  const seen = new Set<RspackCompilationChunk>([chunk])
  const modules = getModulesIncludingConcatenated(
    compilation.chunkGraph.getChunkModules(chunk),
  )
  const localModules = new Set(modules)
  const runtime = Array.from(chunk.runtime)
  // Every connection to a module adds the same chunks, so a module counts
  // once, from its first active connection (an inactive one adds nothing and
  // leaves the module to a later active one).
  const counted = new Set<RspackModule>()
  for (const module of modules) {
    for (const dependency of graph.dependenciesOf(module)) {
      const imported = graph.importOf(dependency)
      if (
        !imported ||
        localModules.has(imported.module) ||
        counted.has(imported.module)
      ) {
        continue
      }
      if (imported.connection.getActiveState(runtime) === false) {
        continue
      }
      counted.add(imported.module)

      for (const importedChunk of graph.chunksOf(imported.module)) {
        if (availableChunks.has(importedChunk) && !seen.has(importedChunk)) {
          seen.add(importedChunk)
          importedChunks.push(importedChunk)
          if (--unfound === 0) {
            return importedChunks
          }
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
 * What the static dependency resolution reads from Rspack's graphs, read once
 * per module or dependency, and only when the walk gets to it: a module is in
 * several chunks and imported from many, and most walks stop early.
 */
interface CompilationGraph {
  /** The module's static dependencies, in order. */
  dependenciesOf: (module: RspackModule) => Array<Rspack.Dependency>
  /** The module a dependency resolved to, if any. */
  importOf: (dependency: Rspack.Dependency) => {
    module: RspackModule
    connection: Rspack.ModuleGraphConnection
  } | null
  chunksOf: (module: RspackModule) => Array<RspackCompilationChunk>
}

function memoize<TKey, TValue>(
  read: (key: TKey) => TValue,
): (key: TKey) => TValue {
  const values = new Map<TKey, TValue>()
  return (key) => {
    let value = values.get(key)
    if (value === undefined) {
      value = read(key)
      values.set(key, value)
    }
    return value
  }
}

/**
 * Memoize static dependency resolution per chunk. Every chunk is resolved once
 * for its own `imports`, and CSS-only chunks are resolved again from each
 * importer that reaches them. The memos live as long as the resolver, which is
 * created per normalized compilation.
 */
function createStaticDependencyChunkResolver(
  compilation: RspackCompilation,
): GetStaticDependencyChunks {
  const graph: CompilationGraph = {
    dependenciesOf: memoize((module) => module.dependencies),
    importOf: memoize((dependency) => {
      const connection = compilation.moduleGraph.getConnection(dependency)
      const module = connection?.module
      return connection && module ? { module, connection } : null
    }),
    chunksOf: memoize((module) =>
      Array.from(compilation.chunkGraph.getModuleChunksIterable(module)),
    ),
  }

  return memoize((chunk) =>
    computeStaticDependencyChunks(compilation, chunk, graph),
  )
}

/**
 * Collect CSS from dependency chunks that have no JavaScript asset of their
 * own, preserving dependency-before-importer order across nested CSS chunks.
 */
function computeCssOnlyDependencyFiles(
  compilation: AssetsOf,
  getStaticDependencyChunks: GetStaticDependencyChunks,
  chunks: Array<RspackCompilationChunk>,
): Array<string> {
  const cssFiles: Array<string> = []
  const seenChunks = new Set<RspackCompilationChunk>()
  const seenFiles = new Set<string>()

  const visit = (chunk: RspackCompilationChunk) => {
    if (
      seenChunks.has(chunk) ||
      getChunkJsFiles(compilation, chunk).length > 0
    ) {
      return
    }
    seenChunks.add(chunk)

    for (const importedChunk of getStaticDependencyChunks(chunk)) {
      visit(importedChunk)
    }

    for (const cssFile of getChunkCssFiles(compilation, chunk)) {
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
      initialJsFileNames.push(...getChunkJsFiles(compilation, chunk))
    }
  }

  const getStaticDependencyChunks =
    createStaticDependencyChunkResolver(compilation)

  // Iterate ALL chunks (initial + async) to capture route-split chunks
  for (const chunk of compilation.chunks) {
    const modules = getModulesIncludingConcatenated(
      compilation.chunkGraph.getChunkModules(chunk),
    )
    // (a module's resource as a compiler id: POSIX, as the route tree's
    // paths are, and with a `#` of its path unescaped)
    const { routeFilePaths, hydrationIds } = routeMetadataOfModules(
      modules,
      (mod) => {
        const { resource, type } = mod as { resource?: string; type?: string }
        return resource ? canonicalResource(resource, type) : ''
      },
    )
    const cssFiles = getChunkCssFiles(compilation, chunk)

    // The entry chunk is the one named 'index' in the 'index' entrypoint
    const isEntryChunk = chunk.name === 'index' && entryChunkSet.has(chunk)

    const jsFiles = getChunkJsFiles(compilation, chunk)
    if (jsFiles.length === 0) continue

    const dynamicImports = computeDynamicImports(compilation, modules)
    const staticDependencyChunks = getStaticDependencyChunks(chunk)
    const dependencyCssFiles = computeCssOnlyDependencyFiles(
      compilation,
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
        : staticDependencyChunks.flatMap((c) => getChunkJsFiles(compilation, c))

      const normalizedChunk: NormalizedClientChunk = {
        fileName: file,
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
      if (!isCssFile(compilation, asset.name)) {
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
          if (
            isCssFile(compilation, file) &&
            !mainEntryChunk.css.includes(file)
          ) {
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
 * after compilation (none for a compilation with errors). Returns a getter
 * for the captured build.
 */
export function registerClientBuildCapture(
  api: RsbuildPluginAPI,
  getConfig: GetConfigFn,
): {
  getClientBuild: () => NormalizedClientBuild | undefined
} {
  let clientBuild: NormalizedClientBuild | undefined

  api.processAssets(
    {
      stage: 'report',
      environments: [RSBUILD_ENVIRONMENT_NAMES.client],
    },
    (context: ProcessAssetsContext) => {
      // a compilation with errors may have no entry to describe: Rspack
      // reports its errors, and no earlier build is published again
      if (context.compilation.errors.length > 0) {
        clientBuild = undefined
        return
      }
      clientBuild = normalizeRspackClientBuild(
        context.compilation,
        api.context.action !== 'dev' &&
          getConfig().startConfig.server.build.inlineCss.enabled,
      )
    },
  )

  return {
    getClientBuild: () => clientBuild,
  }
}
