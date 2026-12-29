import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readLockDocuments, readPackage, snapshotId } from './local-cpu-deps.ts'
import { main } from './with-machine.ts'
import type { Lock } from './local-cpu-deps.ts'

function readFixtureInputs(dir: string) {
  const manifest = readPackage(dir)
  const file = join(dir, 'pnpm-lock.yaml')
  const docs = readLockDocuments(file)
  const [manager, lock] = docs
  if (
    docs.length !== 2 ||
    !manager ||
    !lock ||
    docs.some(
      (doc) =>
        doc?.lockfileVersion !== '9.0' ||
        !doc.importers?.['.'] ||
        !doc.packages ||
        !doc.snapshots,
    )
  ) {
    throw new Error(
      `Expected pnpm manager and workspace lock documents in ${file}`,
    )
  }
  const pnpm = manager.importers['.']!.packageManagerDependencies?.pnpm
  if (
    !pnpm?.version ||
    pnpm.specifier !== pnpm.version ||
    manifest.packageManager !== `pnpm@${pnpm.version}`
  ) {
    throw new Error(`Missing or stale package manager pin in ${file}`)
  }
  return { manifest, manager, lock, packageManager: manifest.packageManager }
}

function checkGraph(project: Lock, fixture: Lock, snapshots: Set<string>) {
  const packages = new Set<string>()
  // Iterating a Set visits newly added edges once, including off-host binaries.
  for (const id of snapshots) {
    const snapshot = fixture.snapshots[id]
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      !isDeepStrictEqual(snapshot, project.snapshots[id])
    ) {
      throw new Error(`Missing or incompatible snapshot: ${id}`)
    }
    const base = id.split('(', 1)[0]!
    const pkg = fixture.packages[base]
    const integrity = pkg?.resolution?.integrity
    if (
      typeof integrity !== 'string' ||
      !/^(?:sha1-[A-Za-z0-9+/]{27}=|sha512-[A-Za-z0-9+/]{86}==)$/.test(
        integrity,
      )
    ) {
      throw new Error(`Missing package or unverifiable integrity: ${base}`)
    }
    if (!isDeepStrictEqual(pkg, project.packages[base])) {
      throw new Error(`Missing or incompatible project package: ${base}`)
    }
    packages.add(base)
    for (const group of [
      snapshot.dependencies,
      snapshot.optionalDependencies,
    ]) {
      for (const [name, ref] of Object.entries(group ?? {})) {
        snapshots.add(snapshotId(project, name, ref))
      }
    }
  }
  for (const [entries, seen] of [
    [fixture.packages, packages],
    [fixture.snapshots, snapshots],
  ] as const) {
    for (const id of Object.keys(entries)) {
      if (!seen.has(id)) {
        throw new Error(`Unreachable fixture lock entry: ${id}`)
      }
    }
  }
  return { packages: packages.size, snapshots: snapshots.size }
}

export function checkFixture(projectDir: string, fixtureDir: string) {
  const project = readFixtureInputs(projectDir)
  const { manifest, manager, lock, packageManager } =
    readFixtureInputs(fixtureDir)
  if (!isDeepStrictEqual(manager, project.manager)) {
    throw new Error('Incompatible pnpm package manager document')
  }
  checkGraph(project.manager, manager, new Set([packageManager]))

  const importer = lock.importers['.']!
  if (
    Object.keys(lock.importers).length !== 1 ||
    Object.keys(manifest.peerDependencies ?? {}).length
  ) {
    throw new Error('Expected a single fixture importer without root peers')
  }
  const roots = new Set<string>()
  // pnpm records a repeated name only in its highest-priority group.
  const seen = new Set<string>()
  for (const group of [
    'optionalDependencies',
    'dependencies',
    'devDependencies',
  ] as const) {
    const declared = manifest[group] ?? {}
    const locked = importer[group] ?? {}
    for (const name of new Set([
      ...Object.keys(declared),
      ...Object.keys(locked),
    ])) {
      if (seen.has(name)) {
        if (Object.hasOwn(locked, name)) {
          throw new Error(`Duplicate ${group} entry: ${name}`)
        }
        continue
      }
      seen.add(name)
      const pin = declared[name]
      const dep = locked[name]
      if (
        typeof pin !== 'string' ||
        !pin ||
        pin !== dep?.specifier ||
        typeof dep.version !== 'string'
      ) {
        throw new Error(`Missing or stale ${group} entry: ${name}`)
      }
      const id = snapshotId(project.lock, name, dep.version)
      const expected = pin.startsWith('npm:') ? pin.slice(4) : `${name}@${pin}`
      if (expected !== id.split('(', 1)[0]) {
        throw new Error(`Mismatched or unpinned ${group} entry: ${name}`)
      }
      roots.add(id)
    }
  }
  if (!roots.size) {
    throw new Error('Expected a nonempty pinned fixture')
  }
  return checkGraph(project.lock, lock, roots)
}

if (import.meta.main) {
  await main(async () => {
    const [dir, ...extra] = process.argv.slice(2)
    if (!dir || extra.length || dir === '--help') {
      console.error(
        'Usage: node benchmarks/local-cpu-fixture.ts <fixture-directory>',
      )
      return dir === '--help' ? 0 : 2
    }
    const { packages, snapshots } = checkFixture(process.cwd(), dir)
    console.log(
      `Matched pnpm manager and lock metadata for ${packages} packages and ${snapshots} snapshots. Installed files and binaries were not verified.`,
    )
    return 0
  })
}
