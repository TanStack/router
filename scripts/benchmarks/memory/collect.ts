import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

const runQuery = `
  query FetchLocalRun($runId: String!) {
    repository(owner: "TanStack", name: "router") {
      run(id: $runId) {
        id status url
        results {
          id value
          benchmark { name executor uri }
          resultIssues { id }
          valgrind { timeDistribution { ir l1m llm sys } }
          walltime { iterations stdev totalTime }
          memory { peakMemory totalAllocated allocCalls }
        }
      }
    }
  }`

const comparisonQuery = `
  query CompareRuns($baseRunId: String!, $headRunId: String!) {
    repository(owner: "TanStack", name: "router") {
      paginatedCompareRuns(baseRunId: $baseRunId, headRunId: $headRunId) {
        baseRun { id status }
        headRun { id status }
        resultComparisons {
          benchmark { name executor uri }
          value category status
          result { id resultIssues { id } }
          baseResult { id }
          comparisonIssues { id }
        }
      }
    }
  }`

interface Benchmark {
  name: string
  executor: string
  uri: string
}

interface Repository {
  run?: { results: Array<{ id: string; benchmark: Benchmark }> }
  paginatedCompareRuns?: {
    baseRun: { id: string; status: string }
    resultComparisons: Array<{
      benchmark: Benchmark
      result: { id: string }
      baseResult: { id: string }
      comparisonIssues: Array<{ id: string }>
    }>
  }
}

async function download(
  file: string,
  query: string,
  variables: Record<string, string>,
) {
  const response = await fetch('https://gql.codspeed.io/', {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new Error(`${file}: HTTP ${response.status}`)
  }
  const text = await response.text()
  const body: { data?: { repository?: Repository }; errors?: unknown } =
    JSON.parse(text)
  if (body?.errors || !body?.data?.repository) {
    throw new Error(`${file}: GraphQL errors or missing repository`)
  }
  writeFileSync(file, text, { flag: 'wx', mode: 0o400 })
  return body.data.repository
}

async function readRun(dir: string, runId: string, baseRunId: string) {
  const { run } = await download(join(dir, `${runId}.json`), runQuery, {
    runId,
  })
  if (!Array.isArray(run?.results)) {
    throw new Error(`${runId}: missing run results`)
  }
  const { paginatedCompareRuns: comparison } = await download(
    join(dir, `${runId}.comparison.json`),
    comparisonQuery,
    { baseRunId, headRunId: runId },
  )
  if (
    comparison?.baseRun?.id !== baseRunId ||
    comparison.baseRun.status !== 'COMPLETED'
  ) {
    throw new Error(
      `${runId}: wrong or incomplete comparison base ${baseRunId}`,
    )
  }
  const results = new Map(
    run.results
      .filter((row) => row.benchmark.executor === 'memory')
      .map((row) => [row.benchmark.name, row]),
  )
  return { runId, results, rows: comparison.resultComparisons }
}

export async function collect(args: Array<string>) {
  const [parent, base, head] = args
  if (
    args.length !== 3 ||
    !parent ||
    !base ||
    !head ||
    !/^[a-f0-9]{24}$/.test(base) ||
    !/^[a-f0-9]{24}$/.test(head) ||
    base === head
  ) {
    throw new Error(
      'Usage: node collect.ts <output-parent> <baseline-run-id> <distinct-head-run-id>',
    )
  }
  const root = realpathSync(parent)
  for (let path = root; path !== dirname(path); path = dirname(path)) {
    if (existsSync(join(path, '.git'))) {
      throw new Error('Choose an output directory outside a checkout')
    }
  }
  const dir = join(root, `${base}..${head}`)
  function requireNewPair() {
    if (existsSync(dir)) {
      throw new Error(`Snapshot already exists: ${dir}`)
    }
  }
  requireNewPair()
  const pending = mkdtempSync(join(root, '.codspeed-'))
  try {
    const baseline = await readRun(pending, base, head)
    const candidate = await readRun(pending, head, base)
    const check = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'compare.mjs'), pending, base, head],
      { encoding: 'utf8' },
    )
    if (check.status !== 0) {
      throw (
        check.error ??
        new Error(check.stderr.trim() || `compare.mjs: ${check.signal}`)
      )
    }

    // The offline validator checks workload names and measurements. The extra
    // fields here pin each comparison to the same results, not just equal peaks.
    const warnings = []
    for (const [current, other] of [
      [baseline, candidate],
      [candidate, baseline],
    ] as const) {
      for (const row of current.rows) {
        const { executor, name, uri } = row.benchmark
        if (executor !== 'memory') {
          continue
        }
        const raw = current.results.get(name)
        const prior = other.results.get(name)
        if (
          typeof uri !== 'string' ||
          !uri ||
          raw?.benchmark.uri !== uri ||
          prior?.benchmark.uri !== uri ||
          typeof raw.id !== 'string' ||
          !raw.id ||
          raw.id !== row.result?.id ||
          prior.id !== row.baseResult?.id
        ) {
          throw new Error(
            `${current.runId}: inconsistent result identity for ${name}`,
          )
        }
        if (!Array.isArray(row.comparisonIssues)) {
          throw new Error(
            `${current.runId}: missing comparison issues for ${name}`,
          )
        }
        for (const issue of row.comparisonIssues) {
          if (typeof issue?.id !== 'string' || !issue.id) {
            throw new Error(
              `${current.runId}: missing comparison issue ID for ${name}`,
            )
          }
          warnings.push(`${current.runId} ${executor} ${uri}: ${issue.id}`)
        }
      }
    }
    // Publish only a complete directory. A concurrent rename cannot replace
    // another collector's non-empty snapshot.
    requireNewPair()
    renameSync(pending, dir)
    return { dir, warnings, stdout: check.stdout, stderr: check.stderr }
  } catch (error) {
    rmSync(pending, { recursive: true })
    throw error
  }
}

if (import.meta.main) {
  try {
    const { dir, warnings, stdout, stderr } = await collect(
      process.argv.slice(2),
    )
    console.error(`Saved ${dir}`)
    for (const warning of warnings) {
      console.error(warning)
    }
    process.stderr.write(stderr)
    process.stdout.write(stdout)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
