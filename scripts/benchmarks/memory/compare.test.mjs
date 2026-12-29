import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const base = 'a'.repeat(24)
const head = 'b'.repeat(24)
const workloads = [
  'client interrupted-navigations',
  'client loader-data-retention',
  'client mount-unmount',
  'client navigation-churn',
  'client preload-churn',
  'client unique-location-churn',
  'server aborted-requests',
  'server error-paths error',
  'server error-paths not-found',
  'server error-paths redirect',
  'server error-paths unmatched',
  'server peak-large-page',
  'server request-churn',
  'server serialization-payload',
  'server server-fn-churn',
  'server streaming-peak chunked',
].flatMap((name) =>
  ['react', 'solid', 'vue'].map((framework) => `mem ${name} (${framework})`),
)

function fixture(id) {
  const results = workloads.map((name, i) => {
    const value = id === head && i === 0 ? 2048 : 1024 + i
    return {
      benchmark: { name, executor: 'memory' },
      value,
      resultIssues: [],
      valgrind: null,
      walltime: null,
      memory: {
        peakMemory: String(value),
        totalAllocated: id === head ? '3072' : '4096',
        allocCalls: '24',
      },
    }
  })
  const run = {
    id,
    status: 'COMPLETED',
    url: `https://app.codspeed.io/TanStack/router/runs/${id}`,
    results,
  }
  const comparison = {
    headRun: { id, status: 'COMPLETED' },
    resultComparisons: results.map(({ benchmark, value }) => ({
      benchmark,
      value,
      baseValue: 1024,
      change: 1024 / value - 1,
      category: value === 2048 ? 'Acknowledged' : 'Untouched',
      status: value === 2048 ? 'Regression' : 'NoChange',
      result: { resultIssues: [] },
    })),
  }
  return { run, comparison }
}

function compare(t, baseline, candidate) {
  const dir = mkdtempSync(join(tmpdir(), 'memory-compare-'))
  t.after(() => rmSync(dir, { recursive: true }))
  for (const [id, { run, comparison }] of [
    [base, baseline],
    [head, candidate],
  ]) {
    writeFileSync(
      join(dir, `${id}.json`),
      JSON.stringify({ data: { repository: { run } } }),
    )
    writeFileSync(
      join(dir, `${id}.comparison.json`),
      JSON.stringify({
        data: { repository: { paginatedCompareRuns: comparison } },
      }),
    )
  }
  return spawnSync(
    process.execPath,
    [join(import.meta.dirname, 'compare.mjs'), dir, base, head],
    { encoding: 'utf8' },
  )
}

test('pairs workloads by name and shows growth, not efficiency', (t) => {
  const candidate = fixture(head)
  candidate.run.results.reverse()
  candidate.run.results.push({
    benchmark: { name: 'router-core', executor: 'valgrind' },
    memory: null,
  })
  const { status, stdout, stderr } = compare(t, fixture(base), candidate)
  assert.equal(status, 0, stderr)
  const [pins, header, ...rows] = stdout.trim().split('\n')
  assert.equal(pins, `baseline ${base} -> head ${head}`)
  assert.equal(header, 'workload\tpeak B\tallocated B\tallocation calls')
  assert.deepEqual(
    rows.map((row) => row.split('\t')[0]),
    workloads,
  )
  assert.equal(
    rows[0],
    `${workloads[0]}\t1024 -> 2048 (+100.00%)\t4096 -> 3072 (-25.00%)\t24 -> 24 (0.00%)`,
  )
})

test('rejects incomplete or mixed data before printing', (t) => {
  for (const [mutate, message] of [
    [({ run }) => (run.id = base), /run ID/],
    [({ run }) => (run.status = 'FAILURE'), /FAILURE/],
    [({ run }) => run.results.pop(), /missing.*streaming-peak/],
    [({ run }) => (run.results[1] = run.results[0]), /duplicate/],
    [({ run }) => (run.results[0].walltime = {}), /executor/],
    [({ run }) => (run.results[0].memory.allocCalls = '0.0000'), /allocCalls/],
    [({ run }) => (run.results[0].memory.totalAllocated = null), /allocated/i],
    [({ comparison }) => (comparison.headRun.id = base), /run ID/],
    [({ comparison }) => comparison.resultComparisons.pop(), /missing/],
    [({ comparison }) => (comparison.resultComparisons[0].value = 1), /peak/],
    [
      ({ comparison }) => (comparison.resultComparisons[0].status = 'Missing'),
      /Missing/,
    ],
    [(data) => (data.comparison = null), /comparison/],
  ]) {
    const candidate = fixture(head)
    mutate(candidate)
    const { status, stdout, stderr } = compare(t, fixture(base), candidate)
    assert.notEqual(status, 0)
    assert.equal(stdout, '')
    assert.match(stderr, message)
  }
  const baseline = fixture(base)
  baseline.comparison.resultComparisons[0].category = 'Skipped'
  const { status, stdout, stderr } = compare(t, baseline, fixture(head))
  assert.notEqual(status, 0)
  assert.equal(stdout, '')
  assert.match(stderr, /Skipped/)
})
