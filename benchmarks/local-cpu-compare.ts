import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { validateCpu } from './local-cpu-jobs.ts'
import { validateReplicas } from './local-cpu-results.ts'
import { main, runJobs } from './with-machine.ts'

const usage = `Usage: pnpm benchmark:compare <router-core|client-nav|ssr> [file.bench.ts]
  --baseline ref --candidate ref    Git revisions (default origin/main and HEAD)
  --framework react|solid|vue       Select a client-nav or SSR framework
  --filter pattern                  Vitest test name regex (also -t, --testNamePattern)
  --replicas N                      Even number of ABBA/BAAB blocks (default 6)
  --outputFile path                 Save JSON here instead of artifacts/benchmarks/
  --json                            Print the report as JSON on stdout
  --lock-timeout minutes --max-busy percent --load-wait seconds --allow-load`

export function comparisonOptions(args: Array<string>) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      baseline: { type: 'string', default: 'origin/main' },
      candidate: { type: 'string', default: 'HEAD' },
      framework: { type: 'string' },
      filter: { type: 'string' },
      testNamePattern: { type: 'string', short: 't' },
      replicas: { type: 'string', default: '6' },
      outputFile: { type: 'string' },
      json: { type: 'boolean' },
      'lock-timeout': { type: 'string' },
      'max-busy': { type: 'string' },
      'load-wait': { type: 'string' },
      'allow-load': { type: 'boolean' },
    },
  })
  const [suite, file] = positionals
  const { baseline, candidate, framework, outputFile } = values
  if (
    !suite ||
    positionals.length > 2 ||
    !baseline ||
    !candidate ||
    outputFile === '' ||
    (values.filter !== undefined && values.testNamePattern !== undefined)
  ) {
    throw new Error(usage)
  }
  const testNamePattern = values.filter ?? values.testNamePattern
  const selection = {
    suite,
    file,
    framework,
    testNamePattern,
    baseline,
    candidate,
  }
  validateCpu(selection)
  if (testNamePattern) {
    new RegExp(testNamePattern)
  }
  const replicas = Number(values.replicas)
  validateReplicas(replicas)
  if (outputFile && existsSync(outputFile)) {
    throw new Error(`Output already exists: ${outputFile}`)
  }
  return { selection, replicas, values }
}

if (import.meta.main) {
  await main(async () => {
    const args = process.argv.slice(2)
    if (args.includes('--help')) {
      console.log(usage)
      return 0
    }
    const { selection, values } = comparisonOptions(args)
    // Keep both synchronous builds and all nested Vitest workers in the
    // reservation's process group, including during cancellation.
    return runJobs(
      `compare:${selection.suite}`,
      [
        {
          phase: 'CPU comparison',
          command: process.execPath,
          args: [join(import.meta.dirname, 'local-cpu-pairs.ts'), ...args],
        },
      ],
      values['lock-timeout'],
      values,
    )
  })
}
