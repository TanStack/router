import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import test from 'node:test'
import { BENCHMARK_NAME, benchmarkRow } from './history-data.mjs'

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

test('renders a concise message when no measured scenario changed', async () => {
  const current = currentJson([metric('react-router.minimal', 1_000)])
  const report = await generateReport({ current, baseline: current })

  assert.equal(
    report,
    '<!-- bundle-size-benchmark -->\n## Bundle Size Benchmarks\n\nThis pull request does not affect bundle size in any measured scenario.\n',
  )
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

test('labels a reused published baseline and trends through it', async () => {
  const base = 'b'.repeat(40)
  const app = metric('app', 1_000)
  const report = await generateReport({
    current: currentJson([metric('app', 1_100)]),
    baseline: { source: 'history', sha: base, metrics: [app] },
    history: {
      entries: {
        [BENCHMARK_NAME]: [
          {
            commit: { id: 'c'.repeat(40) },
            date: 1,
            benches: [benchmarkRow(metric('app', 900))],
          },
          { commit: { id: base }, date: 2, benches: [benchmarkRow(app)] },
        ],
      },
    },
  })

  assert.match(report, /Baseline source: `history:bbbbbbbbbbbb`/)
  assert.match(report, /`app` \| Initial \| [^|]*\(\+300&nbsp;B\).*`▁▅█`/)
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
