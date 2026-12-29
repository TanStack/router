import { createHash, hash as digest } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { repoRoot } from './git-diff.mjs'

export const workRoot = path.join(repoRoot, 'benchmarks/bundle-size/.work')
// Bump when the variant build or cache layout changes so cached builds are rebuilt.
export const CACHE_VERSION = '6'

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
      for (const name of Object.keys(entry.json[field] || {})) {
        // The plugin targets the scenario's adapter. React scenarios already
        // include it directly; its optional peer isn't used by Solid or Vue.
        if (
          field === 'peerDependencies' &&
          entry.json.name === '@tanstack/router-plugin' &&
          name === '@tanstack/react-router' &&
          entry.json.peerDependenciesMeta?.[name]?.optional
        ) {
          continue
        }
        pending.push(name)
      }
    }
  }
  return dirs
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

// Reuse file digests across hunks in one process only. A new command always
// reads the bytes, even if a checkout or cache restore preserved timestamps.
/** @type {Map<string, {ino: bigint, ctimeNs: bigint, mtimeNs: bigint, hash: Buffer}>} */
const fileHashes = new Map()

/** @param {string} file */
function fileHash(file) {
  const { ino, ctimeNs, mtimeNs } = fs.statSync(file, { bigint: true })
  const cached = fileHashes.get(file)
  if (
    cached &&
    cached.ino === ino &&
    cached.ctimeNs === ctimeNs &&
    cached.mtimeNs === mtimeNs
  ) {
    return cached.hash
  }
  const hash = digest('sha256', fs.readFileSync(file), 'buffer')
  fileHashes.set(file, { ino, ctimeNs, mtimeNs, hash })
  return hash
}

/** The lockfile pins Vite, tsdown, Rolldown and TypeScript. */
export function readToolchainHash() {
  const hash = createHash('sha256').update(process.version)
  for (const file of [
    'pnpm-lock.yaml',
    'tsconfig.json',
    'scripts/tsdown-config.js',
    'benchmarks/bundle-size/tsconfig.json',
  ]) {
    hash.update(fileHash(path.join(repoRoot, file)))
  }
  return hash.digest()
}

/**
 * Hashes everything that can change a package build: the toolchain
 * (`pnpm-lock.yaml`, the root `tsconfig.json` and the shared tsdown config), top-level config files,
 * `src/`, and the overlay.
 * @param {string} packageDir absolute
 * @param {Map<string, string | null>} [overlay]
 */
export function packageInputHash(packageDir, overlay = new Map()) {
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
    const content = overlay.get(file)
    hash.update(`\0${path.relative(packageDir, file)}\0`)
    if (content === undefined) {
      hash.update(fileHash(file))
    } else {
      hash.update(
        content === null ? '\0deleted' : digest('sha256', content, 'buffer'),
      )
    }
  }
  return hash.digest('hex').slice(0, 16)
}

/** @param {string} packageDir absolute */
function distHash(packageDir) {
  const dist = path.join(packageDir, 'dist')
  const files = listFiles(dist).sort()
  if (!files.length) {
    return undefined
  }
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(`\0${path.relative(dist, file)}\0`)
    hash.update(fileHash(file))
  }
  return hash.digest('hex')
}

/** @param {string} dir */
function stampPath(dir) {
  return path.join(workRoot, 'builds', path.basename(dir))
}

/**
 * Only a successful package build can establish which inputs produced dist.
 * @param {string[]} projects
 * @param {() => void} build
 */
export function recordPackageBuilds(projects, build) {
  const dirs = scenarioPackageDirs(
    projects.map((packageName) => ({ packageName })),
  )
  /** @type {Map<string, string>} */
  const inputs = new Map()
  for (const dir of dirs) {
    const absolute = path.join(repoRoot, dir)
    inputs.set(absolute, packageInputHash(absolute))
  }
  build()
  fs.mkdirSync(path.join(workRoot, 'builds'), { recursive: true })
  for (const [dir, input] of inputs) {
    const output = distHash(dir)
    if (output && input === packageInputHash(dir)) {
      fs.writeFileSync(stampPath(dir), `${input}:${output}`)
    }
  }
}

// Base, current and every hunk must use the same shared builds even if a
// concurrent run successfully rebuilds a package and replaces its stamp.
/** @type {Map<string, string>} */
const verifiedBuilds = new Map()

/**
 * @param {string} dir repo-relative
 * @param {string} scenarioId
 */
export function verifiedPackageHash(dir, scenarioId) {
  const absolute = path.join(repoRoot, dir)
  let expected = verifiedBuilds.get(dir)
  if (!expected && fs.existsSync(stampPath(dir))) {
    expected = fs.readFileSync(stampPath(dir), 'utf8')
  }
  if (expected) {
    const output = distHash(absolute)
    if (output && `${packageInputHash(absolute)}:${output}` === expected) {
      verifiedBuilds.set(dir, expected)
      return expected
    }
  }
  throw new Error(
    `Stale or unverified ${dir}/dist. Run pnpm benchmark:bundle-size:run --scenario ${scenarioId} to rebuild the packages.`,
  )
}
