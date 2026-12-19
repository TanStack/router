import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

/**
 * @typedef {object} Hunk
 * @property {string} header `@@ -a,b +c,d @@` line
 * @property {number} oldStart
 * @property {number} oldCount
 * @property {number} newStart
 * @property {number} newCount
 * @property {string[]} oldLines Context and removed lines, without prefixes
 * @property {number[]} addedLines 1-based line numbers of added lines in the new file
 * @property {number[]} removedLines 1-based line numbers of removed lines in the base file
 * @property {[number, number]} span 1-based new-file lines the change touches:
 *   added lines, and for removals the line that follows the removal point
 *
 * @typedef {object} FileChange
 * @property {string} file Repo-relative path
 * @property {string} packageDir Repo-relative package directory, e.g. `packages/router-core`
 * @property {'modified' | 'added' | 'deleted'} status
 * @property {string | null} baseContent
 * @property {string | null} currentContent Snapshot of the working tree file
 * @property {Hunk[]} hunks
 */

const repository = 'TanStack/router'
const guidance = 'Pass --base <ref> to choose the comparison explicitly.'

// Partial clones must not fetch missing objects behind the user's back.
const gitOptions = () => ({
  cwd: repoRoot,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  maxBuffer: 256 * 1024 * 1024,
})

/** @param {string[]} args */
function localGit(...args) {
  const result = spawnSync('git', args, { ...gitOptions(), encoding: 'utf8' })
  if (result.error) {
    throw result.error
  }
  return result
}

/** @param {string[]} args */
export function git(args) {
  const result = localGit(...args)
  if (result.status !== 0) {
    throw new Error(
      `${result.stderr.trim()} Fetch missing objects locally. ${guidance}`,
    )
  }
  return result.stdout
}

/** @param {string} branch */
function projectBranches(branch) {
  // A pull upstream can be the parent branch, or a fork's refs/pull/.../head.
  // Only consider branches whose push and pull remotes agree on the project.
  const config = (/** @type {string} */ key) =>
    localGit('config', '--get', `branch.${branch}.${key}`).stdout.trim()
  const tracking = config('merge')
  if (tracking && !tracking.startsWith('refs/heads/')) {
    return undefined
  }
  const remote = config('remote') || 'origin'
  const [push, mapped] = git([
    'for-each-ref',
    '--format=%(push:remotename)%00%(push:remoteref)',
    `refs/heads/${branch}`,
  ])
    .trim()
    .split('\0')
  if (push && push !== remote) {
    return undefined
  }
  const project =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)TanStack\/router(?:\.git)?\/?$/i
  const url = (/** @type {string[]} */ ...flags) =>
    localGit('remote', 'get-url', ...flags, '--', remote).stdout.trim()
  if (!project.test(url()) || !project.test(url('--push', '--all'))) {
    return undefined
  }
  // Git doesn't expand an abbreviated push source (e.g. top:published).
  const specs = localGit('config', '--get-all', `remote.${remote}.push`).stdout
  let destination = mapped
  for (const spec of specs.split('\n')) {
    const [source, target] = spec.replace(/^\+/, '').split(':')
    if (
      !target ||
      (source !== branch &&
        source !== 'HEAD' &&
        source !== `refs/heads/${branch}`)
    ) {
      continue
    }
    if (destination && destination !== target) {
      throw new Error(`Multiple push destinations for ${branch}. ${guidance}`)
    }
    destination = target
  }
  if (
    destination.startsWith('refs/') &&
    !destination.startsWith('refs/heads/')
  ) {
    throw new Error(`Push destination is not a branch. ${guidance}`)
  }
  return {
    head: destination.replace(/^refs\/heads\//, '') || branch,
    abbreviated: !!destination && !destination.startsWith('refs/heads/'),
    upstream: destination ? '' : tracking.slice('refs/heads/'.length),
  }
}

/** @param {string} head */
function openPulls(head) {
  // Filter by owner as well as branch: a fork can use the same branch name.
  const query = new URLSearchParams({
    head: `TanStack:${head}`,
    state: 'open',
    per_page: '2',
  })
  const endpoint = `repos/${repository}/pulls?${query}`
  const result = spawnSync(
    'gh',
    ['api', '--hostname', 'github.com', endpoint],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 5000,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    },
  )
  if (result.status !== 0) {
    return undefined
  }
  let pulls
  try {
    pulls = JSON.parse(result.stdout)
  } catch (cause) {
    throw new Error(`Invalid gh response. ${guidance}`, { cause })
  }
  if (!Array.isArray(pulls) || pulls.length > 1) {
    throw new Error(`Cannot identify a unique open PR for ${head}. ${guidance}`)
  }
  return pulls
}

/**
 * @param {string | undefined} ref
 * @param {(message: string) => void} log
 */
export function resolveVariantBase(ref, log) {
  /** @param {string} target @param {string} reason */
  function mergeBase(target, reason) {
    const result = localGit('merge-base', '--', 'HEAD', target)
    if (result.status !== 0) {
      throw new Error(
        `Cannot find a merge-base with ${target}. Fetch its history. ${guidance}`,
      )
    }
    const sha = result.stdout.trim()
    log(`base: ${sha} (merge-base of HEAD and ${target}; ${reason})`)
    return sha
  }
  if (ref !== undefined) {
    return mergeBase(ref, 'explicit ref')
  }

  const branch = git(['branch', '--show-current']).trim()
  if (!branch) {
    return mergeBase('origin/main', `detached HEAD. ${guidance}`)
  }
  if (branch === 'main') {
    return mergeBase('origin/main', 'main branch')
  }
  const branches = projectBranches(branch)
  if (!branches) {
    return mergeBase('origin/main', `cannot verify GitHub remote. ${guidance}`)
  }

  const { upstream } = branches
  let head = branches.head
  let pulls = openPulls(head)
  // A short push destination can name a remote tag rather than a branch.
  if (branches.abbreviated && !pulls?.length) {
    throw new Error(
      `Cannot verify an open PR for abbreviated push destination ${head}. ${guidance}`,
    )
  }
  let aliasSha
  // A renamed PR checkout must match the published head exactly. Otherwise
  // a new branch tracking its parent could report the grandparent's delta.
  if (
    pulls?.length === 0 &&
    upstream &&
    upstream !== head &&
    upstream !== 'main'
  ) {
    const refs = localGit('rev-parse', 'HEAD', '@{upstream}')
    const [current, tracked] = refs.stdout.trim().split('\n')
    if (refs.status === 0 && current === tracked) {
      aliasSha = current
      head = upstream
      pulls = openPulls(head)
    } else {
      return mergeBase(
        'origin/main',
        `no PR for ${branch}; tracking ${upstream} at a different revision. ${guidance}`,
      )
    }
  }
  if (pulls === undefined) {
    return mergeBase('origin/main', `gh lookup unavailable. ${guidance}`)
  }
  if (pulls.length === 0) {
    return mergeBase('origin/main', 'no open PR')
  }
  const [pr] = pulls
  if (
    pr?.state !== 'open' ||
    pr.head?.repo?.full_name !== repository ||
    pr.head.ref !== head ||
    (aliasSha && pr.head.sha !== aliasSha) ||
    pr.base?.repo?.full_name !== repository ||
    typeof pr.base.ref !== 'string' ||
    !pr.base.ref ||
    !Number.isSafeInteger(pr.number) ||
    typeof pr.head.sha !== 'string' ||
    typeof pr.base.sha !== 'string' ||
    !/^[0-9a-f]{40}$/.test(pr.head.sha) ||
    !/^[0-9a-f]{40}$/.test(pr.base.sha)
  ) {
    throw new Error(`Cannot identify a unique open PR for ${head}. ${guidance}`)
  }
  if (pr.base.ref === 'main') {
    return mergeBase('origin/main', `PR #${pr.number} targets main`)
  }

  // Allow local commits above the PR, never a stale fork point below its parent.
  /** @param {string} from @param {string} to */
  const ancestor = (from, to) =>
    localGit('merge-base', '--is-ancestor', from, to).status === 0
  if (!ancestor(pr.head.sha, 'HEAD') || !ancestor(pr.base.sha, pr.head.sha)) {
    throw new Error(
      `Cannot verify PR #${pr.number} and its parent ${pr.base.ref} (${pr.base.sha}) in local history. Fetch or rebase the stack. ${guidance}`,
    )
  }
  log(`base: ${pr.base.sha} (PR #${pr.number} parent ${pr.base.ref})`)
  return pr.base.sha
}

// Only package sources feed the package builds that scenarios consume.
const PACKAGE_SOURCE = /^(packages\/[^/]+)\/src\//

/** @param {string} file */
export function packageDirOf(file) {
  return PACKAGE_SOURCE.exec(file)?.[1]
}

/**
 * @param {Hunk} hunk
 * @param {number} line
 */
function extendSpan(hunk, line) {
  hunk.span = [Math.min(hunk.span[0], line), Math.max(hunk.span[1], line)]
}

/**
 * Parses `git diff --no-renames` output with `a/` and `b/` prefixes into
 * per-file hunks. Hunk bodies are read by the line counts in their headers,
 * so an empty line inside a hunk is an empty context line (as emitted with
 * `diff.suppressBlankEmpty`), and nothing after the last counted line is
 * mistaken for content.
 * @param {string} diff
 * @returns {Array<{file: string, status: FileChange['status'], hunks: Hunk[]}>}
 */
export function parseDiff(diff) {
  /** @type {Array<{file: string, status: FileChange['status'], hunks: Hunk[]}>} */
  const files = []
  /** @type {(typeof files)[number] | undefined} */
  let current
  /** @type {Hunk | undefined} */
  let hunk
  let newLine = 0
  let oldLine = 0
  let oldRemaining = 0
  let newRemaining = 0

  for (const line of diff.split('\n')) {
    if (hunk && (oldRemaining > 0 || newRemaining > 0)) {
      if (line.startsWith('+')) {
        extendSpan(hunk, newLine)
        hunk.addedLines.push(newLine++)
        newRemaining--
      } else if (line.startsWith('-')) {
        extendSpan(hunk, newLine)
        hunk.oldLines.push(line.slice(1))
        hunk.removedLines.push(oldLine++)
        oldRemaining--
      } else if (line.startsWith('\\')) {
        // "\ No newline at end of file"
      } else {
        hunk.oldLines.push(line.slice(1))
        newLine++
        oldLine++
        oldRemaining--
        newRemaining--
      }
      continue
    }
    if (line.startsWith('diff --git ')) {
      current = { file: '', status: 'modified', hunks: [] }
      files.push(current)
      hunk = undefined
      continue
    }
    if (!current) {
      continue
    }
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (header) {
      hunk = {
        header: line,
        oldStart: Number(header[1]),
        oldCount: header[2] === undefined ? 1 : Number(header[2]),
        newStart: Number(header[3]),
        newCount: header[4] === undefined ? 1 : Number(header[4]),
        oldLines: [],
        addedLines: [],
        removedLines: [],
        span: [Infinity, -Infinity],
      }
      // A zero-length side starts after the given line, not at it.
      newLine = hunk.newCount === 0 ? hunk.newStart + 1 : hunk.newStart
      oldLine = hunk.oldCount === 0 ? hunk.oldStart + 1 : hunk.oldStart
      oldRemaining = hunk.oldCount
      newRemaining = hunk.newCount
      current.hunks.push(hunk)
    } else if (!hunk) {
      if (line.startsWith('new file mode')) {
        current.status = 'added'
      } else if (line.startsWith('deleted file mode')) {
        current.status = 'deleted'
      } else if (line.startsWith('--- a/') || line.startsWith('+++ b/')) {
        // Git ends the path with a TAB when it contains a space.
        current.file = line.slice(6).replace(/\t$/, '')
      }
    }
  }

  return files.filter((file) => file.file)
}

/**
 * Replaces the hunk's new-side lines with its old-side lines.
 * @param {string} content
 * @param {Hunk} hunk
 */
export function revertHunk(content, hunk) {
  const lines = content.split('\n')
  // A zero-length side starts after the given line, not at it.
  const start = hunk.newCount === 0 ? hunk.newStart : hunk.newStart - 1
  lines.splice(start, hunk.newCount, ...hunk.oldLines)
  return lines.join('\n')
}

/**
 * Short label for a hunk: its added line range and first code line.
 * @param {Hunk} hunk
 * @param {string | null} content
 */
export function describeHunk(hunk, content) {
  if (hunk.addedLines.length === 0) {
    const first = hunk.removedLines[0]
    const last = hunk.removedLines[hunk.removedLines.length - 1]
    return `${hunk.span[0]} (removes base lines ${first === last ? first : `${first}-${last}`})`
  }
  const first = hunk.addedLines[0]
  const last = hunk.addedLines[hunk.addedLines.length - 1]
  const fileLines = content?.split('\n') || []
  const lines = hunk.addedLines.map((line) =>
    (fileLines[line - 1] || '').trim(),
  )
  const snippet = (
    lines.find((line) => line && !/^(\/\/|\/\*|\*)/.test(line)) ||
    lines[0] ||
    ''
  ).slice(0, 60)
  return `${first === last ? first : `${first}-${last}`} ${snippet}`
}

// Pin every setting that parseDiff and revertHunk depend on, so user git
// config (mnemonicPrefix, noprefix, suppressBlankEmpty, relative, external
// diff drivers, colors, quoted paths, ...) cannot change the output format.
export const DIFF_CONFIG = [
  '-c',
  'core.quotePath=false',
  '-c',
  'diff.suppressBlankEmpty=false',
  '-c',
  'diff.interHunkContext=0',
]
export const DIFF_FLAGS = [
  '--no-renames',
  '--no-color',
  '--no-ext-diff',
  '--no-textconv',
  '--no-relative',
  '--src-prefix=a/',
  '--dst-prefix=b/',
]

/** @param {string} value */
export function splitList(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/**
 * @typedef {object} FileSpec
 * @property {string} glob repo-relative path or glob
 * @property {number} [from] 1-based first line (in the working tree file)
 * @property {number} [to] 1-based last line, inclusive
 */

/**
 * Parses comma-separated `glob[:from[-to]]` specs, e.g.
 * `packages/router-core/src/**,packages/react-router/src/link.tsx:120-180`.
 * @param {string | undefined} value
 * @returns {FileSpec[]}
 */
export function parseFileSpecs(value) {
  return splitList(value || '').map((spec) => {
    const match = /^(.+):(\d+)(?:-(\d+))?$/.exec(spec)
    if (!match) {
      return { glob: spec }
    }
    const from = Number(match[2])
    const to = match[3] === undefined ? from : Number(match[3])
    if (to < from) {
      throw new Error(`Invalid line range: ${spec}`)
    }
    return { glob: match[1], from, to }
  })
}

/**
 * Whether `file` (and, for specs with a line range, any line in
 * `from`..`to`) is selected by `spec`.
 * @param {FileSpec} spec
 * @param {string} file repo-relative
 * @param {number} [from] 1-based; omit when the file has no lines to select
 * @param {number} [to]
 */
export function matchesFileSpec(spec, file, from, to = from) {
  if (!path.matchesGlob(file, spec.glob)) {
    return false
  }
  if (spec.from === undefined || spec.to === undefined) {
    return true
  }
  return (
    from !== undefined && to !== undefined && from <= spec.to && to >= spec.from
  )
}

/**
 * Collects package source changes between `base` and the working tree,
 * including untracked files. Contents are snapshotted once so concurrent edits
 * cannot mix versions within one measurement.
 * @param {{base: string, paths?: string, unified?: number}} options
 * @returns {FileChange[]}
 */
export function collectChanges({ base, paths, unified = 3 }) {
  const pathspecs = paths ? splitList(paths) : ['packages']
  const diff = git([
    ...DIFF_CONFIG,
    'diff',
    ...DIFF_FLAGS,
    `-U${unified}`,
    base,
    '--',
    ...pathspecs,
  ])
  const changes = parseDiff(diff).map((change) => ({ ...change }))
  const untracked = git([
    'ls-files',
    '-z',
    '--others',
    '--exclude-standard',
    '--',
    ...pathspecs,
  ])
    .split('\0')
    .filter(Boolean)
  for (const file of untracked) {
    const content = fs.readFileSync(path.join(repoRoot, file), 'utf8')
    const lineCount =
      content.split('\n').length - (content.endsWith('\n') ? 1 : 0)
    changes.push({
      file,
      status: 'added',
      hunks: [
        {
          header: `@@ -0,0 +1,${lineCount} @@ (untracked)`,
          oldStart: 0,
          oldCount: 0,
          newStart: 1,
          newCount: lineCount,
          oldLines: [],
          addedLines: Array.from({ length: lineCount }, (_, i) => i + 1),
          removedLines: [],
          span: [1, lineCount],
        },
      ],
    })
  }

  const packageChanges = changes
    .map((change) => ({ ...change, packageDir: packageDirOf(change.file) }))
    .filter((change) => change.packageDir !== undefined)

  // Read all base file contents in a single `git cat-file --batch` call.
  const baseFiles = packageChanges
    .filter((change) => change.status !== 'added')
    .map((change) => change.file)
  /** @type {Map<string, string>} */
  const baseContents = new Map()
  if (baseFiles.length > 0) {
    const output = execFileSync('git', ['cat-file', '--batch'], {
      ...gitOptions(),
      input: baseFiles.map((file) => `${base}:${file}\n`).join(''),
    })
    let offset = 0
    for (const file of baseFiles) {
      const headerEnd = output.indexOf(0x0a, offset)
      const header = output.subarray(offset, headerEnd).toString('utf8')
      const parts = header.split(' ')
      if (parts[1] === 'missing') {
        throw new Error(
          `Missing git object: ${base}:${file}. Fetch missing objects locally. ${guidance}`,
        )
      }
      const size = Number(parts[2])
      const contentStart = headerEnd + 1
      baseContents.set(
        file,
        output.subarray(contentStart, contentStart + size).toString('utf8'),
      )
      offset = contentStart + size + 1
    }
  }

  /** @type {FileChange[]} */
  const result = []
  for (const change of packageChanges) {
    const filePath = path.join(repoRoot, change.file)
    result.push({
      ...change,
      packageDir: /** @type {string} */ (change.packageDir),
      baseContent:
        change.status === 'added'
          ? null
          : /** @type {string} */ (baseContents.get(change.file)),
      currentContent:
        change.status === 'deleted' || !fs.existsSync(filePath)
          ? null
          : fs.readFileSync(filePath, 'utf8'),
    })
  }
  return result.sort((a, b) => a.file.localeCompare(b.file))
}

/**
 * Overlay that pins every changed file to its working tree snapshot.
 * @param {FileChange[]} changes
 * @returns {Map<string, string | null>} absolute path -> content, or null when absent
 */
export function currentOverlay(changes) {
  return new Map(
    changes.map((change) => [
      path.join(repoRoot, change.file),
      change.currentContent,
    ]),
  )
}

/**
 * Overlay that restores every changed file to the base revision.
 * @param {FileChange[]} changes
 */
export function baseOverlay(changes) {
  return new Map(
    changes.map((change) => [
      path.join(repoRoot, change.file),
      change.baseContent,
    ]),
  )
}
