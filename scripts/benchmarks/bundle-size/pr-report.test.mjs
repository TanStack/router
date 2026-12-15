import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'
import { BENCHMARK_NAME, benchmarkRow } from './history-data.mjs'
import {
  associatedPR,
  exactBaseline,
  readComparison,
  readSnapshot,
  render,
} from './pr-ci.mjs'
import { SCENARIOS } from './measure.mjs'
import { upsert } from '../common/upsert-pr-comment.mjs'

const execFileAsync = promisify(execFile)
const reportScript = fileURLToPath(new URL('./pr-report.mjs', import.meta.url))
const historyScript = fileURLToPath(new URL('./history.mjs', import.meta.url))

function metric(id, gzipBytes, overrides = {}) {
  return {
    id,
    gzipBytes,
    rawBytes: gzipBytes * 3,
    initialRawBytes: gzipBytes * 3 - 30,
    brotliBytes: gzipBytes - 100,
    initialBrotliBytes: gzipBytes - 110,
    initialGzipBytes: gzipBytes - 10,
    ...overrides,
  }
}

function legacyBench(value) {
  return {
    name: value.id,
    value: value.gzipBytes,
    extra: `raw=${value.rawBytes}; brotli=${value.brotliBytes}; initial_gzip=${value.initialGzipBytes}`,
  }
}

async function generateReport({ current, baseline, history, baseSha }) {
  const fixtureDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'bundle-size-pr-report-'),
  )

  try {
    const currentPath = path.join(fixtureDir, 'current.json')
    const outputPath = path.join(fixtureDir, 'report.md')
    const args = [
      reportScript,
      '--current',
      currentPath,
      '--output',
      outputPath,
    ]

    await fs.writeFile(currentPath, JSON.stringify(current))

    if (baseline) {
      const baselinePath = path.join(fixtureDir, 'baseline.json')
      await fs.writeFile(baselinePath, JSON.stringify(baseline))
      args.push('--baseline', baselinePath)
    }

    if (history) {
      const historyPath = path.join(fixtureDir, 'history.json')
      await fs.writeFile(historyPath, JSON.stringify(history))
      args.push('--history', historyPath)
    }

    if (baseSha) {
      args.push('--base-sha', baseSha)
    }

    await execFileAsync(process.execPath, args)
    return await fs.readFile(outputPath, 'utf8')
  } finally {
    await fs.rm(fixtureDir, { recursive: true, force: true })
  }
}

function currentJson(metrics) {
  return {
    benchmarkName: BENCHMARK_NAME,
    measuredAt: '2026-07-19T09:45:56.787Z',
    sha: '126aa13f296b1234',
    metrics,
  }
}

function snapshot(sha, size) {
  return {
    schemaVersion: 1,
    sha,
    measuredAt: '2026-07-19T09:45:56.787Z',
    metrics: [metric('react-router.minimal', size)],
  }
}

test('CI compares adjacent heads through a two-commit layer and its reversal', async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'bundle-stack-'))
  t.after(() => fs.rm(cwd, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.invalid')
  git('config', 'commit.gpgsign', 'false')
  function commit(message) {
    git('commit', '-q', '--allow-empty', '-m', message)
    return git('rev-parse', 'HEAD')
  }
  const main = commit('main')
  const first = commit('first')
  commit('part one')
  const second = commit('part two')
  const third = commit('reverse second')
  const merge = commit('synthetic merge')
  function report(ref, base, head, before, after, candidate = head) {
    const pr = {
      number: 42,
      base: { ref, sha: base },
      head: { ref: 'topic', sha: head },
    }
    const raw = JSON.stringify({
      number: 42,
      base: ref,
      head: 'topic',
      baseSha: base,
      headSha: head,
      merge,
      baseline: typeof before === 'number' ? snapshot(base, before) : before,
      current: snapshot(candidate, after),
    })
    return render(pr, readComparison(pr, raw), cwd, cwd)
  }
  assert.throws(
    () => report('main', main, first, 'a'.repeat(40), 1100, merge),
    /history revision/,
  )
  assert.match(report('main', main, first, 1000, 1100, merge), /main → merge/)
  assert.throws(() => report('main', main, first, 1000, 1100), /Invalid/)
  const middle = report('first', first, second, 1100, 1110)
  assert.match(middle, /parent → head/)
  assert.match(middle, /Initial .*?\(\+30&nbsp;B\).*`▁█`/)
  assert.match(
    report('second', second, third, 1110, 1100),
    /Initial .*?\(-30&nbsp;B\).*`█▁`/,
  )
  assert.throws(
    () => report('advanced', third, second, 1100, 1110),
    /Restack or rebase/,
  )
  assert.throws(
    () => report('missing', first, 'b'.repeat(40), 1100, 1110),
    /Pinned commit .* unavailable/,
  )
  const remote = path.join(cwd, 'remote.git')
  git('clone', '-q', '--bare', '.', remote)
  git('remote', 'add', 'origin', remote)
  const remoteHead = git(
    '--git-dir',
    remote,
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.invalid',
    'commit-tree',
    `${second}^{tree}`,
    '-p',
    second,
    '-m',
    'remote only',
  )
  git('--git-dir', remote, 'update-ref', 'refs/heads/topic', remoteHead)
  assert.match(
    report('second', second, remoteHead, 1110, 1100),
    /parent → head/,
  )
  assert.throws(
    () => report('first', first, second, 1100, 1110, merge),
    /Invalid/,
  )

  const data = 'benchmarks/bundle-size/data.js'
  await fs.mkdir(path.join(cwd, path.dirname(data)), { recursive: true })
  const history = {
    entries: {
      [BENCHMARK_NAME]: [
        {
          commit: { id: main },
          benches: SCENARIOS.map(({ id }) => benchmarkRow(metric(id, 1000))),
        },
        {
          commit: { id: main.slice(0, 12) },
          benches: [benchmarkRow(metric('react-router.minimal', 900))],
        },
      ],
    },
  }
  await fs.writeFile(
    path.join(cwd, data),
    `window.BENCHMARK_DATA = ${JSON.stringify(history)};`,
  )
  git('add', '-f', data)
  const pages = commit('history')
  await fs.writeFile(path.join(cwd, data), '{"entries":{}}')
  git('add', '-f', data)
  git('update-ref', 'refs/remotes/origin/gh-pages', commit('chart evicts base'))
  const exact = report('main', main, first, pages, 1100, merge)
  assert.match(exact, /history:.*\n.*Dashboard/)
  assert.match(exact, /Initial .*?\(\+300&nbsp;B\)/)
  assert.throws(() => report('parent', main, second, pages, 1100), /Invalid/)
})

test('CI requires complete exact history and bounded typed snapshot data', () => {
  const sha = 'a'.repeat(40)
  const good = snapshot(sha, 1000)
  const history = (id, row) => ({
    entries: { [BENCHMARK_NAME]: [{ commit: { id }, benches: [row] }] },
  })
  const row = benchmarkRow(good.metrics[0])
  assert.equal(exactBaseline(history(sha, row), sha), undefined)
  assert.equal(
    exactBaseline(history(sha, { ...row, extra: '' }), sha),
    undefined,
  )
  const app = good.metrics[0]
  for (const invalid of [
    { sha: 'b'.repeat(40) },
    { schemaVersion: 2 },
    { measuredAt: '2026-07-19\n@someone' },
    { metrics: [app, app] },
    { metrics: [] },
    { metrics: [{ ...app, id: ['app'] }] },
    { metrics: [{ ...app, id: 'app` | @someone' }] },
    { metrics: [{ ...app, rawBytes: -1 }] },
    { metrics: [{ ...app, gzipBytes: '1000' }] },
    { metrics: [{ ...app, initialBrotliBytes: 0.5 }] },
    { metrics: [{ ...app, initialRawBytes: Number.MAX_SAFE_INTEGER + 1 }] },
    { metrics: [{ ...app, brotliBytes: undefined }] },
    { body: 'untrusted Markdown' },
  ]) {
    assert.throws(() => readSnapshot({ ...good, ...invalid }, sha), /Invalid/)
  }
  assert.throws(() => readComparison({}, ' '.repeat(65537)), /oversized/)
})

test('only a current same-repository PR can update its own Actions comment', async () => {
  const repo = { id: 123 }
  const base = { repo, ref: 'main', sha: 'base' }
  const head = { repo, ref: 'feature', sha: 'head' }
  const pr = {
    number: 42,
    state: 'open',
    base,
    head,
    merge_commit_sha: 'merge',
  }
  const body = '<!-- bundle-size-benchmark -->\n## Bundle Size Benchmarks'
  const bot = { id: 41898282, login: 'github-actions[bot]' }
  const calls = []
  async function post(
    original,
    live,
    comments = [],
    measuredBase = base.sha,
    tip = live.base.sha,
  ) {
    calls.length = 0
    await upsert(
      original,
      repo,
      {
        candidate: original.base.ref === 'main' ? 'merge' : 'head',
        baseSha: measuredBase,
      },
      body,
      async (path, method, text) => {
        calls.push([path, method, text])
        if (path === 'git/commits/merge') {
          return { parents: [{ sha: 'base' }, { sha: 'head' }] }
        }
        if (path === `git/ref/heads/${original.base.ref}`) {
          return { object: { sha: tip } }
        }
        return path === 'pulls/42' ? live : comments
      },
    )
  }
  const fork = { ...pr, head: { ...head, repo: { id: 456 } } }
  const run = {
    event: 'pull_request',
    conclusion: 'success',
    path: '.github/workflows/bundle-size.yml',
    workflow_id: 876,
    repository: repo,
    head_repository: repo,
    head_sha: head.sha,
    head_branch: head.ref,
    pull_requests: [pr],
  }
  const associated = (changes) =>
    associatedPR({
      repository: repo,
      workflow: { id: 876, path: run.path },
      workflow_run: { ...run, ...changes },
    })
  assert.equal(associated({}), pr)
  for (const invalid of [
    { head_repository: fork.head.repo },
    { pull_requests: [fork] },
    { pull_requests: [pr, pr] },
    { head_sha: 'changed' },
    { workflow_id: 877 },
    { path: '.github/workflows/other.yml' },
  ]) {
    assert.throws(() => associated(invalid), /same-repository/)
  }
  await assert.rejects(post(fork, pr), /same-repository/)
  assert.equal(calls.length, 0)
  for (const changed of [
    fork,
    { state: 'closed' },
    { head: { ...head, sha: 'rebased' } },
    { base: { ...base, sha: 'advanced' } },
    { base: { ...base, ref: 'retargeted' } },
    { merge_commit_sha: 'different' },
  ]) {
    await post(pr, { ...pr, ...changed })
    assert.equal(
      calls.some(([, method]) => method),
      false,
    )
  }
  const unrelated = [
    { user: { id: 1 }, body, id: 1 },
    { user: bot, body: `quoted: ${body}`, id: 2 },
  ]
  await post(pr, pr, unrelated)
  assert.deepEqual(calls.at(-1), ['issues/42/comments', 'POST', body])
  // GitHub can retain the original base SHA on both the PR and run after main advances.
  const stale = { ...pr, base: { ...base, sha: 'older' } }
  await post(stale, stale, [], 'base', 'base')
  assert.deepEqual(calls.at(-1), ['issues/42/comments', 'POST', body])
  await post(stale, stale, [], 'older', 'older')
  assert.equal(
    calls.some(([, method]) => method),
    false,
  )
  const stack = { ...pr, base: { ...base, ref: 'parent' } }
  await post(stack, stack, [], 'base', 'advanced')
  assert.equal(
    calls.some(([, method]) => method),
    false,
  )
  await post(stack, { ...stack, merge_commit_sha: 'new synthetic merge' }, [
    ...unrelated,
    { user: bot, body, id: 3 },
  ])
  assert.deepEqual(calls.at(-1), ['issues/comments/3', 'PATCH', body])
})

test('a retarget during the branch lookup suppresses the comment even at identical SHAs', async () => {
  const repo = { id: 123 }
  const pr = {
    number: 42,
    state: 'open',
    base: { repo, ref: 'parent', sha: 'base' },
    head: { repo, ref: 'topic', sha: 'head' },
  }
  let live = pr
  await upsert(
    pr,
    repo,
    { candidate: 'head', baseSha: 'base' },
    '<!-- bundle-size-benchmark -->\n## Bundle Size Benchmarks',
    async (path, method) => {
      assert.equal(method, undefined, 'must not write after a retarget')
      if (path === 'git/ref/heads/parent') {
        live = { ...pr, base: { ...pr.base, ref: 'other' } }
        return { object: { sha: 'base' } }
      }
      return path === 'pulls/42' ? live : []
    },
  )
})

test('renders a concise message when no measured scenario changed', async () => {
  const current = currentJson([metric('react-router.minimal', 1_000)])
  const report = await generateReport({ current, baseline: current })

  assert.match(report, /Commit: `126aa13f296b`/)
  assert.match(report, /Baseline source: `current:126aa13f296b`/)
  assert.match(report, /does not affect bundle size/)
})

test('a missing requested base never substitutes the latest snapshot', async () => {
  const app = metric('app', 1000)
  const report = await generateReport({
    current: currentJson([app]),
    history: {
      entries: {
        [BENCHMARK_NAME]: [
          { commit: { id: 'other' }, benches: [benchmarkRow(app)] },
        ],
      },
    },
    baseSha: 'missing',
  })
  assert.match(report, /Baseline source: `none`/)
  assert.match(report, /lack baseline data/)
})

test('keeps unknown initial sizes visible alongside available legacy deltas', async () => {
  const unchangedMetric = metric('react-router.minimal', 1_000)
  const baselineMetric = metric('react-router.full', 1_100)
  const current = currentJson([
    unchangedMetric,
    metric('react-router.full', 1_200),
  ])
  const history = {
    entries: {
      'Bundle Size (gzip)': [
        {
          commit: { id: 'baseline-sha' },
          benches: [legacyBench(unchangedMetric), legacyBench(baselineMetric)],
        },
      ],
    },
  }
  const report = await generateReport({
    current,
    history,
    baseSha: 'baseline-sha',
  })

  assert.match(report, /lack baseline data/)
  assert.match(
    report,
    /`react-router\.minimal` \| Initial \| 2\.9&nbsp;KiB \(n\/a\) \| 890&nbsp;B \(n\/a\) \| 990&nbsp;B \(0&nbsp;B\) \| n\/a/,
  )
  assert.match(
    report,
    /\| Scenario \| Graph \| Raw JS \| Brotli \| gzip \| Raw trend \|/,
  )
  assert.doesNotMatch(report, /Delta vs baseline|%/)
  assert.match(
    report,
    /\| Total \| 3\.5&nbsp;KiB \(\+300&nbsp;B\) \| 1\.1&nbsp;KiB \(\+100&nbsp;B\) \| 1\.2&nbsp;KiB \(\+100&nbsp;B\) \| `▁█` \|/,
  )
})

test('keeps scenarios that do not have baseline data visible', async () => {
  const current = currentJson([
    metric('react-router.minimal', 1_000),
    metric('new-scenario', 900),
  ])
  const baseline = currentJson([metric('react-router.minimal', 1_000)])
  const report = await generateReport({ current, baseline })

  assert.match(report, /lack baseline data/)
  assert.doesNotMatch(report, /`react-router\.minimal`/)
  assert.match(
    report,
    /\| `new-scenario` \| Initial \| 2\.6&nbsp;KiB \(n\/a\) \| 790&nbsp;B \(n\/a\) \| 890&nbsp;B \(n\/a\) \|/,
  )
})

test('renders scenarios when only initial Brotli changed', async () => {
  const baselineMetric = metric('react-router.minimal', 1_000)
  const current = currentJson([
    metric('react-router.minimal', 1_000, { initialBrotliBytes: 892 }),
  ])
  const baseline = currentJson([baselineMetric])
  const report = await generateReport({ current, baseline })

  assert.match(
    report,
    /\| `react-router\.minimal` \| Initial \| 2\.9&nbsp;KiB \(0&nbsp;B\) \| 892&nbsp;B \(\+2&nbsp;B\) \| 990&nbsp;B \(0&nbsp;B\) \|/,
  )
})

test('published rows round-trip mixed changes and keep initial and total trends separate', async () => {
  const id = 'react-start.rsbuild.minimal'
  const before = metric(id, 1000, {
    initialRawBytes: 2700,
    initialBrotliBytes: 800,
  })
  const after = metric(id, 1003, {
    initialRawBytes: 2710,
    rawBytes: 2868,
    initialBrotliBytes: 662,
    brotliBytes: 1024,
  })
  const other = metric('unchanged', 1010)
  const row = benchmarkRow(before)
  assert.equal(row.value, 2700)
  const history = {
    entries: {
      [BENCHMARK_NAME]: [
        {
          date: 2,
          commit: { id: 'base' },
          benches: [row, benchmarkRow(other)],
        },
      ],
      'Bundle Size (gzip)': [
        {
          date: 1,
          commit: { id: 'old' },
          benches: [legacyBench(metric(id, 1100))],
        },
      ],
    },
  }
  const report = await generateReport({
    current: currentJson([after, other]),
    history,
  })
  assert.match(report, /history:base/)
  assert.doesNotMatch(report, /`unchanged`/)
  assert.match(
    report,
    /Initial \| 2\.6&nbsp;KiB \(\+10&nbsp;B\) \| 662&nbsp;B \(-138&nbsp;B\) \| 993&nbsp;B \(\+3&nbsp;B\) \| `▁█`/,
  )
  assert.match(
    report,
    /Total \| 2\.8&nbsp;KiB \(-132&nbsp;B\) \| 1\.0&nbsp;KiB \(\+124&nbsp;B\) \| 1,003&nbsp;B \(\+3&nbsp;B\) \| `█▃▁`/,
  )

  const legacy = await generateReport({
    current: currentJson([after]),
    history,
    baseSha: 'old',
  })
  assert.match(legacy, /history:old/)
  assert.match(legacy, /Initial \| 2\.6&nbsp;KiB \(n\/a\)/)
  assert.match(legacy, /Total \| 2\.8&nbsp;KiB \(-432&nbsp;B\)/)
  assert.match(legacy, /Total .*`█▁`/)
})

test('uses a backfilled raw baseline once and keeps legacy-only scenarios', async () => {
  const before = metric('app', 1000)
  const other = metric('other', 900)
  const commit = { id: 'abcdef0123456789'.repeat(2) + 'abcdef01' }
  const history = {
    entries: {
      'Bundle Size (gzip)': [
        { date: 1, commit, benches: [legacyBench(before), legacyBench(other)] },
      ],
      [BENCHMARK_NAME]: [
        {
          date: 3,
          commit: { id: commit.id.slice(0, 12) },
          benches: [benchmarkRow(before)],
        },
      ],
    },
  }
  const report = await generateReport({
    current: currentJson([{ ...before, initialRawBytes: 2990 }, other]),
    history,
    baseSha: commit.id,
  })
  assert.match(report, /`app` \| Initial .*?\(\+20&nbsp;B\).*`▁█`/)
  assert.match(report, /Total .*`▅▅`/)
  assert.match(report, /`other` \| Initial .*890&nbsp;B \(0&nbsp;B\)/)
})

test('full reports identify missing scenarios without extending targeted runs', async () => {
  const measured = metric('measured', 1000)
  const current = currentJson([measured])
  const baseline = currentJson([measured, metric('missing', 900)])
  const report = await generateReport({ current, baseline })
  assert.match(report, /`missing` \| Initial \| n\/a \| n\/a \| n\/a \| n\/a/)
  const targeted = await generateReport({
    current: { ...current, status: { scenarioFilter: 'measured' } },
    baseline,
  })
  assert.match(targeted, /does not affect/)
})

test('a full PR base SHA finds an abbreviated-only backfill before newer snapshots', async () => {
  const baseSha = '0123456789abcdef'.repeat(2) + '01234567'
  const history = {
    entries: {
      [BENCHMARK_NAME]: [
        {
          date: 1,
          commit: { id: baseSha.slice(0, 12) },
          benches: [benchmarkRow(metric('app', 1000))],
        },
        {
          date: 3,
          commit: { id: baseSha.slice(0, 16) },
          benches: [benchmarkRow(metric('app', 1000))],
        },
        {
          date: 2,
          commit: { id: 'newer' },
          benches: [benchmarkRow(metric('app', 1300))],
        },
      ],
    },
  }
  const report = await generateReport({
    current: currentJson([metric('app', 1001)]),
    history,
    baseSha,
  })
  assert.match(report, /history:0123456789ab/)
  assert.match(report, /Initial .*?\(\+3&nbsp;B\).*`▁█`/)

  history.entries[BENCHMARK_NAME].push({
    date: 4,
    commit: { id: baseSha.slice(0, 12) + '0000' },
    benches: [benchmarkRow(metric('app', 1200))],
  })
  await assert.rejects(
    generateReport({ current: currentJson([]), history, baseSha }),
    /Ambiguous bundle-size commit/,
  )
  history.entries[BENCHMARK_NAME].splice(1, 1)
  await assert.rejects(
    generateReport({ current: currentJson([]), history, baseSha }),
    /Ambiguous bundle-size commit/,
  )
})

test('trends stop at the base commit even when it was replayed after a newer commit', async () => {
  const history = {
    entries: {
      [BENCHMARK_NAME]: [
        {
          date: Date.parse('2026-08-01'),
          commit: { id: 'tied', timestamp: '2026-08-01' },
          benches: [benchmarkRow(metric('app', 1450))],
        },
        {
          date: Date.parse('2026-08-02'),
          commit: { id: 'later', timestamp: '2026-08-02' },
          benches: [benchmarkRow(metric('app', 1300))],
        },
        {
          date: Date.parse('2026-08-03'),
          commit: { id: 'base', timestamp: '2026-08-03' },
          benches: [benchmarkRow(metric('app', 1000))],
        },
        {
          date: Date.parse('2026-08-03'),
          commit: { id: 'base', timestamp: '2026-08-01' },
          benches: [benchmarkRow(metric('app', 1000))],
        },
      ],
    },
  }
  const report = await generateReport({
    current: currentJson([metric('app', 1001)]),
    history,
    baseSha: 'base',
  })
  assert.match(report, /Initial .*?\(\+3&nbsp;B\).*`▁█`/)
  assert.match(report, /Total .*?\(\+3&nbsp;B\).*`▁█`/)
})

test('unrelated history, blank extras and absent current metrics do not invent deltas', async () => {
  const id = 'app'
  const current = currentJson([{ id, initialRawBytes: 10, rawBytes: 20 }])
  const report = await generateReport({
    current,
    history: {
      entries: {
        Other: [{ benches: [{ name: id, value: 42, extra: 'raw=11' }] }],
      },
    },
  })
  assert.match(report, /Baseline source: `none`/)
  assert.match(report, /Total \| 20&nbsp;B \(n\/a\) \| n\/a \| n\/a \| n\/a/)
  const partial = await generateReport({
    current,
    history: {
      entries: {
        'Bundle Size (gzip)': [
          {
            benches: [{ name: id, value: 100, extra: 'raw= ; initial_raw=0' }],
          },
        ],
      },
    },
  })
  assert.match(partial, /Initial \| 10&nbsp;B \(\+10&nbsp;B\)/)
  assert.match(partial, /Total \| 20&nbsp;B \(n\/a\)/)
})

test('history ranks raw changes before transfer-only changes across the series transition', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bundle-history-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'data.js')
  const before = metric('app', 1000)
  const initial = { ...before, initialRawBytes: 2969 }
  const history = {
    entries: {
      'Bundle Size (gzip)': [
        { date: 1, benches: [{ name: 'app', value: 800 }] },
        { date: 2, benches: [legacyBench(metric('app', 1046))] },
        { date: 3, commit: { id: 'base' }, benches: [legacyBench(before)] },
        { date: 4, commit: { id: 'next' }, benches: [legacyBench(initial)] },
      ],
      [BENCHMARK_NAME]: [
        { date: 6, commit: { id: 'base' }, benches: [benchmarkRow(before)] },
        { date: 7, commit: { id: 'next' }, benches: [benchmarkRow(initial)] },
        { date: 5, benches: [benchmarkRow({ ...initial, brotliBytes: 1024 })] },
      ],
    },
  }
  await fs.writeFile(
    file,
    `window.BENCHMARK_DATA = ${JSON.stringify(history)};`,
  )
  const args = [historyScript, '--history', file]
  const { stdout } = await execFileAsync(process.execPath, [...args, '--json'])
  const rows = JSON.parse(stdout)
  assert.deepEqual(
    rows.map((row) => [
      row.initialRawDelta,
      row.rawDelta,
      row.brotliDelta,
      row.delta,
    ]),
    [
      [-1, 0, 0, 0],
      [undefined, -138, -46, -46],
      [0, 0, 124, 0],
      [undefined, undefined, undefined, 246],
    ],
  )
  assert.equal(rows[0].value, 1000)
  const text = await execFileAsync(process.execPath, args)
  assert.match(text.stdout, /total raw=.*gzip=\+246 => 1046 /)

  await fs.writeFile(
    file,
    JSON.stringify({
      entries: {
        [BENCHMARK_NAME]: [
          { benches: [{ name: 'app', value: 100 }] },
          { benches: [{ name: 'app', value: 99 }] },
        ],
      },
    }),
  )
  const missing = await execFileAsync(process.execPath, args)
  assert.match(missing.stdout, /total raw=.*gzip=n\/a => n\/a /)
})
