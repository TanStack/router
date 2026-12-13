import { parseArgs } from 'node:util'
import { cpuMeasurement, cpuUsage, selectCpu } from './local-cpu-jobs.ts'
import { main, runJobs } from './with-machine.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    framework: { type: 'string' },
    testNamePattern: { type: 'string', short: 't' },
    outputFile: { type: 'string' },
    'lock-timeout': { type: 'string' },
    'max-busy': { type: 'string' },
    'load-wait': { type: 'string' },
    'allow-load': { type: 'boolean' },
  },
})
const [suite, file] = positionals
const { framework, testNamePattern, outputFile } = values

await main(() => {
  if (positionals.length > 2 || outputFile === '') {
    throw new Error(cpuUsage)
  }
  const workload = selectCpu({ suite, file, framework, testNamePattern })
  // Only pass build targets to Nx. Keep the benchmark filters out of shell commands.
  return runJobs(
    suite,
    [
      {
        phase: 'build',
        command: 'node_modules/.bin/nx',
        env: { NX_DAEMON: 'false' },
        args: [
          'run-many',
          '-p',
          workload.project,
          '-t',
          ...workload.targets,
          '--skipRemoteCache',
          '--outputStyle=summary',
        ],
      },
      cpuMeasurement(workload, outputFile),
    ],
    values['lock-timeout'],
    values,
  )
})
