import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SKIPPED_DIRS = new Set(['node_modules', 'dist'])
const BENCH_ROOTS = ['benchmarks/router-core', 'benchmarks/ssr']
const BENCH_FILE_RE = /\.(?:bench|benchmark)\.[cm]?[jt]sx?$/

/**
 * Strip JS/TS comments and string literal bodies (preserving line numbers) so
 * URLs like `'https://...'` are never treated as comments and string literals
 * containing `bench(` never produce false positives.
 *
 * @param {string} source
 * @returns {string}
 */
export function stripCommentsAndStringBodies(source) {
  let out = ''
  let i = 0
  const len = source.length

  while (i < len) {
    const ch = source[i]
    const next = source[i + 1]

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      out += quote
      i += 1
      while (i < len) {
        const c = source[i]
        i += 1
        if (c === '\\' && i < len) {
          if (source[i] === '\n') {
            out += '\n'
          }
          i += 1
          continue
        }
        if (c === quote) {
          out += quote
          break
        }
        if (c === '\n') {
          out += '\n'
        }
      }
      continue
    }

    if (ch === '/' && next === '/') {
      out += '  '
      i += 2
      while (i < len && source[i] !== '\n') {
        out += ' '
        i += 1
      }
      continue
    }

    if (ch === '/' && next === '*') {
      out += '  '
      i += 2
      while (i < len) {
        if (source[i] === '*' && source[i + 1] === '/') {
          out += '  '
          i += 2
          break
        }
        out += source[i] === '\n' ? '\n' : ' '
        i += 1
      }
      continue
    }

    out += ch
    i += 1
  }

  return out
}

/**
 * Validate that a dual-series benchmark source file:
 * - does not alias `bench` in named imports (e.g. `import { bench as b }`),
 * - does not use modifier or dynamic `bench` calls (`bench.only`, `bench.skip`,
 *   `bench.todo`, `bench.skipIf`, `bench.runIf`, `bench.each`, `bench.for`,
 *   `bench?.(...)`, `bench[...]`),
 * - registers at least one standard `bench(...)` call, and
 * - wraps every `bench(...)` name argument in `benchName(...)`.
 *
 * Supported call form: direct `bench(benchName(...), ...)` calls (single-line
 * or multiline).
 *
 * @param {string} source
 * @param {string} fileLabel
 * @returns {{ benchCount: number, errors: Array<string> }}
 */
export function validateBenchSource(source, fileLabel) {
  const cleaned = stripCommentsAndStringBodies(source)
  /** @type {Array<string>} */
  const errors = []

  const aliasedImportRe =
    /\bimport\s*\{[^}]*\bbench\s+as\s+([A-Za-z_$][\w$]*)\b[^}]*\}/gm
  for (const match of cleaned.matchAll(aliasedImportRe)) {
    const line = cleaned.slice(0, match.index).split('\n').length
    errors.push(
      `${fileLabel}:${line}: aliased bench import ("bench as ${match[1]}") is disallowed in dual-series benchmarks`,
    )
  }

  const disallowedMemberRe =
    /(^|[^\w$.])bench\s*(?:\.\s*([A-Za-z_$][\w$]*)|\?\.\s*\(|\[\s*)/gm
  for (const match of cleaned.matchAll(disallowedMemberRe)) {
    const line = cleaned.slice(0, match.index).split('\n').length
    const form = match[2] ? `bench.${match[2]}` : 'dynamic bench access'
    errors.push(
      `${fileLabel}:${line}: disallowed ${form} in dual-series benchmark; use direct bench(benchName(...), ...)`,
    )
  }

  const benchCallRe = /(^|[^\w$.])bench\s*\(/gm
  let benchCount = 0

  for (const match of cleaned.matchAll(benchCallRe)) {
    const openParenIndex = (match.index ?? 0) + match[0].length - 1
    const afterParen = cleaned.slice(openParenIndex + 1)
    benchCount += 1

    if (!/^\s*benchName\s*\(/.test(afterParen)) {
      const line = cleaned.slice(0, openParenIndex).split('\n').length
      errors.push(
        `${fileLabel}:${line}: bench() name must be wrapped in benchName(...) so simulation and walltime URIs never collide`,
      )
    }
  }

  if (benchCount === 0 && errors.length === 0) {
    errors.push(`${fileLabel}: expected at least one bench() registration`)
  }

  return { benchCount, errors }
}

/**
 * Recursively collect Vitest benchmark files (`*.bench.*` / `*.benchmark.*`)
 * under `dir`, skipping `node_modules`, `dist`, dot-directories, and symlinks.
 *
 * @param {string} dir
 * @param {Array<string>} [out]
 * @returns {Array<string>}
 */
function collectBenchFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) {
      continue
    }
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectBenchFiles(fullPath, out)
    } else if (entry.isFile() && BENCH_FILE_RE.test(entry.name)) {
      out.push(fullPath)
    }
  }
  return out
}

/**
 * Check all dual-series benchmark files (`benchmarks/router-core` and
 * `benchmarks/ssr`) relative to `repoRoot`.
 *
 * @param {string} repoRoot
 * @returns {{
 *   totalFiles: number,
 *   totalBenches: number,
 *   byRoot: Record<string, { files: number, benches: number }>,
 *   errors: Array<string>,
 * }}
 */
export function checkBenchNames(repoRoot) {
  /** @type {Array<string>} */
  const errors = []
  /** @type {Record<string, { files: number, benches: number }>} */
  const byRoot = {}
  let totalFiles = 0
  let totalBenches = 0

  for (const rootRel of BENCH_ROOTS) {
    const rootAbs = path.join(repoRoot, rootRel)
    if (!fs.existsSync(rootAbs)) {
      errors.push(`Missing benchmark root directory: ${rootRel}`)
      byRoot[rootRel] = { files: 0, benches: 0 }
      continue
    }

    const files = collectBenchFiles(rootAbs).sort()
    if (files.length === 0) {
      errors.push(`No .bench.ts files found under ${rootRel}`)
    }

    let rootBenches = 0
    for (const fileAbs of files) {
      const rel = path.relative(repoRoot, fileAbs)
      const source = fs.readFileSync(fileAbs, 'utf8')
      const result = validateBenchSource(source, rel)
      rootBenches += result.benchCount
      errors.push(...result.errors)
    }

    byRoot[rootRel] = { files: files.length, benches: rootBenches }
    totalFiles += files.length
    totalBenches += rootBenches
  }

  return { totalFiles, totalBenches, byRoot, errors }
}

/**
 * @param {string | undefined} filePath
 * @returns {string | null}
 */
function safeRealpath(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null
  }
  return fs.realpathSync(filePath)
}

const currentFile = fs.realpathSync(fileURLToPath(import.meta.url))
const entryFile = safeRealpath(process.argv[1])

if (entryFile === currentFile) {
  const repoRoot = path.resolve(path.dirname(currentFile), '..')
  const result = checkBenchNames(repoRoot)
  if (result.errors.length > 0) {
    console.error(
      `[check-bench-names] Found ${result.errors.length} violation(s):`,
    )
    for (const err of result.errors) {
      console.error(`  - ${err}`)
    }
    process.exit(1)
  }
  const summary = Object.entries(result.byRoot)
    .map(
      ([root, counts]) =>
        `${root}: ${counts.files} files (${counts.benches} benches)`,
    )
    .join(', ')
  console.log(
    `[check-bench-names] Validated ${result.totalFiles} files (${result.totalBenches} benches) — ${summary}`,
  )
}
