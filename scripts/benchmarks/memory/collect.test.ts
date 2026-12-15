import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { collect } from './collect.ts'
import type { TestContext } from 'node:test'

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
].flatMap((scenario) =>
  ['react', 'solid', 'vue'].map(
    (framework) => `mem ${scenario} (${framework})`,
  ),
)

function fixture(id: string, other: string) {
  const results = workloads.map((name, i) => ({
    id: `${id}-${i}`,
    benchmark: { name, executor: 'memory', uri: `suite.ts::${name}` },
    value: 42,
    resultIssues: [],
    memory: { peakMemory: '42', totalAllocated: '100', allocCalls: '2' },
  }))
  const run = {
    id,
    status: 'COMPLETED',
    url: `https://app.codspeed.io/TanStack/router/runs/${id}`,
    results,
  }
  const paginatedCompareRuns = {
    baseRun: { id: other, status: 'COMPLETED' },
    headRun: { id, status: 'COMPLETED' },
    resultComparisons: results.map(({ benchmark, value, id: resultId }, i) => ({
      benchmark,
      value,
      category: 'Untouched',
      status: 'NoChange',
      result: { id: resultId, resultIssues: [] },
      baseResult: { id: `${other}-${i}` },
      comparisonIssues: i === 0 ? [{ id: 'HardwareChange' }] : [],
    })),
  }
  return { run, paginatedCompareRuns }
}

function setup(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'codspeed-')))
  t.after(() => rmSync(root, { recursive: true }))
  const baseline = fixture(base, head)
  const candidate = fixture(head, base)
  const responses = new Map<string, string>()
  const request = t.mock.method(
    globalThis,
    'fetch',
    (url: string, options: RequestInit) => {
      assert.equal(existsSync(join(root, `${base}..${head}`)), false)
      assert.equal(url, 'https://gql.codspeed.io/')
      assert.equal(options.redirect, 'error')
      assert.equal(options.credentials, 'omit')
      const { variables }: { variables: Record<string, string> } = JSON.parse(
        String(options.body),
      )
      const id = variables.runId ?? variables.headRunId
      const { run, paginatedCompareRuns } = id === base ? baseline : candidate
      if (!variables.runId) {
        assert.equal(variables.baseRunId, id === base ? head : base)
      }
      const repository = variables.runId ? { run } : { paginatedCompareRuns }
      const text = JSON.stringify({ data: { repository } }) + '\n'
      responses.set(`${id}${variables.runId ? '' : '.comparison'}.json`, text)
      return new Response(text)
    },
  )
  return { root, baseline, candidate, responses, request }
}

test('saves both directions unchanged, reports exact warnings and never replaces a pair', async (t) => {
  const { root, responses, candidate } = setup(t)
  candidate.run.results.reverse()
  const { dir, stdout, warnings } = await collect([root, base, head])
  assert.equal(dir, join(root, `${base}..${head}`))
  assert.match(stdout, new RegExp(`baseline ${base} -> head ${head}`))
  assert.deepEqual(
    warnings,
    [base, head].map(
      (id) => `${id} memory suite.ts::${workloads[0]}: HardwareChange`,
    ),
  )
  assert.equal(responses.size, 4)
  await assert.rejects(collect([root, base, head]), /already exists/)
  for (const [file, text] of responses) {
    assert.equal(readFileSync(join(dir, file), 'utf8'), text)
  }
})

test('rejects mutable refs, identical IDs and checkout aliases before fetching', async (t) => {
  const { root, responses } = setup(t)
  symlinkSync(import.meta.dirname, join(root, 'alias'), 'dir')
  await assert.rejects(collect([root, 'main', head]), /Usage/)
  await assert.rejects(collect([root, head, head]), /Usage/)
  await assert.rejects(collect([join(root, 'alias'), base, head]), /outside/)
  assert.equal(responses.size, 0)
})

test('rejects a wrong base, inherited results and different IDs at equal peaks', async (t) => {
  const { root, baseline, candidate } = setup(t)
  const comparison = baseline.paginatedCompareRuns
  comparison.baseRun.id = base
  await assert.rejects(collect([root, base, head]), /comparison base/)
  comparison.baseRun.id = head
  comparison.resultComparisons[0]!.category = 'Skipped'
  await assert.rejects(collect([root, base, head]), /Skipped/)
  comparison.resultComparisons[0]!.category = 'Untouched'
  candidate.run.results[0]!.id = 'stale'
  await assert.rejects(collect([root, base, head]), /identity/)
  assert.deepEqual(readdirSync(root), [])
})

test('leaves no snapshot on HTTP, GraphQL or malformed responses', async (t) => {
  const { root, request } = setup(t)
  request.mock.mockImplementationOnce(
    () => new Response(null, { status: 429 }),
    1,
  )
  await assert.rejects(collect([root, base, head]), /HTTP 429/)
  request.mock.mockImplementationOnce(() =>
    Response.json({ data: { repository: {} }, errors: [{}] }),
  )
  await assert.rejects(collect([root, base, head]), /GraphQL/)
  request.mock.mockImplementationOnce(() => new Response('not JSON'))
  await assert.rejects(collect([root, base, head]), SyntaxError)
  assert.deepEqual(readdirSync(root), [])
})
