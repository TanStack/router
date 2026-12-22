import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'

const { run }: typeof import('./pr-checks') = await import(
  import.meta.resolve('./pr-checks.ts')
)

const head = 'a'.repeat(40)
const other = 'b'.repeat(40)

function job(workflow: string, name: string, conclusion = 'SUCCESS') {
  return {
    name,
    status: 'COMPLETED',
    conclusion,
    completedAt: '2026-12-01T11:00:00Z',
    checkSuite: {
      app: { slug: 'github-actions' },
      status: 'COMPLETED',
      conclusion: 'SUCCESS',
      checkRuns: { totalCount: workflow === 'Benchmarks' ? 2 : 1 },
      workflowRun: { event: 'pull_request', workflow: { name: workflow } },
    },
  }
}

const actions = [
  job('PR', 'Test'),
  job('PR', 'Preview'),
  job('PR', 'Version Preview'),
  job('Labeler', 'labeler'),
  job('GitHub Actions Security Analysis', 'Run zizmor'),
  job('autofix.ci', 'autofix'),
]
const upload = job('Benchmarks', 'Run ssr:react CodSpeed benchmark (1/2)')
const profile = job(
  'Benchmarks',
  'Profile router-core and SSR on bare metal',
  'SKIPPED',
)
const analysis = {
  name: 'CodSpeed Performance Analysis',
  status: 'COMPLETED',
  conclusion: 'SUCCESS',
  completedAt: '2026-12-01T11:00:10Z',
  checkSuite: { app: { slug: 'codspeed' }, workflowRun: null },
}

function snapshot(
  nodes: Array<object>,
  path = 'scripts/tool.ts',
  oid = head,
  totalCount = nodes.length,
  state = 'SUCCESS',
) {
  const statusCheckRollup = {
    state,
    contexts: { nodes, totalCount },
  }
  return JSON.stringify({
    headRefOid: head,
    files: { nodes: [{ path }], totalCount: 1 },
    commits: { nodes: [{ commit: { oid, statusCheckRollup } }] },
  })
}

function check(...responses: Array<string | undefined>) {
  const lines: Array<string> = []
  const read = () => {
    assert.ok(responses.length, 'unexpected gh request')
    return responses.shift()
  }
  return {
    lines,
    execute: (...args: Array<string>) =>
      run(['123', ...args], read, (line) => lines.push(line)),
  }
}

test('empty, bot-only, incomplete or truncated checks cannot pass', async () => {
  for (const data of [
    snapshot([]),
    snapshot([analysis]),
    snapshot(actions.slice(1)),
    snapshot(actions, 'scripts/tool.ts', head, 101),
  ]) {
    assert.notEqual(await check(data).execute(), 0)
  }
})

test('reports active jobs, cancellations and failed commit statuses without payloads', async () => {
  const { execute, lines } = check(
    snapshot([
      ...actions,
      { ...job('CI', 'build'), status: 'QUEUED' },
      { ...job('CI', 'lint'), status: 'IN_PROGRESS' },
      job('CI', 'unit', 'CANCELLED'),
      { context: 'integration', state: 'ERROR', description: 'noisy payload' },
    ]),
    head,
  )
  assert.equal(await execute(), 1)
  assert.match(lines.join(), /queued: build/)
  assert.match(lines.join(), /running: lint/)
  assert.match(lines.join(), /unit \(CANCELLED\)/)
  assert.match(lines.join(), /integration/)
  assert.doesNotMatch(lines.join(), /payload/)
})

test('distinguishes path-filtered benchmarks, uploads and independent analysis', async () => {
  const base = [...actions, job('Bundle Size', 'Benchmark PR')]
  const src = 'packages/router-core/src/router.ts'
  assert.equal(await check(snapshot(base, src)).execute(), 8)
  assert.equal(
    await check(
      snapshot(base, 'packages/core/tests/a.test.ts'),
      head,
    ).execute(),
    0,
  )
  const uploaded = [...base, upload, profile]
  const waiting = check(snapshot(uploaded, src))
  assert.equal(await waiting.execute(), 8)
  assert.match(
    waiting.lines.join(),
    /CodSpeed: 1\/1 uploaded, analysis missing/,
  )
  const failed = { ...analysis, conclusion: 'FAILURE' }
  assert.equal(
    await check(snapshot([...uploaded, failed], src), head).execute(),
    1,
  )
  assert.equal(
    await check(snapshot([...uploaded, analysis], src), head).execute(),
    0,
  )
})

test('incomplete suites and results from before a rerun stay pending', async () => {
  const jobs = [...actions, upload, profile]
  assert.equal(
    await check(snapshot([...actions, upload, analysis])).execute(),
    8,
  )
  const stale = { ...analysis, completedAt: '2026-12-01T10:59:59Z' }
  assert.equal(await check(snapshot([...jobs, stale])).execute(), 8)
  const rerun = {
    ...upload,
    status: 'QUEUED',
    conclusion: null,
    completedAt: null,
  }
  const oldFailure = { ...analysis, conclusion: 'FAILURE' }
  const queued = [...actions, rerun, profile, oldFailure]
  const result = check(snapshot(queued, 'a', head, queued.length, 'FAILURE'))
  assert.equal(await result.execute(), 8)
  assert.match(result.lines.join(), /analysis stale/)
  assert.equal(
    await check(
      snapshot([...queued, job('CI', 'lint', 'FAILURE')]),
      head,
    ).execute(),
    1,
  )
})

test('invalid arguments and missing data are unverified, not CI failures', async () => {
  for (const args of [
    ['--watch'],
    ['--watch', '-1'],
    ['--other'],
    ['--head', 'short'],
  ]) {
    assert.equal(await check().execute(...args), 2)
  }
  for (const data of [
    'bad json',
    '{"files":null}',
    snapshot(actions).replace('{"path":"scripts/tool.ts"}', 'null'),
  ]) {
    assert.equal(await check(data).execute(), 2)
  }
})

test('rejects a stale rollup, a mismatched pin and a head change at confirmation', async () => {
  assert.equal(await check(snapshot(actions, 'a', other)).execute(), 2)
  assert.equal(await check(snapshot(actions)).execute('--head', other), 2)
  const changed = check(snapshot(actions), other)
  assert.equal(await changed.execute(), 2)
  assert.match(changed.lines.join(), /head changed/)
  assert.doesNotMatch(changed.lines.join(), /passed/)
})

test('watch retries failed reads but never follows a rebase', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const changed = snapshot(actions).replaceAll(head, other)
  const { execute, lines } = check(snapshot([]), undefined, changed)
  const result = execute('--watch', '60')
  t.mock.timers.tick(15_000)
  await setImmediate()
  t.mock.timers.tick(15_000)
  assert.equal(await result, 2)
  assert.match(lines.join(), /retry/i)
  assert.match(lines.join(), /head changed/)
})

test('watch can recover from a failed confirmation without declaring success early', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const green = snapshot(actions)
  const { execute, lines } = check(green, undefined, green, head)
  const result = execute('--watch', '60')
  assert.doesNotMatch(lines.join(), /passed/)
  t.mock.timers.tick(15_000)
  assert.equal(await result, 0)
  assert.match(lines.join(), /passed/)
})

test('a watch deadline bounds both sleep and gh reads', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const { execute, lines } = check(snapshot([]))
  const result = execute('--watch', '1')
  t.mock.timers.tick(1000)
  assert.equal(await result, 2)
  assert.match(lines.join(), /timed out/)
  const late = await run(
    ['123', '--watch', '1'],
    (_, timeout) => {
      assert.equal(timeout, 1000)
      t.mock.timers.tick(timeout)
      return snapshot(actions)
    },
    (line) => lines.push(line),
  )
  assert.equal(late, 2)
  assert.doesNotMatch(lines.join(), /passed/)
})
