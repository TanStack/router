import { createHash, hash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

type Edges<T> = {
  dependencies?: Record<string, T>
  devDependencies?: Record<string, T>
  optionalDependencies?: Record<string, T>
}

export interface Lock {
  lockfileVersion: string
  importers: Record<
    string,
    Edges<{ version: string; specifier: string }> & {
      packageManagerDependencies?: {
        pnpm?: { specifier: string; version: string }
      }
    }
  >
  snapshots: Record<string, Edges<string>>
  packages: Record<string, { resolution: { integrity?: string } }>
  catalogs?: Record<string, Record<string, { specifier: string }>>
  overrides?: Record<string, string>
}

export function readPackage(dir: string) {
  return JSON.parse(
    fs.readFileSync(join(dir, 'package.json'), 'utf8'),
  ) as Edges<string> & {
    name: string
    version: string
    packageManager?: string
    scripts?: { build?: string }
    peerDependencies?: Record<string, string>
  }
}

function mismatch(detail: string): never {
  throw new Error(
    `Incompatible CPU benchmark dependencies: ${detail}. Use a matching frozen pnpm install before preparing revisions.`,
  )
}

function yaml() {
  // Use the lockfile reader's YAML parser shipped with this workspace's Nx.
  try {
    const nx = createRequire(import.meta.resolve('nx/package.json'))
    return nx('@zkochan/js-yaml')
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ERR_MODULE_NOT_FOUND' ||
        error.code === 'MODULE_NOT_FOUND')
    ) {
      throw new Error(
        "Cannot read pnpm locks: run the tool from a checkout with Nx's YAML reader installed.",
        { cause: error },
      )
    }
    throw error
  }
}

export function readLockDocuments(file: string): Array<Lock> {
  return yaml().loadAll(fs.readFileSync(file, 'utf8'))
}

export function snapshotId(lock: Lock, name: string, ref: string) {
  return lock.snapshots[ref] ? ref : `${name}@${ref}`
}

function readLock(file: string, manager?: string): Lock {
  const docs = readLockDocuments(file)
  // pnpm 12's wanted lock starts with a separate package-manager document.
  if (
    manager &&
    `pnpm@${docs[0]?.importers?.['.']?.packageManagerDependencies?.pnpm?.version}` !==
      manager
  ) {
    mismatch(`expected ${manager} in ${file}`)
  }
  const lock = docs.at(-1)
  if (!lock?.importers || !lock.snapshots || !lock.packages) {
    mismatch(`missing workspace lock in ${file}`)
  }
  return lock
}

function checkWorkspace(root: string, lock: Lock) {
  const file = join(root, 'pnpm-workspace.yaml')
  const workspace: {
    catalog?: Record<string, string>
    catalogs?: Record<string, Record<string, string>>
    overrides?: Record<string, string>
  } = yaml().load(fs.readFileSync(file, 'utf8'))
  const catalogs: Record<string, Record<string, string>> = {
    default: workspace.catalog ?? {},
    ...workspace.catalogs,
  }
  if (workspace.catalog && workspace.catalogs?.default) {
    mismatch(`${file}: conflicting default catalogs`)
  }
  for (const [catalog, entries] of Object.entries(lock.catalogs ?? {})) {
    for (const [name, { specifier }] of Object.entries(entries)) {
      if (catalogs[catalog]?.[name] !== specifier) {
        mismatch(`${file}: stale catalog ${catalog} for ${name}`)
      }
    }
  }
  // pnpm expands catalog references in overrides, not in importer specifiers.
  const overrides = workspace.overrides ?? {}
  for (const selector of new Set([
    ...Object.keys(overrides),
    ...Object.keys(lock.overrides ?? {}),
  ])) {
    let spec = overrides[selector]
    if (spec?.startsWith('catalog:')) {
      const target = selector
        .split('>')
        .at(-1)!
        .replace(/^(.+?)@.*$/, '$1')
      spec = catalogs[spec.slice(8) || 'default']?.[target]
    }
    if (!spec || spec !== lock.overrides?.[selector]) {
      mismatch(`${file}: stale override for ${selector}`)
    }
  }
}

function link(file: string, target: string) {
  fs.mkdirSync(dirname(file), { recursive: true })
  fs.symlinkSync(target, file, 'dir')
}

// Resolve *from* private packages as well as *to* them. A symlink to the
// installed package would let Node, Vite and tsc walk up to pnpm's unverified
// hoists or to the checkout. Clone regular files, then recreate only lock edges.
function copyPackage(
  from: string,
  to: string,
  digest: ReturnType<typeof createHash>,
) {
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = join(from, entry.name)
    const dest = join(to, entry.name)
    if (entry.name === 'node_modules') {
      continue
    }
    digest.update(entry.name).update('\0')
    if (entry.isDirectory()) {
      copyPackage(src, dest, digest)
      digest.update('\0')
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dest, fs.constants.COPYFILE_FICLONE)
      digest.update(hash('sha256', fs.readFileSync(dest)))
    } else {
      mismatch(`unexpected package link or special file ${src}`)
    }
  }
}

export function cpuDependencies(
  repo: string,
  harness: string,
  entries: Array<string>,
  framework?: string,
) {
  const store = join(repo, 'node_modules/.pnpm')
  const metadata = join(repo, 'node_modules/.modules.yaml')
  if (!fs.existsSync(metadata) || !fs.existsSync(join(store, 'lock.yaml'))) {
    mismatch('missing pnpm installation metadata')
  }
  const modules = JSON.parse(fs.readFileSync(metadata, 'utf8'))
  const manager = readPackage(harness).packageManager
  if (
    !manager ||
    modules.packageManager !== manager ||
    modules.nodeLinker !== 'isolated' ||
    modules.pendingBuilds?.length
  ) {
    mismatch(`expected ${manager} with isolated node_modules`)
  }
  const skipped = new Set<string>(modules.skipped)
  const wanted = readLock(join(harness, 'pnpm-lock.yaml'), manager)
  checkWorkspace(harness, wanted)
  const installed = readLock(join(store, 'lock.yaml'))
  const links = new Map<string, string>()
  const visited = new Map<string, string>()
  const edges = new Map<string, string>()
  const projects = new Set<string>()
  const visiting = new Set<string>()

  // Check both the install record and the actual links: a partial install can
  // leave an importer pointing at an older package still present in the store.
  function external(path: string, name: string, ref: string) {
    const id = snapshotId(wanted, name, ref)
    const snapshot = wanted.snapshots[id]
    const base = id.split('(', 1)[0]!
    if (!fs.existsSync(path)) {
      mismatch(`missing ${id} at ${path}`)
    }
    const real = fs.realpathSync.native(path)
    if (visited.get(real) === id) {
      return real
    }
    if (
      !real.startsWith(store + sep) ||
      visited.has(real) ||
      !snapshot ||
      !wanted.packages[base]?.resolution.integrity ||
      !isDeepStrictEqual(snapshot, installed.snapshots[id]) ||
      !isDeepStrictEqual(wanted.packages[base], installed.packages[base])
    ) {
      mismatch(`unverified ${id} at ${path}`)
    }
    const pkg = readPackage(real)
    if (`${pkg.name}@${pkg.version}` !== base) {
      mismatch(
        `${path} resolves to ${pkg.name}@${pkg.version}, expected ${base}`,
      )
    }
    visited.set(real, id)
    const siblings = dirname(pkg.name.startsWith('@') ? dirname(real) : real)
    for (const [dep, version] of Object.entries({
      ...snapshot.dependencies,
      ...snapshot.optionalDependencies,
    })) {
      if (
        snapshot.optionalDependencies?.[dep] &&
        skipped.has(`${dep}@${version}`)
      ) {
        continue
      }
      const nested = join(real, 'node_modules', dep)
      const child = fs.existsSync(nested) ? nested : join(siblings, dep)
      const target = external(child, dep, version)
      if (child !== target) {
        edges.set(child, target)
      }
    }
    return real
  }

  function visit(project: string) {
    if (projects.has(project)) {
      return
    }
    if (visiting.has(project)) {
      mismatch(`cyclic workspace dependency at ${project}`)
    }
    visiting.add(project)
    const importer = wanted.importers[project]
    if (
      !importer ||
      !isDeepStrictEqual(importer, installed.importers[project])
    ) {
      mismatch(`stale or missing importer ${project}`)
    }
    for (const [name, { version }] of Object.entries({
      ...importer.dependencies,
      ...importer.devDependencies,
      ...importer.optionalDependencies,
    })) {
      if (
        project === '.' &&
        ![
          'vite',
          'tsdown',
          '@types/node',
          'typescript',
          '@typescript/native',
        ].includes(name)
      ) {
        continue
      }
      const path = join(project, 'node_modules', name)
      const source = join(repo, path)
      if (version.startsWith('link:')) {
        const target = join(project, version.slice(5))
        if (
          !/^packages\/[\w-]+$/.test(target) ||
          !fs.existsSync(source) ||
          fs.realpathSync(source) !== join(repo, target)
        ) {
          mismatch(`unexpected workspace link ${path} → ${target}`)
        }
        const adapter =
          /^@tanstack\/(react|solid|vue)-(router|router-ssr-query|start)$/.exec(
            name,
          )
        if (
          entries.includes(project) &&
          framework &&
          adapter &&
          adapter[1] !== framework
        ) {
          continue
        }
        visit(target)
        links.set(path, target)
      } else {
        links.set(path, external(source, name, version))
      }
    }
    visiting.delete(project)
    projects.add(project)
  }
  visit('.')
  for (const entry of entries) {
    visit(entry)
  }

  const vendor = (path: string) =>
    join(dirname(harness), 'vendor', relative(store, path))
  return {
    visited,
    packages: [...projects].filter((project) =>
      project.startsWith('packages/'),
    ),
    check(root: string) {
      if (root !== harness) {
        checkWorkspace(root, wanted)
      }
      for (const project of projects) {
        const pkg = readPackage(join(root, project))
        const importer = wanted.importers[project]!
        for (const group of [
          'dependencies',
          'devDependencies',
          'optionalDependencies',
        ] as const) {
          for (const name of Object.keys(importer[group] ?? {})) {
            if (!pkg[group]?.[name] && !pkg.peerDependencies?.[name]) {
              mismatch(`missing ${project} ${name} in package.json`)
            }
          }
          for (const [name, spec] of Object.entries(pkg[group] ?? {})) {
            const expected =
              wanted.overrides?.[`${pkg.name}>${name}`] ??
              wanted.overrides?.[name] ??
              spec
            if (
              importer[group]?.[name]?.specifier !== expected ||
              (expected.startsWith('catalog:') &&
                !wanted.catalogs?.[expected.slice(8) || 'default']?.[name])
            ) {
              mismatch(`${project} ${name} at ${spec}`)
            }
          }
        }
      }
    },
    stage() {
      const digest = createHash('sha256')
      for (const [path, id] of visited) {
        digest.update(id).update('\0')
        copyPackage(path, vendor(path), digest)
      }
      for (const [path, target] of edges) {
        link(vendor(path), vendor(target))
      }
      return digest.digest('hex')
    },
    link(root: string) {
      for (const [path, target] of links) {
        link(
          join(root, path),
          target.startsWith('packages/') ? join(root, target) : vendor(target),
        )
      }
    },
  }
}

/** Check current workspace files and installed links, without staging a build. */
export function checkCpuInstallation(repo: string, entries: Array<string>) {
  const graph = cpuDependencies(repo, repo, entries)
  graph.check(repo)
  return graph.visited
}
