import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { measureBuffers, measureFileSizes } from './compress.mjs'
import {
  collectChanges,
  currentOverlay,
  repoRoot,
  resolveMergeBase,
} from './git-diff.mjs'
import {
  buildScenario,
  filterScenarios,
  resolveBundleFiles,
  resolveManifestBundleFiles,
} from './measure.mjs'

export const workRoot = path.join(repoRoot, 'benchmarks/bundle-size/.work')
// Bump when the variant build or cache layout changes so cached builds are rebuilt.
const CACHE_VERSION = '4'
const MAX_CACHED_BUILDS_PER_PACKAGE = 40
// Builds used within the last hour are kept so long runs never prune their own inputs.
const CACHE_GRACE_MS = 60 * 60 * 1000

/**
 * @typedef {Map<string, string | null>} Overlay absolute path -> content (null: file absent)
 */

/**
 * Resolves `--scenario` for tools that need Vite builds with extra plugins.
 * @param {string | undefined} value
 */
export function resolveVariantScenarios(value) {
  const scenarios = value ? filterScenarios(value) : []
  if (scenarios.length === 0) {
    throw new Error('--scenario requires at least one scenario.')
  }
  const rsbuild = scenarios.filter(
    (scenario) => scenario.toolchain === 'rsbuild',
  )
  if (rsbuild.length > 0) {
    throw new Error(
      `Rsbuild scenarios are not supported: ${rsbuild.map((scenario) => scenario.id).join(', ')}. Use the matching Vite scenario.`,
    )
  }
  return scenarios
}

/** @type {Map<string, {dir: string, json: any}> | undefined} */
let workspacePackages

/** Workspace packages by name, with repo-relative dirs. */
function readWorkspacePackages() {
  if (!workspacePackages) {
    workspacePackages = new Map()
    for (const entry of fs.readdirSync(path.join(repoRoot, 'packages'))) {
      const file = path.join(repoRoot, 'packages', entry, 'package.json')
      if (fs.existsSync(file)) {
        const json = JSON.parse(fs.readFileSync(file, 'utf8'))
        workspacePackages.set(json.name, { dir: `packages/${entry}`, json })
      }
    }
  }
  return workspacePackages
}

/**
 * Repo-relative dirs of the workspace packages that the scenarios' runtime
 * packages (`packageName` and `buildProjects`) depend on, transitively.
 * @param {Array<{packageName: string, buildProjects?: string[]}>} scenarios
 */
export function scenarioPackageDirs(scenarios) {
  const packages = readWorkspacePackages()
  const pending = scenarios.flatMap((scenario) => [
    scenario.packageName,
    ...(scenario.buildProjects || []),
  ])
  /** @type {Set<string>} */
  const dirs = new Set()
  while (pending.length > 0) {
    const entry = packages.get(/** @type {string} */ (pending.pop()))
    if (!entry || dirs.has(entry.dir)) {
      continue
    }
    dirs.add(entry.dir)
    for (const field of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      pending.push(...Object.keys(entry.json[field] || {}))
    }
  }
  return dirs
}

/**
 * Workspace package dirs whose `dist/` or variant output affects building
 * `scenario` (its runtime closure plus `@tanstack/router-plugin`'s closure for
 * standalone router scenarios; Start packages already depend on their plugins).
 * @param {{packageName: string, buildProjects?: string[]}} scenario
 */
export function scenarioCachePackageDirs(scenario) {
  return scenarioPackageDirs(
    scenario.packageName.endsWith('-router')
      ? [scenario, { packageName: '@tanstack/router-plugin' }]
      : [scenario],
  )
}

/** @param {string} dir */
function listFiles(dir) {
  if (!fs.existsSync(dir)) {
    return []
  }
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
}

/**
 * @param {string} file
 * @param {Overlay} overlay
 */
function readWithOverlay(file, overlay) {
  const content = overlay.get(file)
  return content !== undefined ? content : fs.readFileSync(file, 'utf8')
}

/** @type {Buffer | undefined} */
let toolchainHash

/**
 * The lockfile pins vite, rolldown, `@tanstack/vite-config` and TypeScript;
 * root and benchmark tsconfigs configure compilation. Pre-hashed once so we
 * don't keep or re-hash the full lockfile on every cache lookup.
 */
function readToolchainHash() {
  if (!toolchainHash) {
    const hash = createHash('sha256')
    for (const file of [
      'pnpm-lock.yaml',
      'tsconfig.json',
      'benchmarks/bundle-size/tsconfig.json',
    ]) {
      hash.update(fs.readFileSync(path.join(repoRoot, file)))
      hash.update('\0')
    }
    toolchainHash = hash.digest()
  }
  return toolchainHash
}

/**
 * Hashes everything that can change a package build: the toolchain
 * (`pnpm-lock.yaml` and the root `tsconfig.json`), top-level config files,
 * `src/`, and the overlay.
 * @param {string} packageDir absolute
 * @param {Overlay} overlay
 */
function packageInputHash(packageDir, overlay) {
  const hash = createHash('sha256')
    .update(CACHE_VERSION)
    .update(readToolchainHash())
  const topLevel = fs
    .readdirSync(packageDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(packageDir, entry.name))
  const srcDir = path.join(packageDir, 'src')
  const files = new Set([...topLevel, ...listFiles(srcDir)])
  for (const file of overlay.keys()) {
    if (file.startsWith(srcDir + path.sep)) {
      files.add(file)
    }
  }
  for (const file of [...files].sort()) {
    const content = readWithOverlay(file, overlay)
    hash.update(`\0${path.relative(packageDir, file)}\0`)
    hash.update(content === null ? '\0deleted' : content)
  }
  return hash.digest('hex').slice(0, 16)
}

/** @param {unknown[]} plugins */
async function flattenPlugins(plugins) {
  /** @type {any[]} */
  const result = []
  for (const item of plugins) {
    const plugin = await item
    if (Array.isArray(plugin)) {
      result.push(...(await flattenPlugins(plugin)))
    } else if (plugin) {
      result.push(plugin)
    }
  }
  return result
}

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs']

/**
 * Serves overlay contents in place of files on disk, including files that
 * exist only in the overlay (deleted in the working tree).
 * @param {Overlay} overlay
 */
function overlayPlugin(overlay) {
  return {
    name: 'bundle-size-overlay',
    enforce: /** @type {const} */ ('pre'),
    /**
     * @param {string} source
     * @param {string | undefined} importer
     */
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) {
        return null
      }
      // Keep queries such as `?script-string` so their transforms still run.
      const [file, query] = source.split('?')
      const suffix = query === undefined ? '' : `?${query}`
      const base = path.resolve(path.dirname(importer), file)
      for (const candidate of [
        base,
        ...SOURCE_EXTENSIONS.map((ext) => base + ext),
        ...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
      ]) {
        if (typeof overlay.get(candidate) === 'string') {
          return candidate + suffix
        }
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return null
        }
      }
      return null
    },
    /** @param {string} id */
    load(id) {
      const [file] = id.split('?')
      if (!overlay.has(file)) {
        return null
      }
      // A file removed by the overlay becomes an empty module; importing a
      // binding from it fails the build, which callers report.
      return overlay.get(file) ?? ''
    },
  }
}

/**
 * Replays `tsc -p <config>` from the package build script with per-file
 * transpilation, for packages that publish preserved sources (e.g. Solid JSX).
 * @param {string} packageDir
 * @param {string} tsconfigFile
 * @param {string} outRoot variant output root that replaces `dist/`
 * @param {Overlay} overlay
 */
async function transpileTscOutput(packageDir, tsconfigFile, outRoot, overlay) {
  const requireFromPackage = createRequire(
    path.join(packageDir, 'package.json'),
  )
  const ts = (
    await import(pathToFileURL(requireFromPackage.resolve('typescript')).href)
  ).default
  const configPath = path.resolve(packageDir, tsconfigFile)
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(/** @type {any} */ diagnostic) {
      throw new Error(
        ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
      )
    },
  })
  if (!parsed?.options.outDir || !parsed.options.rootDir) {
    throw new Error(`${configPath} must set rootDir and outDir`)
  }
  const { outDir, rootDir } = parsed.options
  const distDir = path.join(packageDir, 'dist')
  const target = path.join(outRoot, path.relative(distDir, outDir))
  const files = new Set(parsed.fileNames)
  for (const [file, content] of overlay) {
    if (content === null) {
      files.delete(file)
    } else if (
      file.startsWith(rootDir + path.sep) &&
      /\.[cm]?tsx?$/.test(file)
    ) {
      files.add(file)
    }
  }
  const compilerOptions = {
    ...parsed.options,
    declaration: false,
    declarationMap: false,
    noEmit: false,
  }
  for (const file of files) {
    if (file.endsWith('.d.ts')) {
      continue
    }
    const content = /** @type {string} */ (readWithOverlay(file, overlay))
    const preserveJsx =
      compilerOptions.jsx === ts.JsxEmit.Preserve && /\.[jt]sx$/.test(file)
    const outFile = path
      .join(target, path.relative(rootDir, file))
      .replace(/\.[cm]?[jt]sx?$/, preserveJsx ? '.jsx' : '.js')
    const output = ts.transpileModule(content, {
      compilerOptions,
      fileName: file,
    })
    fs.mkdirSync(path.dirname(outFile), { recursive: true })
    fs.writeFileSync(outFile, output.outputText)
    if (output.sourceMapText) {
      const map = JSON.parse(output.sourceMapText)
      map.sources = [path.relative(path.dirname(outFile), file)]
      map.sourcesContent = [content]
      fs.writeFileSync(`${outFile}.map`, JSON.stringify(map))
    }
  }
}

/**
 * @param {string} cacheDir
 */
function pruneCache(cacheDir) {
  const cutoff = Date.now() - CACHE_GRACE_MS
  const entries = []
  for (const entry of fs.readdirSync(cacheDir, { withFileTypes: true })) {
    const dir = path.join(cacheDir, entry.name)
    // Concurrent runs rename and prune entries while this loop runs.
    const mtimeMs = fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs
    if (mtimeMs === undefined) {
      continue
    }
    if (entry.name.startsWith('.tmp-')) {
      // Left behind by a build that crashed or was killed.
      if (mtimeMs < cutoff) {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    } else if (entry.isDirectory()) {
      entries.push({ dir, mtimeMs })
    }
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const entry of entries.slice(MAX_CACHED_BUILDS_PER_PACKAGE)) {
    if (entry.mtimeMs < cutoff) {
      fs.rmSync(entry.dir, { recursive: true, force: true })
    }
  }
}

/**
 * Builds the ESM output of one workspace package from disk plus `overlay`,
 * like its `build` script but without declarations or CommonJS. Results are
 * cached by input hash under `.work/packages/`. Each build goes to a private
 * temporary directory that is renamed into place when complete, so
 * concurrent runs never see or delete each other's partial output.
 * @param {string} packageDir repo-relative, e.g. `packages/router-core`
 * @param {Overlay} overlay
 * @returns {Promise<{outDir: string, cached: boolean, durationMs: number}>}
 */
export async function buildPackageVariant(packageDir, overlay) {
  const started = performance.now()
  const absoluteDir = path.join(repoRoot, packageDir)
  const cacheDir = path.join(workRoot, 'packages', path.basename(packageDir))
  const hash = packageInputHash(absoluteDir, overlay)
  const outDir = path.join(cacheDir, hash)
  if (fs.existsSync(outDir)) {
    const now = new Date()
    fs.utimesSync(outDir, now, now)
    return { outDir, cached: true, durationMs: performance.now() - started }
  }

  // A sibling of outDir, so relative source map paths stay valid after the rename.
  const tempDir = path.join(
    cacheDir,
    `.tmp-${hash}-${process.pid}-${randomBytes(4).toString('hex')}`,
  )
  try {
    await buildPackageInto(packageDir, absoluteDir, tempDir, overlay)
    try {
      fs.renameSync(tempDir, outDir)
    } catch (error) {
      // Another process finished the same build first; its output is identical.
      if (!fs.existsSync(outDir)) {
        throw error
      }
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
  pruneCache(cacheDir)
  return { outDir, cached: false, durationMs: performance.now() - started }
}

/** @type {Map<string, {vite: any, config: any, plugins: any[], tscProject: string | undefined}>} */
const loadedPackageConfigs = new Map()

/**
 * @param {string} packageDir repo-relative
 * @param {string} absoluteDir
 * @param {string} outDir
 * @param {Overlay} overlay
 */
async function buildPackageInto(packageDir, absoluteDir, outDir, overlay) {
  const previousCwd = process.cwd()
  process.chdir(absoluteDir)
  try {
    let cached = loadedPackageConfigs.get(absoluteDir)
    if (!cached) {
      const requireFromPackage = createRequire(
        path.join(absoluteDir, 'package.json'),
      )
      const vite = await import(
        pathToFileURL(requireFromPackage.resolve('vite')).href
      )
      const configFile = ['vite.config.ts', 'vite.config.mts', 'vite.config.js']
        .map((name) => path.join(absoluteDir, name))
        .find((file) => fs.existsSync(file))
      if (!configFile) {
        throw new Error(`No Vite config found in ${packageDir}`)
      }
      const loaded = await vite.loadConfigFromFile(
        { command: 'build', mode: 'production' },
        configFile,
        absoluteDir,
        'silent',
      )
      const config = loaded.config
      const plugins = (await flattenPlugins(config.plugins || [])).filter(
        (plugin) => !/dts/.test(plugin.name || ''),
      )
      if (!config.build?.lib) {
        throw new Error(`${packageDir} is not built in Vite library mode`)
      }
      const packageJson = JSON.parse(
        fs.readFileSync(path.join(absoluteDir, 'package.json'), 'utf8'),
      )
      const tscProject = /\btsc\s+-p\s+(\S+)/.exec(
        packageJson.scripts?.build || '',
      )?.[1]
      cached = { vite, config, plugins, tscProject }
      loadedPackageConfigs.set(absoluteDir, cached)
    }

    await cached.vite.build({
      ...cached.config,
      configFile: false,
      root: absoluteDir,
      mode: 'production',
      logLevel: 'silent',
      plugins: [overlayPlugin(overlay), ...cached.plugins],
      build: {
        ...cached.config.build,
        outDir,
        emptyOutDir: true,
        lib: { ...cached.config.build.lib, formats: ['es'] },
      },
    })

    if (cached.tscProject) {
      await transpileTscOutput(absoluteDir, cached.tscProject, outDir, overlay)
    }
  } finally {
    process.chdir(previousCwd)
  }
}

/**
 * Builds each package once with its slice of the overlay.
 * @param {Iterable<string>} packageDirs repo-relative
 * @param {Overlay} overlay
 * @param {(message: string) => void} [log]
 * @returns {Promise<Map<string, string>>} repo-relative package dir -> variant output dir
 */
export async function buildPackageVariants(packageDirs, overlay, log) {
  const outDirs = new Map()
  for (const packageDir of [...new Set(packageDirs)].sort()) {
    const prefix = path.join(repoRoot, packageDir) + path.sep
    const slice = new Map(
      [...overlay].filter(([file]) => file.startsWith(prefix)),
    )
    const result = await buildPackageVariant(packageDir, slice)
    log?.(
      `  ${packageDir}: ${result.cached ? 'cached' : `built in ${(result.durationMs / 1000).toFixed(1)}s`}`,
    )
    outDirs.set(packageDir, result.outDir)
  }
  return outDirs
}

/**
 * Diffs package sources against the merge-base of HEAD and `ref`, dropping
 * changes to packages that none of the scenarios depend on.
 * @param {object} options
 * @param {string} options.ref
 * @param {any[]} options.scenarios entries from SCENARIOS
 * @param {string} [options.paths] comma-separated git pathspecs
 * @param {number} [options.unified] diff context lines
 * @param {(message: string) => void} options.log
 */
export function collectVariantChanges({ ref, scenarios, paths, unified, log }) {
  const base = resolveMergeBase(ref)
  const used = scenarioPackageDirs(scenarios)
  const allChanges = collectChanges({ base, paths, unified })
  const changes = allChanges.filter((change) => used.has(change.packageDir))
  const packageDirs = [...new Set(changes.map((change) => change.packageDir))]
  const ignored = [
    ...new Set(
      allChanges
        .filter((change) => !used.has(change.packageDir))
        .map((change) => change.packageDir),
    ),
  ]
  log(`base: ${base.slice(0, 12)} (merge-base of HEAD and ${ref})`)
  log(
    `changed packages: ${packageDirs.length === 0 ? 'none' : packageDirs.map((dir) => `${dir} (${changes.filter((change) => change.packageDir === dir).length} files)`).join(', ')}`,
  )
  if (ignored.length > 0) {
    log(`ignored (not used by the scenarios): ${ignored.join(', ')}`)
  }
  return { base, changes, packageDirs }
}

/** @param {Parameters<typeof collectVariantChanges>[0]} options */
export async function buildWorkingTreeVariants(options) {
  const tree = collectVariantChanges(options)
  options.log('working tree packages:')
  const currentDirs = await buildPackageVariants(
    tree.packageDirs,
    currentOverlay(tree.changes),
    options.log,
  )
  return { ...tree, currentDirs }
}

const PACKAGE_DIST = new RegExp(
  `^${repoRoot.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}packages/[^/]+/dist/`,
)

/**
 * Evaluates a package.json `sideEffects` field for files of that package, the
 * way bundlers do: globs without a slash match at any depth.
 * @param {unknown} sideEffects
 * @param {string} packageDir absolute
 * @returns {(file: string) => boolean}
 */
export function sideEffectsMatcher(sideEffects, packageDir) {
  if (typeof sideEffects === 'boolean') {
    return () => sideEffects
  }
  if (Array.isArray(sideEffects)) {
    const globs = sideEffects.map((/** @type {string} */ glob) =>
      glob.includes('/') ? glob.replace(/^\.\//, '') : `**/${glob}`,
    )
    return (file) => {
      const relative = path.relative(packageDir, file).split(path.sep).join('/')
      return globs.some((glob) => path.matchesGlob(relative, glob))
    }
  }
  return () => true
}

const RELATIVE_IMPORT_SUFFIXES = ['', '.js', '.mjs', '.jsx', '/index.js']

/**
 * Redirects workspace package `dist/` files to variant builds. With
 * `sourcemaps`, loads each package file with its `.map` so the scenario map
 * points at package `src/` files.
 *
 * Variant files live under `.work/`, whose nearest package.json is not the
 * package's own, so every redirected module gets `moduleSideEffects` from the
 * owning package's `sideEffects` explicitly. Files that exist only in the
 * variant (new source files) cannot be resolved at their `dist/` location and
 * are resolved inside the variant output instead.
 * @param {Map<string, string>} packageOutDirs repo-relative package dir -> variant output dir
 * @param {{sourcemaps?: boolean}} [options]
 */
export function variantPlugin(packageOutDirs, { sourcemaps = false } = {}) {
  const roots = [...packageOutDirs].map(([packageDir, outDir]) => {
    const absoluteDir = path.join(repoRoot, packageDir)
    const { sideEffects } = JSON.parse(
      fs.readFileSync(path.join(absoluteDir, 'package.json'), 'utf8'),
    )
    return {
      dist: path.join(absoluteDir, 'dist') + path.sep,
      out: outDir + path.sep,
      hasSideEffects: sideEffectsMatcher(sideEffects, absoluteDir),
    }
  })

  /**
   * @param {string} id
   * @returns {{id: string, moduleSideEffects: boolean} | undefined}
   */
  function toVariant(id) {
    for (const root of roots) {
      if (id.startsWith(root.dist)) {
        const candidate = root.out + id.slice(root.dist.length)
        return fs.existsSync(candidate)
          ? { id: candidate, moduleSideEffects: root.hasSideEffects(id) }
          : undefined
      }
    }
    return undefined
  }

  /**
   * Resolves a relative import of a file that exists only in a variant.
   * @param {string} source
   * @param {string} originalImporter importer mapped back to `dist/`
   */
  function resolveVariantOnly(source, originalImporter) {
    const target = path.resolve(path.dirname(originalImporter), source)
    for (const suffix of RELATIVE_IMPORT_SUFFIXES) {
      const variant = toVariant(target + suffix)
      if (variant && fs.statSync(variant.id).isFile()) {
        return variant
      }
    }
    return undefined
  }

  /** @param {string} id */
  function toOriginal(id) {
    for (const root of roots) {
      if (id.startsWith(root.out)) {
        return root.dist + id.slice(root.out.length)
      }
    }
    return id
  }

  /** @type {any} */
  const plugin = {
    name: 'bundle-size-variant',
    enforce: /** @type {const} */ ('pre'),
    /** @param {string} id */
    load(id) {
      if (!sourcemaps || id.includes('?') || !/\.[cm]?jsx?$/.test(id)) {
        return null
      }
      if (!PACKAGE_DIST.test(id) && !id.startsWith(workRoot + path.sep)) {
        return null
      }
      const mapPath = `${id}.map`
      if (!fs.existsSync(mapPath)) {
        return null
      }
      const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
      const mapDir = path.dirname(mapPath)
      map.sources = map.sources.map((/** @type {string} */ source) =>
        path.resolve(mapDir, map.sourceRoot || '', source),
      )
      delete map.sourceRoot
      return { code: fs.readFileSync(id, 'utf8'), map }
    },
  }

  if (roots.length > 0) {
    /**
     * @this {any}
     * @param {string} source
     * @param {string | undefined} importer
     * @param {any} options
     */
    plugin.resolveId = async function resolveId(source, importer, options) {
      if (source.startsWith('\0')) {
        return null
      }
      // Resolve imports of variant files from the original location so bare
      // specifiers see the package's own node_modules.
      const originalImporter = importer && toOriginal(importer)
      const resolved = await this.resolve(source, originalImporter, {
        ...options,
        skipSelf: true,
      })
      if (resolved && (resolved.external || typeof resolved.id !== 'string')) {
        return resolved
      }
      const [file, query] = resolved ? resolved.id.split('?') : []
      // A shared `dist/` file that the variant lacks is stale, for example
      // after a `.tsx` source became `.ts`, so retry relative imports there.
      const variant =
        (file && toVariant(file)) ||
        (originalImporter && source.startsWith('.')
          ? resolveVariantOnly(source, originalImporter)
          : undefined)
      if (!variant) {
        return resolved
      }
      return {
        ...resolved,
        id: query === undefined ? variant.id : `${variant.id}?${query}`,
        moduleSideEffects: variant.moduleSideEffects,
      }
    }
  }

  return plugin
}

/**
 * Whether two `packageOutDirs` maps give the exact same variant overrides for
 * every workspace package that `scenario` depends on.
 * @param {any} scenario
 * @param {Map<string, string>} a
 * @param {Map<string, string>} b
 */
export function sameScenarioPackageDirs(scenario, a, b) {
  for (const dir of scenarioPackageDirs([scenario])) {
    if (a.get(dir) !== b.get(dir)) {
      return false
    }
  }
  return true
}

/**
 * Lists files under `dir` excluding `node_modules` and `dist`.
 * @param {string} dir
 */
function listScenarioFiles(dir) {
  /** @type {string[]} */
  const files = []
  /** @param {string} current */
  function visit(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') {
        continue
      }
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        visit(full)
      } else if (entry.isFile()) {
        files.push(full)
      }
    }
  }
  visit(dir)
  return files.sort()
}

/**
 * Hashes every input that affects a scenario build: toolchain, scenario
 * fixture files, variant package output hashes, and unchanged dependency
 * `dist/` stats (so `nx build` invalidates cached scenarios immediately).
 * @param {any} scenario
 * @param {string} root
 * @param {Map<string, string>} packageOutDirs
 * @param {boolean} sourcemaps
 */
function scenarioInputHash(scenario, root, packageOutDirs, sourcemaps) {
  const hash = createHash('sha256')
    .update(CACHE_VERSION)
    .update(readToolchainHash())
    // Cached results include compressed sizes from Node's zlib and brotli.
    .update(`\0${process.versions.zlib}\0${process.versions.brotli}`)
    .update(`\0${scenario.id}\0${sourcemaps ? '1' : '0'}`)

  for (const file of listScenarioFiles(root)) {
    hash.update(`\0s:${path.relative(root, file)}\0`)
    hash.update(fs.readFileSync(file))
  }

  for (const pkgDir of [...scenarioCachePackageDirs(scenario)].sort()) {
    const variantDir = packageOutDirs.get(pkgDir)
    if (variantDir) {
      hash.update(`\0v:${pkgDir}=${path.basename(variantDir)}`)
      continue
    }
    const absolutePkg = path.join(repoRoot, pkgDir)
    hash.update(`\0d:${pkgDir}\0`)
    const pkgJson = path.join(absolutePkg, 'package.json')
    if (fs.existsSync(pkgJson)) {
      hash.update(fs.readFileSync(pkgJson))
    }
    const distDir = path.join(absolutePkg, 'dist')
    for (const file of listFiles(distDir).sort()) {
      const stat = fs.statSync(file)
      hash.update(
        `\0${path.relative(distDir, file)}:${stat.size}:${Math.trunc(stat.mtimeMs)}`,
      )
    }
  }
  return hash.digest('hex').slice(0, 16)
}

/** @param {number} pid */
function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM'
  }
}

/** @type {string | undefined} */
let processDistRoot

/**
 * This process's scenario output root, `.work/dist/run-<pid>/`. It is deleted
 * on exit, and roots of processes that no longer run are deleted on first use.
 */
function scenarioDistRoot() {
  if (processDistRoot) {
    return processDistRoot
  }
  const distRoot = path.join(workRoot, 'dist')
  if (fs.existsSync(distRoot)) {
    for (const entry of fs.readdirSync(distRoot)) {
      const pid = /^run-(\d+)$/.exec(entry)?.[1]
      if (!pid || !isAlive(Number(pid))) {
        fs.rmSync(path.join(distRoot, entry), { recursive: true, force: true })
      }
    }
  }
  const dir = path.join(distRoot, `run-${process.pid}`)
  processDistRoot = dir
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true })
  process.once('exit', cleanup)
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.once(signal, () => {
      cleanup()
      process.exit(signal === 'SIGINT' ? 130 : 143)
    })
  }
  return dir
}

/**
 * Builds and measures one scenario against package variants. Standalone
 * router scenarios build in memory (`write: false`), and their results (and
 * sourcemaps when requested) are cached under `.work/scenarios/` by input
 * hash. TanStack Start scenarios always build to disk.
 * @param {object} options
 * @param {any} options.scenario entry from SCENARIOS
 * @param {Map<string, string>} options.packageOutDirs
 * @param {string} options.label output directory name under this process's
 *   scenario output root
 * @param {boolean} [options.sourcemaps]
 * @param {boolean} [options.brotli] compute brotli sizes (default true; pass
 *   false for tools that only read gzip/raw bytes)
 */
export async function measureScenarioVariant({
  scenario,
  packageOutDirs,
  label,
  sourcemaps = false,
  brotli = true,
}) {
  const root = path.join(
    repoRoot,
    'benchmarks/bundle-size/scenarios',
    scenario.dir,
  )
  const started = performance.now()
  const cacheDir = path.join(
    workRoot,
    'scenarios',
    scenario.outDir || scenario.dir,
  )
  const plugins =
    packageOutDirs.size > 0 || sourcemaps
      ? [variantPlugin(packageOutDirs, { sourcemaps })]
      : []

  if (scenario.packageName.endsWith('-start')) {
    // Multi-environment Start builds write to disk because their plugins read
    // emitted client assets during the SSR pass.
    const outDir = path.join(
      scenarioDistRoot(),
      label,
      scenario.outDir || scenario.dir,
    )
    await buildScenario({
      root,
      outDir,
      scenario,
      sourcemap: sourcemaps,
      plugins,
    })
    const bundle = await resolveBundleFiles({ outDir, scenario })
    const { sizes, initialSizes } = measureFileSizes(
      bundle.manifestOutDir,
      bundle.jsFiles,
      bundle.initialJsFiles,
      undefined,
      { brotli },
    )
    const result = {
      id: scenario.id,
      jsFiles: bundle.jsFiles,
      initialJsFiles: bundle.initialJsFiles,
      files: sizes.files.map((/** @type {{file: string}} */ file) => ({
        ...file,
        initial: bundle.initialJsFiles.includes(file.file),
      })),
      rawBytes: sizes.rawBytes,
      gzipBytes: sizes.gzipBytes,
      brotliBytes: sizes.brotliBytes,
      initialRawBytes: initialSizes.rawBytes,
      initialGzipBytes: initialSizes.gzipBytes,
      initialBrotliBytes: initialSizes.brotliBytes,
    }
    return {
      ...result,
      manifestOutDir: bundle.manifestOutDir,
      cached: false,
      durationMs: performance.now() - started,
    }
  }

  const hash = scenarioInputHash(scenario, root, packageOutDirs, sourcemaps)
  const cachedOutDir = path.join(cacheDir, hash)
  const resultFile = path.join(cachedOutDir, 'result.json')

  if (fs.existsSync(resultFile)) {
    const cached = JSON.parse(fs.readFileSync(resultFile, 'utf8'))
    if (!brotli || cached.hasBrotli) {
      const now = new Date()
      fs.utimesSync(cachedOutDir, now, now)
      return {
        ...cached.result,
        manifestOutDir: cachedOutDir,
        cached: true,
        durationMs: performance.now() - started,
      }
    }
  }

  const output = await buildScenario({
    root,
    outDir: cachedOutDir,
    scenario,
    sourcemap: sourcemaps,
    plugins,
    write: false,
  })
  const items = Array.isArray(output)
    ? output.flatMap((entry) => entry.output)
    : output?.output || []
  const manifestAsset = items.find(
    (/** @type {any} */ item) =>
      item.type === 'asset' && item.fileName === '.vite/manifest.json',
  )
  if (!manifestAsset) {
    throw new Error(`No Vite manifest asset found for scenario: ${scenario.id}`)
  }
  const manifestText =
    typeof manifestAsset.source === 'string'
      ? manifestAsset.source
      : Buffer.from(manifestAsset.source).toString('utf8')
  const bundle = resolveManifestBundleFiles(
    JSON.parse(manifestText),
    scenario.id,
  )

  /** @type {Map<string, Buffer>} */
  const buffers = new Map()
  /** @type {Map<string, {code: string, map: any}>} */
  const inMemoryChunks = new Map()
  for (const item of items) {
    if (item.type === 'chunk') {
      buffers.set(item.fileName, Buffer.from(item.code))
      if (sourcemaps && item.map) {
        inMemoryChunks.set(item.fileName, { code: item.code, map: item.map })
      }
    }
  }

  const { sizes, initialSizes } = await measureBuffers(
    buffers,
    bundle.jsFiles,
    bundle.initialJsFiles,
    { brotli },
  )
  const result = {
    id: scenario.id,
    jsFiles: bundle.jsFiles,
    initialJsFiles: bundle.initialJsFiles,
    files: sizes.files.map((/** @type {{file: string}} */ file) => ({
      ...file,
      initial: bundle.initialJsFiles.includes(file.file),
    })),
    rawBytes: sizes.rawBytes,
    gzipBytes: sizes.gzipBytes,
    brotliBytes: sizes.brotliBytes,
    initialRawBytes: initialSizes.rawBytes,
    initialGzipBytes: initialSizes.gzipBytes,
    initialBrotliBytes: initialSizes.brotliBytes,
  }

  fs.mkdirSync(cacheDir, { recursive: true })
  const tempDir = path.join(
    cacheDir,
    `.tmp-${hash}-${process.pid}-${randomBytes(4).toString('hex')}`,
  )
  try {
    fs.mkdirSync(tempDir, { recursive: true })
    fs.writeFileSync(
      path.join(tempDir, 'result.json'),
      JSON.stringify({ hasBrotli: brotli, result }),
    )
    if (sourcemaps) {
      for (const file of bundle.jsFiles) {
        const entry = inMemoryChunks.get(file)
        if (!entry) {
          continue
        }
        const dest = path.join(tempDir, file)
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        fs.writeFileSync(dest, /** @type {Buffer} */ (buffers.get(file)))
        fs.writeFileSync(`${dest}.map`, JSON.stringify(entry.map))
      }
    }
    if (fs.existsSync(cachedOutDir)) {
      // Upgrading an existing entry (e.g. adding brotli) atomically replaces
      // result.json, so concurrent readers never see a partial file.
      fs.renameSync(
        path.join(tempDir, 'result.json'),
        path.join(cachedOutDir, 'result.json'),
      )
    } else {
      try {
        fs.renameSync(tempDir, cachedOutDir)
      } catch (error) {
        if (!fs.existsSync(cachedOutDir)) {
          throw error
        }
      }
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
  pruneCache(cacheDir)

  return {
    ...result,
    manifestOutDir: cachedOutDir,
    inMemoryChunks: sourcemaps ? inMemoryChunks : undefined,
    cached: false,
    durationMs: performance.now() - started,
  }
}
