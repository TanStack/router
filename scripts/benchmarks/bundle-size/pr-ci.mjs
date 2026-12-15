import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  BENCHMARK_NAME,
  historyEntries,
  parseMaybeDataJs,
} from './history-data.mjs'
import { metricKeys } from './metrics.mjs'
import { SCENARIOS } from './measure.mjs'
import { isCurrent, upsert } from '../common/upsert-pr-comment.mjs'

const pages = 'refs/remotes/origin/gh-pages'
const maxBytes = 64 * 1024

function readHistory(revision, cwd) {
  return parseMaybeDataJs(
    execFileSync(
      'git',
      ['show', `${revision}:benchmarks/bundle-size/data.js`],
      {
        cwd,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      },
    ),
  )
}

function checkParent({ base, head }, cwd) {
  for (const sha of [base.sha, head.sha]) {
    if (
      spawnSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd })
        .status !== 0 &&
      spawnSync(
        'git',
        ['fetch', '--no-tags', '--no-recurse-submodules', 'origin', sha],
        { cwd },
      ).status !== 0
    ) {
      throw new Error(
        `Pinned commit ${sha} unavailable. Run the comparison on the updated PR.`,
      )
    }
  }
  const { status } = spawnSync(
    'git',
    ['merge-base', '--is-ancestor', base.sha, head.sha],
    { cwd },
  )
  if (status === 1) {
    throw new Error(
      'PR head does not contain its parent. Restack or rebase before comparing bundle sizes.',
    )
  }
  if (status !== 0) {
    throw new Error('Could not verify ancestry of the pinned PR commits.')
  }
}

function validMetrics(metrics) {
  const ids = new Set()
  return (
    Array.isArray(metrics) &&
    metrics.length > 0 &&
    metrics.length <= 64 &&
    metrics.every((metric) => {
      if (
        typeof metric?.id !== 'string' ||
        !/^[a-z0-9][a-z0-9.-]{0,79}$/.test(metric.id) ||
        ids.has(metric.id)
      ) {
        return false
      }
      ids.add(metric.id)
      return (
        Object.keys(metric).length === metricKeys.length + 1 &&
        metricKeys.every(
          (key) => Number.isSafeInteger(metric[key]) && metric[key] >= 0,
        )
      )
    })
  )
}

// Build jobs are untrusted. Only this compact data shape crosses into the renderer.
export function readSnapshot(snapshot, expectedSha) {
  if (
    typeof expectedSha !== 'string' ||
    !/^[0-9a-f]{40}$/.test(expectedSha) ||
    snapshot?.schemaVersion !== 1 ||
    Object.keys(snapshot).length !== 4 ||
    snapshot.sha !== expectedSha ||
    typeof snapshot.measuredAt !== 'string' ||
    !Number.isFinite(Date.parse(snapshot.measuredAt)) ||
    new Date(snapshot.measuredAt).toISOString() !== snapshot.measuredAt ||
    !validMetrics(snapshot.metrics)
  ) {
    throw new Error('Invalid bundle-size snapshot or commit')
  }
  return snapshot
}

export function exactBaseline(history, sha) {
  // Never merge abbreviated backfills or targeted measurements into this snapshot.
  const entry = history?.entries?.[BENCHMARK_NAME]?.findLast(
    (point) =>
      point.commit?.id === sha && point.benches?.length === SCENARIOS.length,
  )
  if (!entry) {
    return undefined
  }
  const [point] = historyEntries({ entries: { [BENCHMARK_NAME]: [entry] } })
  const metrics = SCENARIOS.map(({ id }) => point.metrics.get(id))
  if (validMetrics(metrics)) {
    return { source: 'history', sha, metrics }
  }
}

export function associatedPR({ workflow_run: run, workflow, repository }) {
  const [pr] = run.pull_requests
  if (
    run.event !== 'pull_request' ||
    run.conclusion !== 'success' ||
    run.path !== '.github/workflows/bundle-size.yml' ||
    workflow.path !== run.path ||
    workflow.id !== run.workflow_id ||
    !Number.isSafeInteger(repository.id) ||
    run.repository.id !== repository.id ||
    run.head_repository?.id !== repository.id ||
    run.pull_requests.length !== 1 ||
    !Number.isSafeInteger(pr.number) ||
    pr.number <= 0 ||
    pr.base.repo?.id !== repository.id ||
    pr.head.repo?.id !== repository.id ||
    pr.head.sha !== run.head_sha ||
    pr.head.ref !== run.head_branch
  ) {
    throw new Error('Expected one same-repository bundle-size PR run')
  }
  return pr
}

function download(run) {
  const name = `bundle-size-${run.run_attempt}.json`
  const api = (endpoint) =>
    execFileSync('gh', ['api', `repos/{owner}/{repo}/actions/${endpoint}`], {
      encoding: 'utf8',
      maxBuffer: maxBytes,
    })
  const { artifacts } = JSON.parse(api(`runs/${run.id}/artifacts?name=${name}`))
  if (!artifacts.length) {
    // Skipped jobs (e.g. a title edit) and pre-rollout runs have no report.
    return undefined
  }
  const [artifact] = artifacts
  if (
    artifacts.length !== 1 ||
    artifact.name !== name ||
    artifact.workflow_run.id !== run.id ||
    artifact.size_in_bytes > maxBytes
  ) {
    throw new Error('Unexpected bundle-size artifact')
  }
  // The REST endpoint also returns unarchived v7 uploads. Never extract files.
  return api(`artifacts/${artifact.id}/zip`)
}

export function readComparison(pr, raw) {
  if (!raw || Buffer.byteLength(raw) > maxBytes) {
    throw new Error('Missing or oversized bundle-size comparison')
  }
  const data = JSON.parse(raw)
  const { base, head } = pr
  if (
    Object.keys(data).length !== 8 ||
    data.number !== pr.number ||
    data.base !== base.ref ||
    data.head !== head.ref ||
    typeof data.baseSha !== 'string' ||
    !/^[0-9a-f]{40}$/.test(data.baseSha) ||
    (base.ref !== 'main' && data.baseSha !== base.sha) ||
    data.headSha !== head.sha ||
    typeof data.merge !== 'string'
  ) {
    throw new Error('Comparison does not match the triggering PR')
  }
  readSnapshot(data.current, base.ref === 'main' ? data.merge : head.sha)
  if (base.ref === 'main' && typeof data.baseline === 'string') {
    if (!/^[0-9a-f]{40}$/.test(data.baseline)) {
      throw new Error('Invalid bundle-size history revision')
    }
  } else {
    readSnapshot(data.baseline, data.baseSha)
  }
  return data
}

export function render({ base, head }, data, dir, cwd = process.cwd()) {
  const main = base.ref === 'main'
  if (!main) {
    checkParent({ base, head }, cwd)
  }
  const currentPath = path.join(dir, 'current.json')
  const baselinePath = path.join(dir, 'baseline.json')
  const output = path.join(dir, 'pr-comment.md')
  fs.writeFileSync(currentPath, JSON.stringify(data.current))
  const args = [
    fileURLToPath(new URL('./pr-report.mjs', import.meta.url)),
    '--current',
    currentPath,
    '--base-sha',
    data.baseSha,
    '--head-sha',
    head.sha,
    '--baseline',
    baselinePath,
    '--output',
    output,
  ]
  if (main) {
    args.push(
      '--dashboard-url',
      'https://TanStack.github.io/router/benchmarks/bundle-size/',
    )
  }
  if (main && typeof data.baseline === 'string') {
    // Only read a pinned chart revision reachable from the published history.
    if (
      spawnSync('git', ['merge-base', '--is-ancestor', data.baseline, pages], {
        cwd,
      }).status !== 0
    ) {
      throw new Error(
        'Pinned history revision unavailable; rerun the measurement',
      )
    }
    const history = readHistory(data.baseline, cwd)
    const baseline = exactBaseline(history, data.baseSha)
    if (!baseline) {
      throw new Error(
        'Exact main baseline no longer available; rerun the measurement',
      )
    }
    fs.writeFileSync(baselinePath, JSON.stringify(baseline))
    const trends = path.join(dir, 'history.json')
    fs.writeFileSync(trends, JSON.stringify(history))
    args.push('--history', trends)
  } else {
    fs.writeFileSync(baselinePath, JSON.stringify(data.baseline))
  }
  execFileSync(process.execPath, args, { env: {} })
  return fs.readFileSync(output, 'utf8')
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const event = JSON.parse(
    fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'),
  )
  if (process.argv[2] === 'ancestry') {
    checkParent(event.pull_request)
  } else if (process.argv[2] === 'history') {
    const revision = execFileSync('git', ['rev-parse', '--verify', pages], {
      encoding: 'utf8',
    }).trim()
    if (exactBaseline(readHistory(revision), process.argv[3])) {
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `history=${revision}\n`)
    }
  } else if (process.argv[2] === 'summary') {
    const file = path.join(
      process.env.RUNNER_TEMP,
      `bundle-size-${process.env.GITHUB_RUN_ATTEMPT}.json`,
    )
    const data = readComparison(
      event.pull_request,
      fs.readFileSync(file, 'utf8'),
    )
    const body = render(event.pull_request, data, process.env.RUNNER_TEMP)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, body)
  } else if (process.argv[2] === 'verify') {
    const pr = associatedPR(event)
    const raw = download(event.workflow_run)
    if (raw !== undefined) {
      const data = readComparison(pr, raw)
      const candidate = data.current.sha
      if (
        await isCurrent(pr, event.repository, {
          candidate,
          baseSha: data.baseSha,
        })
      ) {
        const body = render(pr, data, process.env.RUNNER_TEMP)
        fs.appendFileSync(
          process.env.GITHUB_OUTPUT,
          `attempt=${process.env.GITHUB_RUN_ATTEMPT}\ncandidate=${candidate}\nbase=${data.baseSha}\nreport=${Buffer.from(body).toString('base64')}\n`,
        )
      }
    }
  } else if (process.argv[2] === 'post') {
    const body = Buffer.from(process.env.REPORT, 'base64').toString('utf8')
    await upsert(
      associatedPR(event),
      event.repository,
      { candidate: process.env.CANDIDATE, baseSha: process.env.BASE_SHA },
      body,
    )
  } else {
    throw new Error('Expected ancestry, history, summary, verify or post')
  }
}
