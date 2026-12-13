import { globSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, sep } from 'node:path'
import { applyHolm, compare, mean } from './browser-nav/src/stats.ts'
import type { CpuSelection } from './local-cpu-jobs.ts'

interface Latency {
  mean: number
  max: number
  rme: number
  samplesCount: number
}

interface Measurement {
  file: string
  test: string
  group: string
  name: string
  latency: Latency
}

function entries(
  value: unknown,
  label: string,
): Array<Record<string, unknown>> {
  if (!Array.isArray(value) || !value.length) {
    throw new Error(`Missing ${label} in Vitest report`)
  }
  return value
}

function name(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('Missing name in Vitest report')
  }
  return value
}

function latency(value: unknown, id: string): Latency {
  const stats = value as Latency | undefined
  if (
    !stats ||
    !Number.isFinite(stats.mean) ||
    stats.mean <= 0 ||
    !Number.isFinite(stats.max) ||
    stats.max < stats.mean ||
    !Number.isFinite(stats.rme) ||
    stats.rme < 0 ||
    !Number.isSafeInteger(stats.samplesCount) ||
    stats.samplesCount < 2
  ) {
    throw new Error(`Invalid latency for ${id}`)
  }
  return stats
}

export function readCpuReport(
  { cwd, outputFile }: { cwd: string; outputFile: string },
  selection: CpuSelection,
) {
  const report: Record<string, unknown> = JSON.parse(
    readFileSync(outputFile, 'utf8'),
  )
  const adapter = selection.framework ?? '{react,solid,vue}'
  const files = new Set(
    selection.file
      ? [selection.file]
      : globSync(
          selection.suite === 'router-core'
            ? '*.bench.ts'
            : [`${adapter}/*.bench.ts`, `scenarios/*/${adapter}/*.bench.ts`],
          { cwd },
        ),
  )
  const pattern =
    selection.testNamePattern && new RegExp(selection.testNamePattern)
  const root = realpathSync(cwd)
  const cases = new Map<string, Measurement>()
  let passed = 0
  let skipped = 0
  const results = entries(report.testResults, 'files')
  for (const result of results) {
    const path = name(result.name)
    const file = relative(root, realpathSync(path)).split(sep).join('/')
    if (
      result.status !== 'passed' ||
      !isAbsolute(path) ||
      !files.delete(file)
    ) {
      throw new Error(`Failed, duplicate or unexpected benchmark file: ${path}`)
    }
    for (const assertion of entries(
      result.assertionResults,
      `tests in ${file}`,
    )) {
      if (!Array.isArray(assertion.ancestorTitles)) {
        throw new Error(`Missing test ancestry in ${file}`)
      }
      const test = [
        ...assertion.ancestorTitles.map(name),
        name(assertion.title),
      ].join(' > ')
      const selected = !pattern || pattern.test(test)
      if (!selected && assertion.status === 'skipped') {
        skipped++
        continue
      }
      if (!selected || assertion.status !== 'passed') {
        throw new Error(
          `Unexpected test result: ${file} > ${test} (${assertion.status})`,
        )
      }
      passed++
      for (const benchmark of entries(
        assertion.benchmarks,
        `benchmarks for ${test}`,
      )) {
        const group = name(benchmark.name)
        for (const task of entries(benchmark.tasks, `tasks for ${group}`)) {
          const identity = { file, test, group, name: name(task.name) }
          const id = JSON.stringify(identity)
          if (cases.has(id) || task.fromStore) {
            throw new Error(`Duplicate or stored measurement: ${id}`)
          }
          cases.set(id, { ...identity, latency: latency(task.latency, id) })
        }
      }
    }
  }
  if (files.size) {
    throw new Error(`Missing benchmark files: ${[...files].join(', ')}`)
  }
  if (
    !cases.size ||
    report.success !== true ||
    typeof report.numTotalTestSuites !== 'number' ||
    !Number.isSafeInteger(report.numTotalTestSuites) ||
    report.numTotalTestSuites < results.length ||
    report.numPassedTestSuites !== report.numTotalTestSuites ||
    report.numFailedTestSuites !== 0 ||
    report.numPendingTestSuites !== 0 ||
    report.numFailedTests !== 0 ||
    report.numTodoTests !== 0 ||
    report.numPassedTests !== passed ||
    report.numPendingTests !== skipped ||
    report.numTotalTests !== passed + skipped
  ) {
    throw new Error('Empty, failed or incomplete Vitest benchmark report')
  }
  return cases
}

type Variant = 'baseline' | 'candidate'

export function validateReplicas(replicas: number) {
  if (!Number.isSafeInteger(replicas) || replicas < 2 || replicas % 2) {
    throw new Error('--replicas must be an even integer of at least 2')
  }
}

export async function pairedCpu(
  replicas: number,
  measure: (
    variant: Variant,
    replica: number,
  ) => Promise<{
    cases: ReturnType<typeof readCpuReport>
    cpuBusy: number
    startedAt: string
  }>,
) {
  validateReplicas(replicas)
  const runs = []
  const series = new Map<
    string,
    {
      identity: Omit<Measurement, 'latency'>
      baseline: Array<number>
      candidate: Array<number>
    }
  >()
  for (let replica = 1; replica <= replicas; replica++) {
    const [a, b] =
      replica % 2
        ? (['baseline', 'candidate'] as const)
        : (['candidate', 'baseline'] as const)
    const pair: Record<Variant, Array<ReturnType<typeof readCpuReport>>> = {
      baseline: [],
      candidate: [],
    }
    for (const variant of [a, b, b, a]) {
      const { cases, ...info } = await measure(variant, replica)
      if (!runs.length) {
        for (const [id, { latency, ...identity }] of cases) {
          series.set(id, { identity, baseline: [], candidate: [] })
        }
      }
      if (
        !cases.size ||
        cases.size !== series.size ||
        [...cases.keys()].some((id) => !series.has(id))
      ) {
        const mismatch =
          [...series.keys()].find((id) => !cases.has(id)) ??
          [...cases.keys()].find((id) => !series.has(id))
        throw new Error(
          `Unmatched benchmark in replica ${replica} (${variant}): ${mismatch ?? 'empty report'}`,
        )
      }
      pair[variant].push(cases)
      runs.push({ replica, variant, ...info, cases: [...cases.values()] })
    }
    for (const [id, values] of series) {
      for (const variant of [a, b]) {
        values[variant].push(
          mean(pair[variant].map((cases) => cases.get(id)!.latency.mean)),
        )
      }
    }
  }
  const comparisons = [...series.values()].map(
    ({ identity, baseline, candidate }) => {
      const result = compare(baseline, candidate, { ms: 0, percent: 3 })
      if (
        result.percent === null ||
        ![result.percent, result.low, result.high].every(Number.isFinite)
      ) {
        throw new Error(
          `Invalid comparison for ${identity.file} > ${identity.name}`,
        )
      }
      return { ...identity, ...result, percent: result.percent }
    },
  )
  applyHolm(comparisons)
  return { runs, comparisons }
}
