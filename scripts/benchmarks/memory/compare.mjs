import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const scenarios = [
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
]
const workloads = new Set(
  scenarios.flatMap((name) =>
    ['react', 'solid', 'vue'].map((framework) => `mem ${name} (${framework})`),
  ),
)
const measuredCategories = new Set([
  'Untouched',
  'Improvement',
  'Regression',
  'Acknowledged',
  'New',
])

function readExport(file) {
  const response = JSON.parse(readFileSync(file, 'utf8'))
  if (response.errors?.length || !response.data?.repository) {
    throw new Error(`${file}: missing data or GraphQL errors`)
  }
  return response.data.repository
}

function indexMemory(rows, source) {
  if (!Array.isArray(rows)) {
    throw new Error(`${source}: missing results`)
  }
  const byName = new Map()
  for (const row of rows) {
    const { name, executor } = row.benchmark
    if (executor !== 'memory') {
      if (row.memory != null || workloads.has(name)) {
        throw new Error(`${source}: wrong executor for ${name}`)
      }
      continue
    }
    if (row.valgrind != null || row.walltime != null) {
      throw new Error(`${source}: mixed executors for ${name}`)
    }
    if (!workloads.has(name) || byName.has(name)) {
      throw new Error(`${source}: unexpected or duplicate workload ${name}`)
    }
    byName.set(name, row)
  }
  for (const name of workloads) {
    if (!byName.has(name)) {
      throw new Error(`${source}: missing ${name}`)
    }
  }
  return byName
}

function readRun(dir, id) {
  const { run } = readExport(join(dir, `${id}.json`))
  const { paginatedCompareRuns: comparison } = readExport(
    join(dir, `${id}.comparison.json`),
  )
  if (
    run?.id !== id ||
    run.url !== `https://app.codspeed.io/TanStack/router/runs/${id}` ||
    comparison?.headRun?.id !== id
  ) {
    throw new Error(`${id}: run ID, repository or comparison head mismatch`)
  }
  for (const { status } of [run, comparison.headRun]) {
    if (status !== 'COMPLETED') {
      throw new Error(`${id}: run status ${status}`)
    }
  }

  const results = indexMemory(run.results, id)
  // FetchLocalRun has no skipped marker. Check each run as a comparison head;
  // never use the comparison's baseline or efficiency as a measurement.
  const evidence = indexMemory(comparison.resultComparisons, `${id} comparison`)
  for (const [name, row] of results) {
    const { category, status, result, value } = evidence.get(name)
    if (
      !measuredCategories.has(category) ||
      !['NoChange', 'Improvement', 'Regression', 'New'].includes(status) ||
      !result
    ) {
      throw new Error(`${id}: ${name} not comparable (${category}, ${status})`)
    }
    for (const issues of [row.resultIssues, result.resultIssues]) {
      if (!Array.isArray(issues)) {
        throw new Error(`${id}: ${name} missing result issues`)
      }
      for (const issue of issues) {
        if (issue.id !== 'CallgraphGenerationFailure') {
          throw new Error(`${id}: ${name} result issue: ${issue.id}`)
        }
      }
    }
    for (const key of ['peakMemory', 'totalAllocated', 'allocCalls']) {
      const raw = row.memory?.[key]
      if (
        typeof raw !== 'string' ||
        !/^[1-9]\d*$/.test(raw) ||
        !Number.isSafeInteger(Number(raw))
      ) {
        throw new Error(`${id}: ${name} invalid ${key}`)
      }
    }
    if (row.value !== Number(row.memory.peakMemory) || value !== row.value) {
      throw new Error(`${id}: ${name} inconsistent peak bytes`)
    }
  }
  return results
}

function growth(base, head) {
  const percent = ((Number(head) - Number(base)) / Number(base)) * 100
  return `${base} -> ${head} (${percent > 0 ? '+' : ''}${percent.toFixed(2)}%)`
}

function main(dir, baseId, headId, ...extra) {
  if (
    extra.length ||
    ![baseId, headId].every((id) => /^[a-f0-9]{24}$/.test(id)) ||
    baseId === headId
  ) {
    throw new Error(
      'Usage: node compare.mjs <dir> <baseline-run-id> <distinct-head-run-id>',
    )
  }
  const base = readRun(dir, baseId)
  const head = readRun(dir, headId)
  console.error(
    'Check the harness and environment separately. Exports do not prove per-counter origin.',
  )
  console.log(`baseline ${baseId} -> head ${headId}`)
  console.log('workload\tpeak B\tallocated B\tallocation calls')
  for (const name of workloads) {
    const a = base.get(name).memory
    const b = head.get(name).memory
    console.log(
      [
        name,
        growth(a.peakMemory, b.peakMemory),
        growth(a.totalAllocated, b.totalAllocated),
        growth(a.allocCalls, b.allocCalls),
      ].join('\t'),
    )
  }
}

try {
  main(...process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
