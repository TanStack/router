import fs from 'node:fs'
import path from 'node:path'
import { archiveRevision, resolveCommit } from '../../revision.ts'
import {
  UsageError,
  cacheDir,
  exec,
  git,
  log,
  onCleanup,
  repoRoot,
  sha256,
  toolchainKey,
} from './util.ts'

/** Router packages a variant provides, in build (topological) order. */
export const PACKAGES = [
  'history',
  'router-utils',
  'virtual-file-routes',
  'router-core',
  'react-router',
  'router-generator',
  'router-plugin',
]

export interface Variant {
  label: 'baseline' | 'candidate'
  spec: string
  /** Directory-safe id, unique per router root. */
  id: string
  /** Directory containing built `packages/<name>/dist`. */
  root: string
  description: string
  /** The live checkout: fetch invariants are enforced, not just reported. */
  worktree: boolean
}

function describeCommit(sha: string) {
  return git(['show', '-s', '--format=%h %cs %s', sha])
}

export async function buildWorktreePackages() {
  log('Building router packages in this checkout (Nx)…')
  await exec(
    path.join(repoRoot, 'node_modules/.bin/nx'),
    [
      'run-many',
      '-p',
      '@tanstack/react-router,@tanstack/router-plugin',
      '-t',
      'build',
      '--skipRemoteCache',
      '--outputStyle=static',
    ],
    {
      cwd: repoRoot,
      env: { NX_NO_CLOUD: 'true', NX_DAEMON: 'false', NX_TUI: 'false' },
    },
  )
  stampWorktreeBuild()
}

function filesIn(dir: string) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
}

/** A package's sources and what builds them. */
function buildInputs(name: string) {
  const dir = path.join(repoRoot, 'packages', name)
  return [
    ...filesIn(path.join(dir, 'src')),
    ...fs
      .readdirSync(dir)
      .filter((file) => /^(tsdown|tsconfig)\b/.test(file))
      .map((file) => path.join(dir, file)),
    path.join(repoRoot, 'scripts/tsdown-config.js'),
    path.join(repoRoot, 'tsconfig.json'),
  ]
}

function inputHash(name: string) {
  return sha256(
    buildInputs(name)
      .map(
        (file) =>
          `${path.relative(repoRoot, file)}\0${sha256(fs.readFileSync(file))}`,
      )
      .join('\n'),
  )
}

function newestMtime(files: Array<string>) {
  return Math.max(0, ...files.map((file) => fs.statSync(file).mtimeMs))
}

const buildStamp = path.join(cacheDir, 'worktree-build.json')

const distOf = (name: string) => path.join(repoRoot, 'packages', name, 'dist')

/** Records the inputs each worktree package's current dist was built from. */
function stampWorktreeBuild() {
  fs.mkdirSync(cacheDir, { recursive: true })
  fs.writeFileSync(
    buildStamp,
    JSON.stringify(
      Object.fromEntries(
        PACKAGES.map((name) => [
          name,
          { dist: newestMtime(filesIn(distOf(name))), inputs: inputHash(name) },
        ]),
      ),
    ),
  )
}

function readBuildStamp(): Record<string, { dist: number; inputs: string }> {
  try {
    return JSON.parse(fs.readFileSync(buildStamp, 'utf8'))
  } catch {
    return {}
  }
}

/**
 * With `--no-build`, the worktree's dist must come from its current sources
 * and build setup; otherwise a run would silently measure an old build (for
 * example one made before a patch was reverted). A dist unchanged since the
 * harness last built it is checked by input hash; any other build by
 * modification time.
 */
function assertWorktreeBuildFresh() {
  const stamp = readBuildStamp()
  const stale = PACKAGES.filter((name) => {
    const dist = fs.existsSync(distOf(name))
      ? newestMtime(filesIn(distOf(name)))
      : 0
    if (!dist) {
      return true
    }
    if (stamp[name]?.dist === dist) {
      return stamp[name].inputs !== inputHash(name)
    }
    return newestMtime(buildInputs(name)) > dist
  })
  if (stale.length) {
    throw new UsageError(
      `--no-build: the built packages do not match their sources or build config (${stale.join(', ')}). Drop --no-build to rebuild them.`,
    )
  }
}

function mergeBase() {
  for (const ref of ['origin/main', 'upstream/main', 'main']) {
    try {
      git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])
    } catch {
      continue
    }
    return { ref, sha: git(['merge-base', 'HEAD', ref]) }
  }
  throw new UsageError(
    'No origin/main, upstream/main or main ref found; pass --baseline <ref>',
  )
}

/**
 * Package-local node_modules in this pnpm workspace contain only relative
 * symlinks. Copied verbatim next to a tree's packages, with the tree's root
 * node_modules linked to this checkout's, workspace siblings resolve inside
 * the tree and third-party packages resolve to the installed versions.
 */
function overlayNodeModules(root: string, packages: Array<string>) {
  fs.symlinkSync(
    path.join(repoRoot, 'node_modules'),
    path.join(root, 'node_modules'),
  )
  for (const name of packages) {
    fs.cpSync(
      path.join(repoRoot, 'packages', name, 'node_modules'),
      path.join(root, 'packages', name, 'node_modules'),
      {
        recursive: true,
        verbatimSymlinks: true,
        filter: (source) => !/[\\/]\.(vite[^\\/]*|cache)$/.test(source),
      },
    )
  }
}

function readPackageJson(file: string) {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as {
    scripts?: Record<string, string>
    dependencies?: Record<string, string>
  }
}

async function ensureTree(sha: string) {
  const dir = path.join(
    cacheDir,
    'trees',
    `${sha.slice(0, 12)}-${toolchainKey()}`,
  )
  if (fs.existsSync(dir)) {
    return dir
  }
  log(`Building router packages for ${sha.slice(0, 12)} (cached afterwards)…`)
  const temp = `${dir}.tmp-${process.pid}`
  fs.rmSync(temp, { recursive: true, force: true })
  fs.mkdirSync(temp, { recursive: true })
  onCleanup(() => fs.rmSync(temp, { recursive: true, force: true }))
  archiveRevision(
    repoRoot,
    sha,
    ['tsconfig.json', 'scripts', ...PACKAGES.map((name) => `packages/${name}`)],
    temp,
  )
  overlayNodeModules(temp, PACKAGES)
  for (const name of PACKAGES) {
    const ref = readPackageJson(
      path.join(temp, 'packages', name, 'package.json'),
    )
    if (ref.scripts?.build !== 'tsdown') {
      throw new Error(
        `packages/${name} at ${sha.slice(0, 12)} is not built with "tsdown"; use --baseline path:<installed checkout>`,
      )
    }
    const installed = readPackageJson(
      path.join(repoRoot, 'packages', name, 'package.json'),
    )
    if (
      JSON.stringify(ref.dependencies) !==
      JSON.stringify(installed.dependencies)
    ) {
      log(
        `Warning: packages/${name} dependencies differ at ${sha.slice(0, 12)}; the tree uses this checkout's installed versions`,
      )
    }
  }
  for (const name of PACKAGES) {
    const cwd = path.join(temp, 'packages', name)
    await exec(
      path.join(repoRoot, 'node_modules/.bin/tsdown'),
      ['--logLevel', 'warn'],
      { cwd, env: { NODE_ENV: 'production' } },
    )
  }
  try {
    fs.renameSync(temp, dir)
  } catch (error) {
    // A concurrent manual/serve/run built the same tree first.
    if (!fs.existsSync(dir)) {
      throw error
    }
    fs.rmSync(temp, { recursive: true, force: true })
  }
  return dir
}

function checkPin(root: string, name: string) {
  const meta = JSON.parse(
    fs.readFileSync(path.join(root, 'pin.json'), 'utf8'),
  ) as { toolchain: string; sha: string; created: string }
  if (meta.toolchain !== toolchainKey()) {
    log(
      `Warning: pin "${name}" was created with a different lockfile or Node major`,
    )
  }
  for (const pkg of PACKAGES) {
    const modules = path.join(root, 'packages', pkg, 'node_modules')
    const entries = fs
      .readdirSync(modules)
      .flatMap((entry) =>
        entry.startsWith('@')
          ? fs
              .readdirSync(path.join(modules, entry))
              .map((sub) => `${entry}/${sub}`)
          : entry.startsWith('.')
            ? []
            : [entry],
      )
    for (const entry of entries) {
      if (!fs.existsSync(path.join(modules, entry))) {
        throw new Error(
          `Pin "${name}" has a dangling dependency link (${pkg} → ${entry}); re-create it with \`pin ${name}\``,
        )
      }
    }
  }
  return meta
}

export async function resolveVariant(
  spec: string,
  label: Variant['label'],
  options: { build: boolean },
): Promise<Variant> {
  if (spec === 'worktree') {
    if (options.build) {
      await buildWorktreePackages()
    } else {
      assertWorktreeBuildFresh()
    }
    const changed = git(['status', '--porcelain', '--', 'packages'])
      .split('\n')
      .filter(Boolean).length
    return {
      label,
      spec,
      id: 'worktree',
      root: repoRoot,
      description: `worktree (HEAD ${describeCommit('HEAD')}${changed ? `, ${changed} changed files under packages/` : ''})`,
      worktree: true,
    }
  }
  if (spec.startsWith('pinned:')) {
    const name = spec.slice('pinned:'.length)
    assertPinName(name)
    const root = path.join(cacheDir, 'pins', name)
    if (!fs.existsSync(root)) {
      throw new UsageError(
        `No pin named "${name}"; create it with \`pin ${name}\``,
      )
    }
    const meta = checkPin(root, name)
    return {
      label,
      spec,
      id: `pin-${name}`,
      root,
      description: `${spec} (from ${describeCommit(meta.sha)}, pinned ${meta.created})`,
      worktree: false,
    }
  }
  if (spec.startsWith('path:')) {
    const root = path.resolve(spec.slice('path:'.length))
    if (
      !fs.existsSync(path.join(root, 'packages/router-plugin/dist/esm/vite.js'))
    ) {
      throw new UsageError(`${root} has no built router packages`)
    }
    return {
      label,
      spec,
      id: `path-${sha256(root).slice(0, 8)}`,
      root,
      description: `${spec}`,
      worktree: false,
    }
  }
  let sha: string
  let description: string
  if (spec === 'merge-base') {
    const base = mergeBase()
    sha = base.sha
    description = `merge-base with ${base.ref}: ${describeCommit(sha)}`
  } else {
    try {
      sha = resolveCommit(repoRoot, spec)
    } catch {
      throw new UsageError(`Unknown git ref: ${spec}`)
    }
    description = `${spec}: ${describeCommit(sha)}`
  }
  return {
    label,
    spec,
    id: `ref-${sha.slice(0, 12)}`,
    root: await ensureTree(sha),
    description,
    worktree: false,
  }
}

/** A pin name is one directory under the pins directory, never `.` or `..`. */
export function assertPinName(name: string) {
  if (!/^[A-Za-z0-9][\w.-]*$/.test(name)) {
    throw new UsageError(
      'Pin names start with a letter or digit and may contain letters, digits, ".", "_" and "-"',
    )
  }
}

/** Snapshots this checkout's built router packages for later `pinned:<name>` comparisons. */
export async function pin(name: string, options: { build: boolean }) {
  assertPinName(name)
  if (options.build) {
    await buildWorktreePackages()
  } else {
    assertWorktreeBuildFresh()
  }
  const dir = path.join(cacheDir, 'pins', name)
  const temp = `${dir}.tmp-${process.pid}`
  fs.rmSync(temp, { recursive: true, force: true })
  onCleanup(() => fs.rmSync(temp, { recursive: true, force: true }))
  for (const pkg of PACKAGES) {
    for (const entry of ['package.json', 'dist']) {
      fs.cpSync(
        path.join(repoRoot, 'packages', pkg, entry),
        path.join(temp, 'packages', pkg, entry),
        { recursive: true },
      )
    }
  }
  overlayNodeModules(temp, PACKAGES)
  const sha = git(['rev-parse', 'HEAD'])
  fs.writeFileSync(
    path.join(temp, 'pin.json'),
    JSON.stringify(
      {
        created: new Date().toISOString(),
        sha,
        diff: sha256(git(['diff', 'HEAD', '--', 'packages'])),
        toolchain: toolchainKey(),
      },
      null,
      2,
    ),
  )
  fs.rmSync(dir, { recursive: true, force: true })
  fs.renameSync(temp, dir)
  log(`Pinned this checkout's router packages as "${name}" (${dir})`)
}

export function listCache() {
  const list = (dir: string) =>
    fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((entry) => !entry.includes('.tmp-'))
      : []
  return {
    pins: list(path.join(cacheDir, 'pins')),
    trees: list(path.join(cacheDir, 'trees')),
  }
}

export function cleanCache(options: { pins: boolean }) {
  for (const entry of ['trees', 'builds', ...(options.pins ? ['pins'] : [])]) {
    fs.rmSync(path.join(cacheDir, entry), { recursive: true, force: true })
  }
}
