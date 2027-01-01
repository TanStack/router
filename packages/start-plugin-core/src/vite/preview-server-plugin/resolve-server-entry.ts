import { existsSync, readdirSync } from 'node:fs'
import { basename, dirname, extname, join } from 'pathe'
import { escapeRegExp, getBundlerOptions } from '../../utils'
import type * as vite from 'vite'

const SERVER_ENTRY_EXTENSIONS = ['.js', '.mjs', '.cjs']

/**
 * Resolve the server entry file that the build actually emitted into
 * `serverOutputDir`.
 *
 * The emitted filename is not always `<serverInputBasename>.js`: a configured
 * `output.entryFileNames`, or a builder plugin producing the server bundle, can
 * change both the name and the extension. Instead of reconstructing the name
 * and pinning `.js`, resolve the file that is present on disk. If none of the
 * candidates exist, throw an error that names what was looked for and what the
 * output directory actually contains.
 */
export function resolveServerEntry(
  serverBuild: vite.BuildEnvironmentOptions | undefined,
  serverOutputDir: string,
): string {
  const bundlerOptions = getBundlerOptions(serverBuild)
  const serverInput = bundlerOptions?.input ?? 'server'

  if (typeof serverInput !== 'string') {
    throw new Error('Invalid server input. Expected a string.')
  }

  const inputName = basename(serverInput, extname(serverInput))

  const output = Array.isArray(bundlerOptions?.output)
    ? bundlerOptions.output[0]
    : bundlerOptions?.output
  const entryFileNames = output?.entryFileNames

  const candidates = new Set<string>()

  if (typeof entryFileNames === 'string') {
    candidates.add(entryFileNames.replaceAll('[name]', inputName))
  }

  // Fall back to the input basename with the common output extensions.
  for (const extension of SERVER_ENTRY_EXTENSIONS) {
    candidates.add(`${inputName}${extension}`)
  }

  for (const candidate of candidates) {
    const entry = resolveCandidate(join(serverOutputDir, candidate))
    if (entry) {
      return entry
    }
  }

  const present = existsSync(serverOutputDir)
    ? readdirSync(serverOutputDir)
    : []

  throw new Error(
    `Could not find the server entry for prerendering in "${serverOutputDir}". ` +
      `Looked for: ${Array.from(candidates).join(', ')}. ` +
      `Files present: ${present.join(', ') || '(none)'}.`,
  )
}

function resolveCandidate(candidate: string): string | undefined {
  const name = basename(candidate)
  const hash = /\[hash(?::(\d+))?\]/.exec(name)
  if (!hash) {
    return existsSync(candidate) ? candidate : undefined
  }

  const dir = dirname(candidate)
  if (!existsSync(dir)) {
    return undefined
  }

  const prefix = escapeRegExp(name.slice(0, hash.index))
  const suffix = escapeRegExp(name.slice(hash.index + hash[0].length))
  const length = hash[1] ? `{${hash[1]}}` : '+'
  const pattern = new RegExp(`^${prefix}[a-zA-Z0-9_-]${length}${suffix}$`)
  const matches = readdirSync(dir, { withFileTypes: true }).filter(
    (file) => file.isFile() && pattern.test(file.name),
  )

  // A previous build may have left another entry in the output directory.
  if (matches.length > 1) {
    throw new Error(`Multiple server entries match "${candidate}"`)
  }
  return matches[0] ? join(dir, matches[0].name) : undefined
}
