import { spawnSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    framework: { type: 'string' },
    testNamePattern: { type: 'string', short: 't' },
    outputFile: { type: 'string' },
  },
})
const [suite, input] = positionals
const frameworks = ['react', 'solid', 'vue']
const { framework, testNamePattern, outputFile } = values

function fail(message, code = 1) {
  console.error(message)
  process.exit(code)
}

if (
  !['router-core', 'client-nav', 'ssr'].includes(suite) ||
  positionals.length > 2 ||
  testNamePattern === '' ||
  outputFile === '' ||
  (framework !== undefined &&
    (suite === 'router-core' || !frameworks.includes(framework)))
) {
  fail(
    'Usage: pnpm benchmark:<router-core|client-nav|ssr> [file.bench.ts] [--framework react|solid|vue] [-t pattern] [--outputFile results.json]',
  )
}

const cwd = resolve('benchmarks', suite)
let project = `@benchmarks/${suite}`
let targets =
  suite === 'router-core'
    ? ['build']
    : (framework ? [framework] : frameworks).map((name) => `build:${name}`)
let config = framework ? `vitest.${framework}.config.ts` : 'vitest.config.ts'
const filters = []
if (input !== undefined) {
  const file = resolve(input).startsWith(cwd + sep)
    ? resolve(input)
    : resolve(cwd, input)
  const path = relative(cwd, file).split(sep).join('/')
  const app =
    /^(?:scenarios\/([\w-]+)\/)?(react|solid|vue)\/[^/]+\.bench\.ts$/.exec(path)
  if (
    !(suite === 'router-core' ? /^[^/]+\.bench\.ts$/.test(path) : app) ||
    (framework && framework !== app[2]) ||
    !statSync(file, { throwIfNoEntry: false })?.isFile()
  ) {
    fail(`No benchmark file matched ${input} in ${project}`)
  }
  filters.push(file)
  if (app) {
    const [, scenario, adapter] = app
    config = join(dirname(file), 'vite.config.ts')
    if (scenario || suite === 'ssr') {
      project += scenario ? `-${scenario}-${adapter}` : `-${adapter}`
      targets = [suite === 'ssr' ? 'build:ssr' : 'build:client']
    } else {
      targets = [`build:${adapter}`]
    }
  }
}

function run(command, args, directory, env) {
  const { error, status, signal } = spawnSync(
    `node_modules/.bin/${command}`,
    args,
    {
      cwd: directory,
      env,
      stdio: 'inherit',
    },
  )
  if (error) {
    throw error
  }
  if (status !== 0) {
    fail(`${command} failed (${signal ?? status})`, status ?? 1)
  }
}

// Only pass build targets to Nx. Keep the benchmark filters out of shell commands.
run(
  'nx',
  [
    'run-many',
    '-p',
    project,
    '-t',
    ...targets,
    '--skipRemoteCache',
    '--outputStyle=summary',
  ],
  process.cwd(),
  {
    ...process.env,
    NX_DAEMON: 'false',
  },
)
run(
  'vitest',
  [
    'bench',
    '--run',
    '--mode',
    'benchmark',
    '--no-file-parallelism',
    '--config',
    config,
    '--reporter=minimal',
    // The minimal reporter otherwise hides Vitest's warnings from passing benchmarks.
    '--disableConsoleIntercept',
    `--reporter=${join(import.meta.dirname, 'local-cpu-reporter.mjs')}`,
    ...filters,
    ...(testNamePattern !== undefined
      ? [`--testNamePattern=${testNamePattern}`]
      : []),
    ...(outputFile
      ? ['--reporter=json', `--outputFile.json=${resolve(outputFile)}`]
      : []),
  ],
  cwd,
  { ...process.env, NODE_ENV: 'production' },
)
