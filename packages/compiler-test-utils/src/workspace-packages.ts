/**
 * Built `@tanstack/*` workspace packages for test apps: a package the owner
 * cannot depend on is linked into the app's `node_modules`. Each function
 * checks the package is built (Nx builds `^build`; others need `dependsOn`).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { linkDirectory } from './app-directory'

/** The repository's `packages/` directory. */
const packagesDir = fileURLToPath(new URL('../..', import.meta.url))

/** Absolute root of each workspace package by name (`packages/*`). */
let index: Map<string, string> | undefined

function workspacePackages(): Map<string, string> {
  if (!index) {
    index = new Map()
    for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue
      }
      const root = path.join(packagesDir, entry.name)
      const manifest = path.join(root, 'package.json')
      if (!existsSync(manifest)) {
        continue
      }
      const { name } = JSON.parse(readFileSync(manifest, 'utf8')) as {
        name?: string
      }
      if (name) {
        index.set(name, root)
      }
    }
  }
  return index
}

/** The first file of a package's `exports` (or its `module`/`main`). */
function entryFile(manifest: Record<string, unknown>): string | undefined {
  const first = (value: unknown): string | undefined => {
    if (typeof value === 'string') {
      return value
    }
    if (value && typeof value === 'object') {
      for (const inner of Object.values(value)) {
        const found = first(inner)
        if (found) {
          return found
        }
      }
    }
    return undefined
  }
  return (
    (manifest.module as string | undefined) ??
    (manifest.main as string | undefined) ??
    first(manifest.exports)
  )
}

/** Absolute root of the built workspace package `name`; throws when missing or not built. */
export function workspacePackage(name: string): string {
  const root = workspacePackages().get(name)
  if (!root) {
    throw new Error(
      `${name} is no workspace package (none of ${packagesDir} has that name)`,
    )
  }
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'package.json'), 'utf8'),
  ) as Record<string, unknown>
  const entry = entryFile(manifest)
  if (!entry || !existsSync(path.join(root, entry))) {
    throw new Error(
      `${name} is not built (no ${entry ?? 'entry'} in ${root}): run the tests through Nx, with a target that depends on ${name}:build`,
    )
  }
  return root
}

/** Links that give an app the built workspace packages `names` at `node_modules/<name>`. */
export function workspacePackageLinks(
  names: ReadonlyArray<string>,
): Record<string, string> {
  return Object.fromEntries(
    names.map((name) => [`node_modules/${name}`, workspacePackage(name)]),
  )
}

/**
 * Creates the links of `workspacePackageLinks(names)` under `root`, for an
 * app made without the harnesses' `createApp`.
 */
export async function linkWorkspacePackages(
  root: string,
  names: ReadonlyArray<string>,
): Promise<void> {
  for (const [link, target] of Object.entries(workspacePackageLinks(names))) {
    await mkdir(path.dirname(path.join(root, link)), { recursive: true })
    await linkDirectory(target, path.join(root, link))
  }
}
