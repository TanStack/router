import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ALWAYS_RELEVANT_FILES = new Set([
  '.nvmrc',
  '.github/workflows/benchmarks.yml',
  'pnpm-lock.yaml',
  'package.json',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'benchmarks/cpu-simulation.ts',
])

const ALL_ZERO_SHA_RE = /^0+$/
const SHA_RE = /^[0-9a-f]{7,40}$/i

/**
 * Whether a repository-relative file path can affect `@benchmarks/router-core`
 * or `@benchmarks/ssr` walltime benchmark results.
 *
 * Uses an exclusion list under `packages/` so newly added runtime packages are
 * automatically included without updating this filter.
 *
 * @param {string} filePath
 * @returns {boolean}
 */
export function isWalltimeRelevantFile(filePath) {
  if (ALWAYS_RELEVANT_FILES.has(filePath)) {
    return true
  }

  if (/^benchmarks\/(router-core|ssr)\//.test(filePath)) {
    return !/\.(md|test\.[cm]?[jt]sx?)$/.test(filePath)
  }

  if (/^packages\//.test(filePath)) {
    if (/^packages\/(eslint-plugin-|[^/]*-devtools)/.test(filePath)) {
      return false
    }
    if (/\/(tests|__tests__)\//.test(filePath)) {
      return false
    }
    if (/\.(test\.[cm]?[jt]sx?|md)$/.test(filePath)) {
      return false
    }
    return true
  }

  return false
}

/**
 * @param {string} filePath
 * @returns {boolean}
 */
function isVersionPackagesOnlyFile(filePath) {
  return (
    filePath === 'package.json' ||
    filePath.endsWith('/package.json') ||
    filePath === 'CHANGELOG.md' ||
    filePath.endsWith('/CHANGELOG.md') ||
    filePath.startsWith('.changeset/')
  )
}

/**
 * @typedef {{
 *   commitExists: (sha: string) => boolean,
 *   changedFiles: (before: string, after: string) => Array<string>,
 *   commitCount: (before: string, after: string) => number,
 *   headSubject: (sha: string) => string,
 * }} GitInspect
 */

/**
 * Decide whether the bare-metal Ryzen `benchmarks-walltime` job should run.
 *
 * @param {Record<string, string | undefined>} env
 * @param {GitInspect} git
 * @returns {{ runWalltime: boolean, reason: string, warning?: string }}
 */
export function evaluateWalltimeGate(env, git) {
  const eventName = env.EVENT_NAME ?? ''
  const macroEnabled = env.CODSPEED_MACRO_ENABLED === 'true'
  const githubRef = env.GITHUB_REF ?? ''
  const defaultBranch = env.DEFAULT_BRANCH ?? 'main'
  const defaultBranchRef = `refs/heads/${defaultBranch}`

  if (eventName === 'workflow_dispatch') {
    if (env.INPUT_RUN_WALLTIME !== 'true') {
      return {
        runWalltime: false,
        reason: 'workflow_dispatch without run_walltime=true',
      }
    }
    if (!macroEnabled && githubRef === defaultBranchRef) {
      return {
        runWalltime: false,
        reason: `workflow_dispatch on ${defaultBranchRef} requires CODSPEED_MACRO_ENABLED=true`,
      }
    }
    return {
      runWalltime: true,
      reason: `workflow_dispatch with run_walltime=true on ${githubRef || 'unknown ref'}`,
    }
  }

  if (!macroEnabled) {
    return {
      runWalltime: false,
      reason: 'CODSPEED_MACRO_ENABLED is not true',
    }
  }

  if (eventName === 'pull_request') {
    if (env.PR_DRAFT === 'true') {
      return { runWalltime: false, reason: 'draft pull request' }
    }
    if (
      !env.PR_HEAD_REPO ||
      !env.GITHUB_REPOSITORY ||
      env.PR_HEAD_REPO !== env.GITHUB_REPOSITORY
    ) {
      return { runWalltime: false, reason: 'fork pull request' }
    }
    if (env.PR_HAS_PERFORMANCE_LABEL !== 'true') {
      return {
        runWalltime: false,
        reason: 'pull request does not carry the performance label',
      }
    }
    return {
      runWalltime: true,
      reason: 'non-draft same-repo pull request with performance label',
    }
  }

  if (eventName === 'push') {
    const before = env.BEFORE_SHA ?? ''
    const after = env.AFTER_SHA ?? ''

    if (
      !SHA_RE.test(before) ||
      !SHA_RE.test(after) ||
      ALL_ZERO_SHA_RE.test(before) ||
      ALL_ZERO_SHA_RE.test(after)
    ) {
      const warning = `Unable to diff push range ${before || '(empty)'}..${after || '(empty)'}; failing open to run benchmarks-walltime`
      return {
        runWalltime: true,
        reason: warning,
        warning,
      }
    }

    try {
      if (!git.commitExists(before) || !git.commitExists(after)) {
        const warning = `Unable to resolve commits ${before}..${after}; failing open to run benchmarks-walltime`
        return {
          runWalltime: true,
          reason: warning,
          warning,
        }
      }

      const files = git.changedFiles(before, after)
      if (files.length === 0) {
        return {
          runWalltime: false,
          reason: `no changed files in ${before.slice(0, 8)}..${after.slice(0, 8)}`,
        }
      }

      const count = git.commitCount(before, after)
      if (
        count === 1 &&
        git.headSubject(after).startsWith('ci: Version Packages') &&
        files.every(isVersionPackagesOnlyFile)
      ) {
        return {
          runWalltime: false,
          reason:
            'single-commit ci: Version Packages bump without lockfile/source changes',
        }
      }

      const matched = files.filter(isWalltimeRelevantFile)
      if (matched.length === 0) {
        return {
          runWalltime: false,
          reason: `no walltime-relevant files changed (${files.length} file(s) outside runtime/benchmark scope)`,
        }
      }

      const sample = matched.slice(0, 5).join(', ')
      const suffix = matched.length > 5 ? ` (+${matched.length - 5} more)` : ''
      return {
        runWalltime: true,
        reason: `matched ${matched.length}/${files.length} walltime-relevant file(s): ${sample}${suffix}`,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const warning = `Git inspection failed for ${before}..${after} (${message}); failing open to run benchmarks-walltime`
      return {
        runWalltime: true,
        reason: warning,
        warning,
      }
    }
  }

  return {
    runWalltime: false,
    reason: `unsupported event "${eventName}"`,
  }
}

/** @returns {GitInspect} */
function createGitInspect() {
  return {
    commitExists(sha) {
      try {
        execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], {
          stdio: 'ignore',
        })
        return true
      } catch {
        return false
      }
    },
    changedFiles(before, after) {
      const out = execFileSync(
        'git',
        ['diff', '--no-renames', '--name-only', before, after, '--'],
        { encoding: 'utf8' },
      )
      return out
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    },
    commitCount(before, after) {
      const out = execFileSync(
        'git',
        ['rev-list', '--count', `${before}..${after}`, '--'],
        { encoding: 'utf8' },
      )
      return Number.parseInt(out.trim(), 10)
    },
    headSubject(sha) {
      return execFileSync('git', ['log', '-1', '--format=%s', sha, '--'], {
        encoding: 'utf8',
      }).trim()
    },
  }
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
  const decision = evaluateWalltimeGate(process.env, createGitInspect())
  if (decision.warning) {
    console.log(`::warning::${decision.warning.replace(/\r?\n/g, ' ')}`)
  }
  console.log(
    `[walltime-gate] run_walltime=${decision.runWalltime} (${decision.reason})`,
  )
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `run_walltime=${decision.runWalltime}\n`,
      'utf8',
    )
  }
}
