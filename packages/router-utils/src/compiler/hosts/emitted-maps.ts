/**
 * Where the webpack-family hosts put the text of the files they compile:
 * in each module's map, or in the map files the devtool emits.
 *
 * Rspack and webpack hash a module with its source map, and the compiler's
 * map names the whole file. Its text in the map of every output of the file
 * (the route module, its split chunks, its Hydrate chunks) makes an edit
 * anywhere in the file change all of them: the hot update carries all of
 * them where only the edited output changed (the route module refreshing
 * its route). So in development, when the devtool writes map files, the
 * module maps carry a token standing for the file's text (the same for
 * every edit: the file's path), which the devtool copies into the map files
 * as it does a text (webpack 5.110 and Rspack 2.3, every devtool writing
 * map files; webpack's `cheap-source-map` reads no module map), and the
 * text replaces the token in the map files once the hashes are computed:
 * those are what a debugger reads. Otherwise (production, maps inside the
 * code: `eval-*`, `inline-*`) the module maps carry the text.
 */
import fs from 'node:fs'
import path from 'node:path'

/** A source map as the devtool emits it (the fields read here). */
interface EmittedSourceMap {
  sourcesContent?: Array<string | null>
}

/**
 * What the module maps carry for a module's text: this, then its file's
 * path, a NUL and its resource (never the start of a text: a NUL). A
 * file's query variants (`a.ts?one`, `a.ts?two`) are modules of their own:
 * an earlier loader may give each a text of its own.
 */
const TEXT_TOKEN = '\u0000tanstack-source-text:'

/** The key of a module's text: its file's normalized path, a NUL, its resource. */
const textKey = (file: string, resource: string) =>
  `${path.normalize(file)}\u0000${resource}`

/** The file of a text's key. */
const fileOfKey = (key: string) => key.slice(0, key.indexOf('\u0000'))

/**
 * Gives each source of `map` whose text is a token the text `textOf` gives
 * for its key (`textKey`), or none (a token never stays). Returns the keys
 * it gave a text, or null when the map holds no token.
 */
function fillSourcesContent(
  map: EmittedSourceMap,
  textOf: (key: string) => string | undefined,
): Array<string> | null {
  const content = map.sourcesContent ?? []
  let filled: Array<string> | null = null
  for (let i = 0; i < content.length; i++) {
    const token = content[i]
    if (!token?.startsWith(TEXT_TOKEN)) {
      continue
    }
    const named = token.slice(TEXT_TOKEN.length)
    const nul = named.indexOf('\u0000')
    const key = textKey(named.slice(0, nul), named.slice(nul + 1))
    const text = textOf(key)
    content[i] = text ?? null
    filled ??= []
    if (text !== undefined) {
      filled.push(key)
    }
  }
  return filled
}

/** What `emittedMapTexts` uses of a webpack / Rspack compiler. */
export interface EmittedMapsCompilerLike {
  context: string
  options: {
    devtool?: unknown
    output: { path?: string }
  }
  webpack: {
    Compilation: { PROCESS_ASSETS_STAGE_DEV_TOOLING: number }
    sources: { RawSource: new (source: Buffer) => unknown }
  }
  /** The files a watch compilation found deleted (set when `watchRun` runs). */
  removedFiles?: ReadonlySet<string>
  hooks: {
    thisCompilation: {
      tap: (
        name: string,
        fn: (compilation: EmittedMapsCompilationLike) => void,
      ) => void
    }
    watchRun: {
      tap: (name: string, fn: () => void) => void
    }
  }
}

interface EmittedMapsCompilationLike {
  outputOptions: { path?: string }
  chunks: Iterable<{
    hash?: string | null
    files: Iterable<string>
    auxiliaryFiles: Iterable<string>
  }>
  getAsset: (
    name: string,
  ) =>
    | { info: { related?: { sourceMap?: string | Iterable<string> | null } } }
    | undefined
    | void
  hooks: {
    processAssets: {
      tap: (
        options: { name: string; stage: number },
        fn: (assets: Record<string, { source: () => unknown }>) => void,
      ) => void
    }
  }
  updateAsset: (
    name: string,
    source: never,
    info?: (info: { version?: string }) => { version?: string },
  ) => void
}

/**
 * Records the text of a compiled module (its file's absolute path, and its
 * resource: the path with its query) for the emitted maps, and returns what
 * its module map carries in its place: a token the emitted maps replace with
 * the text, or null (nothing reads the text).
 */
export type RecordMapText = (
  file: string,
  resource: string,
  text: string,
) => string | null

/** The fill of each compiler: what its instances compile, and the recorder they share. */
const compilerFills = new WeakMap<
  EmittedMapsCompilerLike,
  {
    compiles: Array<(file: string, text: string) => boolean>
    record: RecordMapText
  }
>()

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/**
 * Development with a devtool writing map files: fills them with the text
 * of the files the loader records, unless the devtool keeps sources out
 * (`nosources-*`), and returns the recorder. A module the persistent cache
 * restored was not compiled by this process: its file, unchanged since,
 * is read once, and used when the host compiles it (`compiles`). The map
 * of a chunk whose hash and texts did not change since the last compilation
 * (most of them, after an edit) gets its last filled form again without
 * being read (the chunk hashes its modules' maps with their code), a buffer
 * (Rspack copies a string source into its own memory). `fill` false:
 * nothing reads the map files' text (Start's server environment in Rsbuild
 * dev, kept in memory), so they are left without it, as under
 * `nosources-*`. Otherwise null: the module maps carry the text. The maps
 * are the ones the devtool records on the assets they map
 * (`info.related.sourceMap`): an asset of the app may end in `.map` too.
 * Every instance on a compiler (two routers, each a plugin instance) shares
 * one fill: a file is known when one of them compiles it.
 */
export function emittedMapTexts(
  compiler: EmittedMapsCompilerLike,
  mode: 'dev' | 'build',
  compiles: (file: string, text: string) => boolean,
  fill = true,
): RecordMapText | null {
  const devtool = compiler.options.devtool
  if (
    mode !== 'dev' ||
    typeof devtool !== 'string' ||
    !devtool.includes('source-map') ||
    /eval|inline/.test(devtool)
  ) {
    return null
  }
  if (!fill || devtool.includes('nosources')) {
    return () => null
  }
  let shared = compilerFills.get(compiler)
  if (!shared) {
    shared = fillMaps(compiler)
    compilerFills.set(compiler, shared)
  }
  shared.compiles.push(compiles)
  return shared.record
}

/** Fills the map files `compiler` emits with the text of the files its instances compile. */
function fillMaps(compiler: EmittedMapsCompilerLike) {
  const compiles: Array<(file: string, text: string) => boolean> = []
  /** By key (`textKey`); null: not a file the host compiles. A deleted file's go. */
  const texts = new Map<string, string | null>()
  compiler.hooks.watchRun.tap('tanstack:emitted-maps', () => {
    for (const removed of compiler.removedFiles ?? []) {
      const file = path.normalize(removed)
      for (const key of texts.keys()) {
        if (fileOfKey(key) === file) {
          texts.delete(key)
        }
      }
    }
  })
  // (a module the persistent cache restored: its file as it is)
  const textOf = (key: string): string | undefined => {
    let text = texts.get(key)
    if (text === undefined) {
      const file = fileOfKey(key)
      const read = readText(file)
      text =
        read !== null && compiles.some((compiled) => compiled(file, read))
          ? read
          : null
      texts.set(key, text)
    }
    return text ?? undefined
  }
  /**
   * The last compilation's fill of each map: its chunk's hash, the texts it
   * got by file, the filled source (null: none) and the asset version it
   * sets (null: its chunk's). Rspack writes an asset again only when its
   * version changed, and a map has its chunk's: a new fill of a map whose
   * chunk is unchanged (a text changed but no code of the chunk) takes a
   * version of its own, which a reused fill keeps. Only those set one: an
   * asset whose info is updated makes Rspack's emit of the compilation
   * slower (20-50 ms on a medium app when the entry chunk's map is among
   * them, Rspack 2.3.1), and a new chunk hash is a new version already.
   */
  let fills = new Map<
    string,
    {
      chunkHash: string | undefined
      used: Map<string, string>
      filled: unknown
      version: string | null
    }
  >()
  let fillCount = 0
  const { Compilation, sources } = compiler.webpack
  /** The last compilation's chunks by hash: their files and their maps. */
  let chunks = new Map<string, { files: Array<string>; maps: Array<string> }>()
  compiler.hooks.thisCompilation.tap('tanstack:emitted-maps', (compilation) => {
    const relatedMaps = (name: string): Array<string> => {
      const related = compilation.getAsset(name)?.info.related?.sourceMap
      return related == null
        ? []
        : typeof related === 'string'
          ? [related]
          : [...related]
    }
    compilation.hooks.processAssets.tap(
      {
        name: 'tanstack:emitted-maps',
        stage: Compilation.PROCESS_ASSETS_STAGE_DEV_TOOLING + 1,
      },
      (assets) => {
        /** The maps to fill, with their chunk's hash (none: a hot update's, read every time). */
        const maps = new Map<string, string | undefined>()
        /** The files of the chunks (their maps and assets among them). */
        const inChunks = new Set<string>()
        const nextChunks: typeof chunks = new Map()
        for (const chunk of compilation.chunks) {
          const chunkHash = chunk.hash ?? undefined
          // (a chunk keeps its files and their maps while its hash stays)
          let known =
            chunkHash === undefined ? undefined : chunks.get(chunkHash)
          if (!known) {
            const files = [...chunk.files]
            known = {
              files: [...files, ...chunk.auxiliaryFiles],
              maps: files.flatMap(relatedMaps),
            }
          }
          if (chunkHash !== undefined) {
            nextChunks.set(chunkHash, known)
          }
          for (const file of known.files) {
            inChunks.add(file)
          }
          for (const map of known.maps) {
            maps.set(map, chunkHash)
          }
        }
        chunks = nextChunks
        const emitted = new Set(Object.keys(assets))
        for (const name of emitted) {
          if (!inChunks.has(name)) {
            for (const map of relatedMaps(name)) {
              maps.set(map, undefined)
            }
          }
        }
        const next: typeof fills = new Map()
        for (const [name, chunkHash] of maps) {
          if (!emitted.has(name)) {
            continue
          }
          let fill = fills.get(name)
          if (
            chunkHash === undefined ||
            fill?.chunkHash !== chunkHash ||
            [...fill.used].some(([key, text]) => textOf(key) !== text)
          ) {
            const map = JSON.parse(
              String(assets[name]!.source()),
            ) as EmittedSourceMap
            const files = fillSourcesContent(map, textOf)
            fill = {
              chunkHash,
              used: new Map(files?.map((key) => [key, textOf(key)!])),
              filled:
                files !== null
                  ? new sources.RawSource(Buffer.from(JSON.stringify(map)))
                  : null,
              version:
                chunkHash !== undefined && fill?.chunkHash === chunkHash
                  ? `~tsr${++fillCount}`
                  : null,
            }
          }
          next.set(name, fill)
          if (fill.filled) {
            const { version } = fill
            if (version === null) {
              compilation.updateAsset(name, fill.filled as never)
            } else {
              compilation.updateAsset(name, fill.filled as never, (info) => ({
                ...info,
                version,
              }))
            }
          }
        }
        fills = next
      },
    )
  })
  const record: RecordMapText = (file, resource, text) => {
    texts.set(textKey(file, resource), text)
    return `${TEXT_TOKEN}${file}\u0000${resource}`
  }
  return { compiles, record }
}
