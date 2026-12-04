/**
 * Test apps live in new directories of the system's temp directory, never in
 * the repository. An app stands in for one created in `dir`: its shared
 * directory mirrors `dir`'s path from the outermost `node_modules` above it,
 * with each `node_modules` above `dir` linked at its mirrored place, so bare
 * imports, the nearest `tsconfig.json` and `package.json` fields resolve as
 * from `dir`. An app of a test (`parent`) gets a mirror of its own in
 * `parent`; the others' are in the run's directory (`./run-directory`).
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { mkdtemp, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { runDirectoryVariable } from './run-directory'

interface StandIn {
  /** The shared directory (removed with the run, or when the process exits). */
  base: string
  apps: string
}

/** One registry per process, whichever copy of this module runs. */
const registryKey = Symbol.for('@tanstack/compiler-test-utils/app-directory')
const registry = ((globalThis as Record<symbol, unknown>)[registryKey] ??=
  new Map<string, StandIn>()) as Map<string, StandIn>

function standIn(dir: string): StandIn {
  const resolved = path.resolve(dir)
  let found = registry.get(resolved)
  if (!found) {
    // Without a run directory, this process removes the shared directories at
    // exit; with one, the run's teardown is their one owner
    if (
      registry.size === 0 &&
      process.env[runDirectoryVariable] === undefined
    ) {
      process.once('exit', () => {
        for (const { base } of registry.values()) {
          // (removes the links, not what they point to)
          rmSync(base, { recursive: true, force: true })
        }
      })
    }
    const base = mkdtempSync(
      path.join(
        process.env[runDirectoryVariable] ?? realpathSync(os.tmpdir()),
        'apps-',
      ),
    )
    found = { base, apps: mirror(resolved, base) }
    registry.set(resolved, found)
  }
  return found
}

/** Lays out `base` as the repository's place of `dir`; returns the directory that stands in for `dir`. */
function mirror(dir: string, base: string): string {
  /** The directories above `dir` (itself included) with `node_modules`. */
  const levels = ancestors(dir).filter((level) =>
    existsSync(path.join(level, 'node_modules')),
  )
  const top = levels.at(-1) ?? dir
  /** The place of a directory of the repository in the mirror. */
  const mirrored = (directory: string) => {
    const relative = path.relative(top, directory)
    return relative === '..' || relative.startsWith(`..${path.sep}`)
      ? base
      : path.join(base, relative)
  }
  const apps = mirrored(dir)
  mkdirSync(apps, { recursive: true })
  for (const level of levels) {
    mkdirSync(mirrored(level), { recursive: true })
    linkDirectorySync(
      path.join(level, 'node_modules'),
      path.join(mirrored(level), 'node_modules'),
    )
  }
  const tsconfig = nearest(dir, 'tsconfig.json')
  if (tsconfig) {
    writeFileSync(
      path.join(mirrored(path.dirname(tsconfig)), 'tsconfig.json'),
      `${JSON.stringify({ extends: tsconfig, include: ['**/*'] }, null, 2)}\n`,
    )
  }
  const packageJson = nearest(dir, 'package.json')
  if (packageJson) {
    const { type, sideEffects } = JSON.parse(
      readFileSync(packageJson, 'utf8'),
    ) as Record<string, unknown>
    writeFileSync(
      path.join(mirrored(path.dirname(packageJson)), 'package.json'),
      `${JSON.stringify({ private: true, type, sideEffects }, null, 2)}\n`,
    )
  }
  return apps
}

/**
 * A symbolic link where the process may create one, else a junction (as pnpm
 * picks): Windows resolves a relative link reached through a junction
 * against the junction's path, so pnpm's relative links would lead nowhere.
 */
let linkType: 'dir' | 'junction' = 'dir'

function withoutPrivilege(error: unknown): boolean {
  return (
    process.platform === 'win32' &&
    (error as NodeJS.ErrnoException).code === 'EPERM' &&
    linkType === 'dir'
  )
}

/** Links directory `target` at `link` the way the package manager does (`linkType`). */
function linkDirectorySync(target: string, link: string): void {
  try {
    symlinkSync(target, link, linkType)
  } catch (error) {
    if (!withoutPrivilege(error)) {
      throw error
    }
    linkType = 'junction'
    symlinkSync(target, link, linkType)
  }
}

/** `linkDirectorySync`, asynchronously. */
export async function linkDirectory(
  target: string,
  link: string,
): Promise<void> {
  try {
    await symlink(target, link, linkType)
  } catch (error) {
    if (!withoutPrivilege(error)) {
      throw error
    }
    linkType = 'junction'
    await symlink(target, link, linkType)
  }
}

/** `dir` and the directories above it, innermost first. */
function ancestors(dir: string): Array<string> {
  const all = [dir]
  while (path.dirname(all.at(-1)!) !== all.at(-1)) {
    all.push(path.dirname(all.at(-1)!))
  }
  return all
}

function nearest(dir: string, name: string): string | undefined {
  return ancestors(dir)
    .map((level) => path.join(level, name))
    .find((file) => existsSync(file))
}

/** Creates an empty app directory standing in for `dir`; with `parent`, inside it, else in the shared directory (the caller removes it). */
export async function createAppDirectory(
  dir: string,
  prefix: string,
  parent?: string,
): Promise<string> {
  const apps =
    parent === undefined
      ? standIn(dir).apps
      : mirror(path.resolve(dir), await mkdtemp(path.join(parent, prefix)))
  return mkdtemp(path.join(apps, prefix))
}

/** The directories a Vite dev server of the app serves (`server.fs.allow`): the mirror's root and what Vite allows for `dir`. */
export async function servedDirectories(root: string): Promise<Array<string>> {
  // (Vite only where a dev server runs: the build harness loads it lazily)
  const { searchForWorkspaceRoot } = await import('vite')
  const resolved = path.resolve(root)
  const base = ancestors(resolved)
    .filter((level) => {
      try {
        return lstatSync(path.join(level, 'node_modules')).isSymbolicLink()
      } catch {
        return false
      }
    })
    .at(-1)
  return base
    ? [
        base,
        searchForWorkspaceRoot(
          path.dirname(realpathSync(path.join(base, 'node_modules'))),
        ),
      ]
    : [searchForWorkspaceRoot(resolved)]
}
