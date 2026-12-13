import { statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const frameworks = ['react', 'solid', 'vue']
export const cpuUsage =
  'Usage: pnpm benchmark:<router-core|client-nav|ssr> [file.bench.ts] [--framework react|solid|vue] [-t pattern] [--outputFile results.json] [--lock-timeout minutes] [--max-busy percent] [--load-wait seconds] [--allow-load]'

export interface CpuSelection {
  suite: string
  file?: string
  framework?: string
  testNamePattern?: string
}

export function validateCpu({
  suite,
  framework,
  testNamePattern,
}: CpuSelection) {
  if (
    !['router-core', 'client-nav', 'ssr'].includes(suite) ||
    testNamePattern === '' ||
    (framework !== undefined &&
      (suite === 'router-core' || !frameworks.includes(framework)))
  ) {
    throw new Error(cpuUsage)
  }
}

export function selectCpu(selection: CpuSelection, source = process.cwd()) {
  validateCpu(selection)
  const { suite, file: input, testNamePattern } = selection
  let { framework } = selection
  let project = `@benchmarks/${suite}`
  let targets =
    suite === 'router-core'
      ? ['build']
      : (framework ? [framework] : frameworks).map((name) => `build:${name}`)
  let config = framework ? `vitest.${framework}.config.ts` : 'vitest.config.ts'
  let file
  if (input !== undefined) {
    const cwd = resolve('benchmarks', suite)
    const path = resolve(input).startsWith(cwd + sep)
      ? resolve(input)
      : resolve(cwd, input)
    file = relative(cwd, path).split(sep).join('/')
    const app =
      /^(?:scenarios\/([\w-]+)\/)?(react|solid|vue)\/[^/]+\.bench\.ts$/.exec(
        file,
      )
    if (
      !(suite === 'router-core' ? /^[^/]+\.bench\.ts$/.test(file) : app) ||
      (framework && framework !== app?.[2]) ||
      !statSync(join(source, 'benchmarks', suite, file), {
        throwIfNoEntry: false,
      })?.isFile()
    ) {
      throw new Error(`No benchmark file matched ${input} in ${project}`)
    }
    if (app) {
      const [, scenario, adapter] = app
      framework = adapter
      config = join(dirname(file), 'vite.config.ts')
      if (scenario || suite === 'ssr') {
        project += scenario ? `-${scenario}-${adapter}` : `-${adapter}`
        targets = [suite === 'ssr' ? 'build:ssr' : 'build:client']
      } else {
        targets = [`build:${adapter}`]
      }
    }
  }
  return Object.freeze({
    suite,
    file,
    framework,
    testNamePattern,
    project,
    targets: Object.freeze(targets),
    config,
  })
}

export type CpuWorkload = ReturnType<typeof selectCpu>

export function cpuMeasurement(
  { suite, file, testNamePattern, config }: CpuWorkload,
  outputFile?: string,
  root?: string,
) {
  const cwd = resolve(root ?? process.cwd(), 'benchmarks', suite)
  const benchmarks = root ? dirname(cwd) : import.meta.dirname
  return {
    phase: 'measurement',
    command: root ? process.execPath : 'node_modules/.bin/vitest',
    cwd,
    env: { NODE_ENV: 'production' },
    args: [
      ...(root ? ['node_modules/vitest/vitest.mjs'] : []),
      'bench',
      '--run',
      '--mode',
      'benchmark',
      '--no-file-parallelism',
      '--config',
      file && suite !== 'router-core' ? join(cwd, config) : config,
      '--reporter=minimal',
      // The minimal reporter otherwise hides Vitest's warnings from passing benchmarks.
      '--disableConsoleIntercept',
      `--reporter=${join(benchmarks, 'local-cpu-reporter.mjs')}`,
      ...(file ? [join(cwd, file)] : []),
      ...(testNamePattern !== undefined
        ? [`--testNamePattern=${testNamePattern}`]
        : []),
      ...(outputFile
        ? ['--reporter=json', `--outputFile.json=${resolve(outputFile)}`]
        : []),
    ],
  }
}
