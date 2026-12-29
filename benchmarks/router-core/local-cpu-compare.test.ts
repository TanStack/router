import assert from 'node:assert/strict'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { comparisonOptions } from '../local-cpu-compare.ts'
import { pairedCpu, readCpuReport } from '../local-cpu-results.ts'
import { calibrationResult } from '../local-cpu-selftest.ts'
import type { TestContext } from 'node:test'

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(join(tmpdir(), 'cpu-compare-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return function run(variant: string, means: Array<number>) {
    const cwd = join(root, variant)
    const outputFile = join(cwd, 'report.json')
    const testResults = means.map((mean, i) => {
      const app = join(cwd, 'scenarios', `app-${i}`, 'react')
      fs.mkdirSync(app, { recursive: true })
      const file = join(app, 'speed.bench.ts')
      fs.writeFileSync(file, '')
      const task = {
        name: 'request',
        latency: {
          mean,
          max: 10,
          rme: 0.5,
          samplesCount: mean < 1 ? 10 : 10000,
        },
      }
      return {
        name: file,
        status: 'passed',
        assertionResults: [
          {
            title: 'ssr',
            ancestorTitles: [],
            status: 'passed',
            benchmarks: [{ name: 'ssr', tasks: [task] }],
          },
        ],
      }
    })
    const report = {
      numTotalTestSuites: means.length,
      numPassedTestSuites: means.length,
      success: true,
      numFailedTestSuites: 0,
      numPendingTestSuites: 0,
      numFailedTests: 0,
      numTodoTests: 0,
      numPassedTests: means.length,
      numPendingTests: 0,
      numTotalTests: means.length,
      testResults,
    }
    return {
      report,
      read() {
        fs.writeFileSync(outputFile, JSON.stringify(report))
        return {
          cases: readCpuReport(
            { cwd, outputFile },
            { suite: 'ssr', framework: 'react' },
          ),
          cpuBusy: 0.1,
          startedAt: new Date().toISOString(),
        }
      },
    }
  }
}

test('comparison accepts the local selectors and requires balanced replicas', () => {
  const { selection, replicas } = comparisonOptions([
    'router-core',
    '--baseline',
    'origin/main',
    '--candidate',
    'HEAD',
    '--filter',
    'navigation',
    '--replicas',
    '6',
  ])
  assert.equal(selection.testNamePattern, 'navigation')
  assert.equal(replicas, 6)
  const client = [
    'client-nav',
    'react/speed.bench.ts',
    '--framework',
    'react',
    '-t',
    '^client-nav$',
  ]
  assert.equal(
    comparisonOptions(client).selection.testNamePattern,
    '^client-nav$',
  )
  assert.throws(() => comparisonOptions([...client, '--filter', 'other']))
  assert.throws(() =>
    comparisonOptions(['router-core', '--framework', 'react']),
  )
  for (const count of ['0', '3', '2.5', 'NaN']) {
    assert.throws(() => comparisonOptions(['ssr', '--replicas', count]), /even/)
  }
})

test('selftest fixes both revisions, the selection and the upper load limit', () => {
  const args = ['router-core', '--selftest']
  const { selection } = comparisonOptions(args)
  assert.equal(selection.baseline, 'HEAD')
  assert.equal(selection.candidate, 'HEAD')
  for (const extra of [
    ['navigation.bench.ts'],
    ['--baseline', 'HEAD^'],
    ['--candidate', 'main'],
    ['-t', 'A/A'],
    ['--allow-load'],
    ['--max-busy', '51'],
  ]) {
    assert.throws(() => comparisonOptions([...args, ...extra]), /selftest/)
  }
  assert.throws(() => comparisonOptions(['ssr', '--selftest']), /selftest/)
})

test('calibration requires equivalence and a measured slowdown, not just lack of significance', async (t) => {
  const run = fixture(t)
  async function calibrate(same: Array<number>, extra: number) {
    const { comparisons } = await pairedCpu(6, async (variant, replica) => {
      const arm = run(
        variant,
        variant === 'baseline'
          ? [1, 1]
          : [same[replica % 2]!, extra + replica / 1000],
      )
      const [a, b] = arm.report.testResults
      a!.assertionResults[0]!.title = 'A/A'
      b!.assertionResults[0]!.title = 'injected work'
      return arm.read()
    })
    return calibrationResult(comparisons)
  }
  assert.equal(await calibrate([1, 1], 2), 'passed')
  assert.match(await calibrate([0.5, 1.5], 2), /inconclusive/)
  assert.match(await calibrate([1, 1], 1), /failed/)
  assert.match(await calibrate([0.5, 1.5], 1), /failed/)
})

test('pair by file and case, weighting processes equally regardless of order or sample count', async (t) => {
  const run = fixture(t)
  let index = 0
  const { comparisons, runs } = await pairedCpu(6, async (variant, replica) => {
    const position = index++ % 4
    const drift = position < 2 ? 0.2 : -0.2
    const change = variant === 'candidate' ? 0.1 + replica / 1000 : 0
    const arm = run(variant, [1 + drift + change, 0.01])
    if (position === 1 || position === 2) {
      arm.report.testResults.reverse()
    }
    return arm.read()
  })
  assert.equal(
    runs.map((r) => (r.variant === 'baseline' ? 'A' : 'B')).join(''),
    'ABBABAAB'.repeat(3),
  )
  const [changed, control] = comparisons
  assert.equal(changed!.replicas, 6)
  assert.equal(changed!.baseline, 1)
  assert.ok(Math.abs(changed!.delta - 0.1035) < 1e-10)
  assert.ok(changed!.low > 0.1 && changed!.high < 0.107)
  assert.equal(changed!.verdict, 'slower')
  assert.equal(control!.verdict, 'same')
  assert.equal(runs[0]!.cases[0]!.latency.rme, 0.5)
  assert.equal(runs[0]!.cases[0]!.latency.samplesCount, 10000)
})

test('Holm keeps a marginal result inconclusive across cases', async (t) => {
  const run = fixture(t)
  const { comparisons } = await pairedCpu(6, async (variant) =>
    run(variant, [variant === 'baseline' ? 0.1 : 0.2, 1]).read(),
  )
  assert.equal(comparisons[0]!.p, 0.03125)
  assert.equal(comparisons[0]!.verdict, 'inconclusive')
})

test('rejects a changed task identity even if the case count matches', async (t) => {
  const run = fixture(t)
  await assert.rejects(
    pairedCpu(2, async (variant) => {
      const arm = run(variant, [1])
      if (variant === 'candidate') {
        arm.report.testResults[0]!.assertionResults[0]!.benchmarks[0]!.name =
          'other'
      }
      return arm.read()
    }),
    /Unmatched benchmark.*candidate/,
  )
})

test('rejects missing files, partial reports, duplicate tasks and invalid timing data', (t) => {
  const run = fixture(t)
  const { read, report } = run('baseline', [1, 2])
  const file = report.testResults.pop()!
  assert.throws(read, /Missing benchmark files/)
  report.testResults.push(file)
  report.numTotalTests++
  assert.throws(read, /incomplete/)
  report.numTotalTests--
  report.numPassedTestSuites--
  assert.throws(read, /incomplete/)
  report.numPassedTestSuites++
  const assertion = file.assertionResults[0]!
  assertion.status = 'skipped'
  assert.throws(read, /Unexpected test result/)
  assertion.status = 'passed'
  const tasks = assertion.benchmarks[0]!.tasks
  const task = tasks.pop()!
  assert.throws(read, /Missing tasks/)
  tasks.push(task, task)
  assert.throws(read, /Duplicate/)
  tasks.pop()
  const valid = task.latency
  for (const invalid of [
    { mean: 0 },
    { max: 0 },
    { rme: NaN },
    { samplesCount: 1.5 },
  ]) {
    task.latency = { ...valid, ...invalid }
    assert.throws(read, /Invalid latency/)
  }
})
