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
 * React Server Components need React 19: with RSC on, the app's React (as
 * its root resolves it) of an earlier major fails the config. The packages'
 * peer ranges admit React 18, which an app without RSC may use.
 */
export function assertRscReact(root: string): void {
  const manifest = createRequire(path.join(root, 'package.json')).resolve(
    'react/package.json',
  )
  const { version } = JSON.parse(readFileSync(manifest, 'utf8')) as {
    version: string
  }
  if (Number(version.split('.')[0]) < 19) {
    throw new Error(
      `[tanstack-start] React Server Components (\`rsc.enabled\`) need React 19 or later, and this app has react@${version}. Install react and react-dom 19, or turn RSC off.`,
    )
  }
}
