import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'pathe'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
export const reactStartPluginDir = currentDir
const defaultEntryDir = path.resolve(
  currentDir,
  '..',
  '..',
  'plugin',
  'default-entry',
)

export const reactStartDefaultEntryPaths = {
  client: path.resolve(defaultEntryDir, 'client.tsx'),
  server: path.resolve(defaultEntryDir, 'server.ts'),
  start: path.resolve(defaultEntryDir, 'start.ts'),
}

export function resolvePackageEntryPath(packageName: string): string {
  return fileURLToPath(import.meta.resolve(packageName))
}

/**
 * React Server Components need React 19: with RSC on, the app's React (its
 * `package.json` as the bundler resolves `react/package.json` from `root`,
 * the app's aliases included; null when it does not resolve) of an earlier
 * major fails the build. The packages' peer ranges admit React 18, which an
 * app without RSC may use. Major 0 is React's experimental channel
 * (`0.0.0-experimental-…`), ahead of the latest major.
 */
export function assertRscReact(root: string, manifest: string | null): void {
  const required = `[tanstack-start] React Server Components (\`rsc.enabled\`) need React 19 or later`
  if (manifest === null) {
    throw new Error(
      `${required}, and react does not resolve from ${root}. Install react and react-dom 19, or turn RSC off.`,
    )
  }
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    version: string
  }
  const major = Number(version.split('.')[0])
  if (major !== 0 && major < 19) {
    throw new Error(
      `${required}, and this app has react@${version}. Install react and react-dom 19, or turn RSC off.`,
    )
  }
}

/** React's `package.json` as Node resolves it from `root` (null: it does not resolve). */
export function nodeResolvedReact(root: string): string | null {
  try {
    return createRequire(path.join(root, 'package.json')).resolve(
      'react/package.json',
    )
  } catch {
    return null
  }
}
