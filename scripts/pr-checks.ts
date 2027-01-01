import { spawnSync } from 'node:child_process'
import timers from 'node:timers/promises'
import { parseArgs } from 'node:util'

const query = `query($number: Int!) {
  repository(owner: "TanStack", name: "router") {
    pullRequest(number: $number) {
      headRefOid
      files(first: 100) { totalCount nodes { path } }
      commits(last: 1) { nodes { commit {
        oid
        statusCheckRollup {
          state
          contexts(first: 100) {
            totalCount
            nodes {
              ... on StatusContext { context state }
              ... on CheckRun {
                name status conclusion completedAt
                checkSuite {
                  status conclusion app { slug }
                  checkRuns { totalCount }
                  workflowRun { event workflow { name } }
                }
              }
            }
          }
        }
      } } }
    }
  }
}`

type Run = {
  name: string
  status: string
  conclusion: string | null
  completedAt: string | null
  checkSuite: {
    app: { slug: string } | null
    checkRuns: { totalCount: number }
    status: string
    conclusion: string | null
    workflowRun: { event: string; workflow: { name: string } } | null
  }
}
type Check = Run | { context: string; state: string }
type Page<T> = { totalCount: number; nodes: Array<T> }
type Rollup = { state: string; contexts: Page<Check> }
type PullRequest = {
  headRefOid: string
  files: Page<{ path: string }>
  commits: {
    nodes: Array<{ commit: { oid: string; statusCheckRollup: Rollup | null } }>
  }
}

// Mirror pull_request path filters: a missing workflow isn't necessarily skipped.
function expected(files: Page<{ path: string }>) {
  const names = new Set([
    'Test',
    'Preview',
    'Version Preview',
    'Labeler',
    'autofix.ci',
    'GitHub Actions Security Analysis',
  ])
  for (const { path } of files.nodes) {
    const shared = ['.nvmrc', 'package.json', 'pnpm-lock.yaml'].includes(path)
    const pkg = path.startsWith('packages/')
    const bench = path.startsWith('benchmarks/')
    if (
      shared ||
      pkg ||
      bench ||
      path.startsWith('scripts/benchmarks/bundle-size/')
    ) {
      names.add('Bundle Size')
    }
    if (
      shared ||
      path === 'pnpm-workspace.yaml' ||
      path === '.github/workflows/benchmarks.yml' ||
      (pkg && !/\/(tests|__tests__)\/|\.test\.[^/]*$/.test(path)) ||
      (bench && !/^benchmarks\/(browser-nav|ssr-load)\//.test(path))
    ) {
      names.add('Benchmarks')
    }
    if (
      path === 'pnpm-lock.yaml' ||
      path === '.github/workflows/compiler-platforms.yml' ||
      /^packages\/(router-utils|router-generator|router-plugin|start-plugin-core)\//.test(
        path,
      )
    ) {
      names.add('Compiler Platforms')
    }
    if (/(^|\/)(skills|_artifacts)\//.test(path)) {
      names.add('Check Skills')
    }
  }
  return names
}

function workflow({ checkSuite: suite }: Run) {
  return suite.app?.slug === 'github-actions' &&
    suite.workflowRun?.event === 'pull_request'
    ? suite.workflowRun.workflow.name
    : undefined
}

function codSpeed(runs: Array<Run>, required: boolean) {
  const jobs = runs.filter((job) => workflow(job) === 'Benchmarks')
  if (!required && !jobs.length) {
    return
  }
  const shards = jobs.filter((job) => job.name.includes('CodSpeed'))
  const uploads = shards.filter((job) => job.conclusion === 'SUCCESS')
  const analysis = runs.find(
    (job) =>
      job.checkSuite.app?.slug === 'codspeed' &&
      job.name === 'CodSpeed Performance Analysis',
  )
  // A rerun keeps the previous app result on the same commit until CodSpeed publishes again.
  const fresh =
    jobs.length === jobs[0]?.checkSuite.checkRuns?.totalCount &&
    uploads.length > 0 &&
    uploads.length === shards.length &&
    uploads.every(
      (job) =>
        analysis?.completedAt &&
        job.completedAt &&
        analysis.completedAt >= job.completedAt,
    )
  const stale = analysis?.status === 'COMPLETED' && !fresh
  const result = stale
    ? 'stale'
    : (analysis?.conclusion ?? analysis?.status ?? 'missing')
  return {
    stale: stale ? analysis : undefined,
    passed: fresh && analysis?.conclusion === 'SUCCESS',
    summary: `CodSpeed: ${uploads.length}/${shards.length} uploaded, analysis ${result.toLowerCase()}`,
  }
}

function summarize(files: PullRequest['files'], rollup: Rollup | null) {
  const missing = expected(files)
  const failed: Array<string> = []
  const running: Array<string> = []
  const queued: Array<string> = []
  const checks = rollup?.contexts.nodes ?? []
  const runs = checks.filter((check) => 'name' in check)
  const speed = codSpeed(runs, missing.has('Benchmarks'))
  for (const check of checks) {
    if (check === speed?.stale) {
      continue
    }
    if ('context' in check) {
      if (check.state !== 'SUCCESS') {
        const group =
          check.state === 'PENDING' || check.state === 'EXPECTED'
            ? queued
            : failed
        group.push(check.context)
      }
      continue
    }
    const { name, status, conclusion, checkSuite: suite } = check
    const label = workflow(check)
    if (label && suite.status === 'COMPLETED') {
      const optional = label === 'Labeler' || label === 'autofix.ci'
      if (optional && suite.conclusion === 'SKIPPED') {
        missing.delete(label)
      } else if (suite.conclusion === 'SUCCESS' && conclusion === 'SUCCESS') {
        missing.delete(label === 'PR' ? name : label)
      }
    }
    if (status !== 'COMPLETED') {
      const group = status === 'IN_PROGRESS' ? running : queued
      group.push(
        label === 'Benchmarks'
          ? name.replace(/^Run | CodSpeed (simulation )?benchmark/g, '')
          : name,
      )
    } else if (
      conclusion !== 'SUCCESS' &&
      conclusion !== 'NEUTRAL' &&
      conclusion !== 'SKIPPED'
    ) {
      failed.push(`${name} (${conclusion})`)
    }
  }
  const failure =
    failed.length ||
    (!speed?.stale && rollup?.state === 'FAILURE') ||
    rollup?.state === 'ERROR'
  const pending =
    missing.size ||
    running.length ||
    queued.length ||
    rollup?.state !== 'SUCCESS' ||
    speed?.passed === false
  const active = failed.length + running.length + queued.length
  const code = failure ? 1 : pending ? 8 : 0
  const details = [
    code === 0 ? 'passed' : code === 1 ? 'failed' : 'pending',
    failed.length && failed.join(', '),
    running.length && `running: ${running.join(', ')}`,
    queued.length && `queued: ${queued.join(', ')}`,
    !active && missing.size && `waiting: ${[...missing].join(', ')}`,
    speed?.summary,
  ]
    .filter(Boolean)
    .join('; ')
  return { code, details }
}

function decode(raw: string | undefined) {
  if (!raw) {
    return
  }
  let data: PullRequest | null
  try {
    data = JSON.parse(raw)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return
    }
    throw error
  }
  const commit = data?.commits?.nodes?.[0]?.commit
  if (
    data?.headRefOid &&
    commit?.oid &&
    data.files?.nodes?.every((file) => file?.path) &&
    (commit.statusCheckRollup === null ||
      commit.statusCheckRollup?.contexts?.nodes?.every(
        (check) =>
          check &&
          ('context' in check
            ? check.context && check.state
            : check.name && check.status && check.checkSuite),
      ))
  ) {
    return { head: data.headRefOid, files: data.files, commit }
  }
  return
}

function gh(args: Array<string>, timeout: number) {
  const result = spawnSync('gh', ['api', ...args], {
    encoding: 'utf8',
    timeout,
    killSignal: 'SIGKILL',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  return result.status === 0 ? result.stdout.trim() : undefined
}

function options(args: Array<string>) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: { watch: { type: 'string' }, head: { type: 'string' } },
    })
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error
    }
    return
  }
}

export async function run(
  args: Array<string>,
  read = gh,
  log = (line: string) => console.log(line),
) {
  const { positionals, values } = options(args) ?? {
    positionals: [],
    values: {},
  }
  const [pr] = positionals
  let head = values.head
  const seconds = Number(values.watch)
  if (
    !pr ||
    positionals.length !== 1 ||
    !/^[1-9]\d*$/.test(pr) ||
    (head !== undefined && !/^[a-f0-9]{40}$/.test(head)) ||
    (values.watch !== undefined &&
      (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400))
  ) {
    log(
      'Usage: node scripts/pr-checks.ts <pr> [--head <full-sha>] [--watch <seconds:1-86400>]',
    )
    return 2
  }
  const end = Date.now() + (seconds || 30) * 1000
  const request = (args: Array<string>) => {
    const left = end - Date.now()
    return left > 0 ? read(args, Math.min(left, 20_000)) : undefined
  }
  let last = ''
  while (Date.now() < end) {
    const raw = request([
      'graphql',
      '-f',
      `query=${query}`,
      '-F',
      `number=${pr}`,
      '--jq',
      '.data.repository.pullRequest',
    ])
    const data = decode(raw)
    let line = 'gh read failed'
    let code = 2
    if (data) {
      head ??= data.head
      const { files, commit } = data
      if (data.head !== head || commit.oid !== head) {
        log(
          `#${pr} head changed or stale checks: pinned ${head}, head ${data.head}, checks ${commit.oid}`,
        )
        return 2
      }
      const contexts = commit.statusCheckRollup?.contexts
      if (
        files.totalCount !== files.nodes.length ||
        (contexts && contexts.totalCount !== contexts.nodes.length)
      ) {
        log(`#${pr} ${head}: incomplete file or check list (limit 100)`)
        return 2
      }
      const result = summarize(files, commit.statusCheckRollup)
      const current =
        result.code === 8
          ? head
          : request([`repos/TanStack/router/pulls/${pr}`, '--jq', '.head.sha'])
      if (current && current !== head) {
        log(`#${pr} head changed: ${head} -> ${current}`)
        return 2
      }
      if (current) {
        code = result.code
        line = result.details
      }
    }
    if (Date.now() >= end) {
      break
    }
    if (code === 2 && seconds) {
      line += '; retrying'
    }
    if (line !== last) {
      log(`#${pr} ${head ?? '(not pinned)'}: ${line}`)
      last = line
    }
    if (!seconds || code === 0 || code === 1) {
      return code
    }
    await timers.setTimeout(Math.min(15_000, end - Date.now()))
  }
  log(`#${pr} ${head ?? '(not pinned)'}: timed out`)
  return 2
}

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2))
}
