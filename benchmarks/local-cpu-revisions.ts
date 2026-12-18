import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { cpuDependencies, readPackage } from './local-cpu-deps.ts'
import { cpuMeasurement, selectCpu, validateCpu } from './local-cpu-jobs.ts'
import { alive } from './machine.ts'
import { archiveRevision, resolveCommit } from './revision.ts'
import type { CpuSelection, CpuWorkload } from './local-cpu-jobs.ts'

function apps(root: string, { suite, framework, file }: CpuWorkload) {
  if (suite === 'router-core') {
    return []
  }
  const dir = `benchmarks/${suite}`
  if (file) {
    return [join(dir, dirname(file))]
  }
  const adapter = framework ?? '{react,solid,vue}'
  return fs
    .globSync(
      [
        `${dir}/${adapter}/vite.config.ts`,
        `${dir}/scenarios/*/${adapter}/vite.config.ts`,
      ],
      { cwd: root },
    )
    .map(dirname)
    .sort()
}

function productionEnv(root: string) {
  return {
    NODE_ENV: 'production',
    NODE_OPTIONS: '--no-global-search-paths',
    PATH: dirname(process.execPath),
    HOME: root,
    TMPDIR: root,
  }
}

// A legacy file can still compare revisions predating the experimental Link.
// A whole-suite build needs both additional apps, even on a cache hit.
function linkModes(project: string, workload: CpuWorkload) {
  const scenario =
    /^benchmarks\/client-nav\/scenarios\/(link-mount|link-churn|links)\/react$/.exec(
      project,
    )?.[1]
  if (!scenario) {
    return []
  }
  const pattern =
    workload.testNamePattern && new RegExp(workload.testNamePattern)
  const modes = new Set<string>()
  for (const variant of ['plain', 'active', 'intent', 'active-intent']) {
    if (
      (!workload.file ||
        workload.file.endsWith(`/speed-future-${variant}.bench.ts`)) &&
      (!pattern || pattern.test(`client-${scenario} future ${variant}`))
    ) {
      modes.add(variant.startsWith('active') ? 'active' : 'plain')
    }
  }
  return [...modes]
}

function build(
  root: string,
  workload: CpuWorkload,
  packages: Array<string>,
  projects: Array<string>,
) {
  function run(cwd: string, ...args: Array<string>) {
    execFileSync(process.execPath, args, {
      cwd,
      env: productionEnv(root),
      stdio: ['ignore', 2, 2],
    })
  }
  const vite = 'node_modules/vite/bin/vite.js'
  for (const project of packages) {
    const cwd = join(root, project)
    const bin = fs.existsSync(join(cwd, vite))
      ? join(cwd, vite)
      : join(root, vite)
    const script = readPackage(cwd).scripts?.build
    // Never run package scripts from the source revision.
    switch (script) {
      case 'vite build':
        run(cwd, bin, 'build')
        break
      case 'vite build && tsc -p tsconfig.build.json':
        run(cwd, bin, 'build')
        run(
          cwd,
          join(root, 'node_modules/@typescript/native/bin/tsc'),
          '-p',
          'tsconfig.build.json',
        )
        break
      case 'vite build && vite build -c vite.config.server-entry.ts':
        run(cwd, bin, 'build')
        run(cwd, bin, 'build', '-c', 'vite.config.server-entry.ts')
        break
      default:
        throw new Error(`Unsupported build for ${project}: ${script}`)
    }
  }
  for (const project of projects) {
    const cwd = join(root, 'benchmarks', workload.suite)
    const app = join(root, project)
    if (fs.existsSync(join(app, 'vite.server.config.ts'))) {
      run(cwd, vite, 'build', '--config', join(app, 'vite.server.config.ts'))
      run(cwd, join(app, 'generate-fixture.mjs'))
    }
    run(cwd, vite, 'build', '--config', join(app, 'vite.config.ts'))
    for (const mode of linkModes(project, workload)) {
      run(
        cwd,
        vite,
        'build',
        '--mode',
        mode,
        '--config',
        join(app, 'vite.config.ts'),
      )
    }
  }
}

function checkOutputs(
  root: string,
  workload: CpuWorkload,
  packages: Array<string>,
  projects: Array<string>,
) {
  function requireFile(file: string) {
    const stat = fs.statSync(join(root, file), { throwIfNoEntry: false })
    if (!stat?.isFile() || !stat.size) {
      throw new Error(`Incomplete production build: missing ${file}`)
    }
  }
  for (const project of packages) {
    requireFile(`${project}/dist/esm/index.js`)
    if (/^packages\/(vue|solid)-router$/.test(project)) {
      requireFile(`${project}/dist/source/index.jsx`)
    }
  }
  requireFile('packages/router-core/dist/esm/isServer/client.js')
  for (const project of projects) {
    if (project.startsWith('benchmarks/ssr/')) {
      requireFile(`${project}/dist/server/server.js`)
    } else if (project.includes('/hydration/')) {
      requireFile(`${project}/dist/client/client.js`)
      requireFile(`${project}/dist/fixture.json`)
    } else {
      requireFile(`${project}/dist/app.js`)
      for (const mode of linkModes(project, workload)) {
        requireFile(`${project}/dist/${mode}/app.js`)
      }
    }
  }
}

export const cpuCache = join(os.homedir(), '.cache/tanstack-router/cpu')

function checksum(key: string, tar: string) {
  return createHash('sha256')
    .update(key)
    .update(fs.readFileSync(tar))
    .digest('hex')
}

export function verifyCpuBuild(entry: string, key: string) {
  const tar = join(entry, 'dist.tar')
  const stamp = join(entry, 'sha256')
  const digest = fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8')
  if (!digest || !fs.existsSync(tar) || checksum(key, tar) !== digest) {
    throw new Error(`Invalid CPU benchmark cache; remove ${entry} and retry`)
  }
  return { tar, digest }
}

// Publish only completed outputs, never a writable workspace or a Vite cache.
function productionBuild(
  cache: string,
  key: string,
  root: string,
  workload: CpuWorkload,
  packages: Array<string>,
  projects: Array<string>,
) {
  const entry = join(cache, key)
  const hit = fs.existsSync(entry)
  if (!hit) {
    build(root, workload, packages, projects)
    checkOutputs(root, workload, packages, projects)
    const staging = fs.mkdtempSync(join(root, '.building-'))
    try {
      const tar = join(staging, 'dist.tar')
      execFileSync('tar', [
        '-cf',
        tar,
        '-C',
        root,
        ...[...packages, ...projects].map((project) => `${project}/dist`),
      ])
      const digest = checksum(key, tar)
      fs.writeFileSync(join(staging, 'sha256'), digest)
      try {
        fs.renameSync(staging, entry)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'ENOTEMPTY' && code !== 'EEXIST') {
          throw error
        }
      }
      return { key, hit, digest }
    } finally {
      fs.rmSync(staging, { recursive: true, force: true })
    }
  }
  const { tar, digest } = verifyCpuBuild(entry, key)
  execFileSync('tar', ['-xf', tar, '-C', root])
  checkOutputs(root, workload, packages, projects)
  return { key, hit, digest }
}

function arm(
  root: string,
  sha: string,
  workload: CpuWorkload,
  build: ReturnType<typeof productionBuild>,
) {
  return {
    sha,
    build,
    measurement() {
      const outputFile = join(root, `${randomUUID()}.json`)
      return {
        ...cpuMeasurement(workload, outputFile, root),
        outputFile,
        inheritEnv: false,
        env: productionEnv(root),
      }
    },
  }
}

export interface PreparedCpu {
  harness: string
  workload: CpuWorkload
  baseline: ReturnType<typeof arm>
  candidate: ReturnType<typeof arm>
}

function workspace(cache: string) {
  fs.mkdirSync(cache, { recursive: true, mode: 0o700 })
  for (let dir = fs.realpathSync(cache); ; dir = dirname(dir)) {
    if (fs.existsSync(join(dir, 'node_modules'))) {
      throw new Error(
        `Cannot isolate CPU benchmarks: ambient ${join(dir, 'node_modules')} above the cache. Use a clean cache location.`,
      )
    }
    if (dir === dirname(dir)) {
      break
    }
  }
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000
  for (const name of fs.readdirSync(cache)) {
    const path = join(cache, name)
    const run = /^\.run-(\d+)-\w{6}$/.exec(name)
    if (run && !alive(Number(run[1]))) {
      fs.rmSync(path, { recursive: true, force: true })
    } else if (
      /^build-[0-9a-f]{64}$/.test(name) &&
      (fs.statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) <
        cutoff
    ) {
      fs.rmSync(path, { recursive: true, force: true })
    }
  }
  return fs.mkdtempSync(join(cache, `.run-${process.pid}-`))
}

/** Call inside the comparison's machine reservation. Consume reports before returning. */
export async function withCpuRevisions<T>(
  options: CpuSelection & {
    baseline: string
    candidate: string
    selftest?: boolean
  },
  run: (prepared: PreparedCpu) => Promise<T>,
  cache = cpuCache,
) {
  const repo = process.cwd()
  validateCpu(options)
  const refs = new Map(
    [...new Set(['HEAD', options.baseline, options.candidate])].map((ref) => [
      ref,
      resolveCommit(repo, ref),
    ]),
  )
  const harness = refs.get('HEAD')!
  const { suite } = options
  const temp = workspace(cache)
  try {
    const source = join(temp, 'harness')
    fs.mkdirSync(source)
    const inputs = ['.nvmrc', 'package.json', 'pnpm-lock.yaml', 'tsconfig.json']
    archiveRevision(
      repo,
      harness,
      [
        ...inputs,
        'pnpm-workspace.yaml',
        `benchmarks/${suite}`,
        'benchmarks/cpu-simulation.ts',
        'benchmarks/local-cpu-reporter.mjs',
      ],
      source,
    )
    const node = fs.readFileSync(join(source, '.nvmrc'), 'utf8').trim()
    if (process.versions.node !== node) {
      throw new Error(
        `CPU benchmarks require Node ${node} (.nvmrc), got ${process.version}`,
      )
    }
    if (options.selftest) {
      // Only the private harness should ever discover the calibration cases.
      const dir = join(source, 'benchmarks/router-core')
      fs.renameSync(
        join(dir, 'calibration.ts'),
        join(dir, 'calibration.bench.ts'),
      )
    }
    const workload = selectCpu(options, source)
    const projects = apps(source, workload)
    const entries = [`benchmarks/${suite}`]
    const sharedInputs: Array<string> = []
    if (projects.includes('benchmarks/ssr/scenarios/links/react')) {
      entries.push('benchmarks/client-nav')
      sharedInputs.push(
        'benchmarks/client-nav/package.json',
        'benchmarks/client-nav/link-performance',
      )
      archiveRevision(repo, harness, sharedInputs, source)
    }
    const deps = cpuDependencies(repo, source, entries, workload.framework)
    const lock = fs.readFileSync(join(source, 'pnpm-lock.yaml'))
    function stage(label: 'baseline' | 'candidate') {
      const sha = refs.get(options[label])!
      const root = join(temp, label)
      fs.mkdirSync(root)
      archiveRevision(
        repo,
        sha,
        [...inputs, 'pnpm-workspace.yaml', ...deps.packages],
        root,
      )
      if (
        !lock.equals(fs.readFileSync(join(root, 'pnpm-lock.yaml'))) ||
        fs.readFileSync(join(root, '.nvmrc'), 'utf8').trim() !== node ||
        !fs
          .readFileSync(join(root, 'tsconfig.json'))
          .equals(fs.readFileSync(join(source, 'tsconfig.json'))) ||
        readPackage(root).packageManager !== readPackage(source).packageManager
      ) {
        throw new Error(
          `Incompatible lockfile or toolchain at ${sha}; choose revisions matching the harness`,
        )
      }
      fs.cpSync(join(source, 'benchmarks'), join(root, 'benchmarks'), {
        recursive: true,
      })
      for (const entry of fs.readdirSync(root, {
        recursive: true,
        withFileTypes: true,
      })) {
        if (
          entry.isSymbolicLink() ||
          entry.name === 'node_modules' ||
          entry.name === 'dist'
        ) {
          throw new Error(
            `Unexpected archived input: ${join(entry.parentPath, entry.name)}`,
          )
        }
      }
      deps.check(root)
      return { root, sha }
    }
    const baseline = stage('baseline')
    const candidate = stage('candidate')
    const identity = deps.stage()
    // Pin provenance to the commit, but let unchanged build inputs survive
    // unrelated commits and changes to the measurement filter.
    const recipe = createHash('sha256')
      .update(fs.readFileSync(import.meta.filename))
      .update(fs.readFileSync(join(import.meta.dirname, 'local-cpu-deps.ts')))
      .update(
        JSON.stringify([
          node,
          process.platform,
          process.arch,
          suite,
          projects.map((project) => [project, linkModes(project, workload)]),
          identity,
        ]),
      )
    if (projects.length) {
      recipe.update(
        execFileSync('git', [
          'ls-tree',
          '-z',
          harness,
          '--',
          `benchmarks/${suite}`,
          'benchmarks/cpu-simulation.ts',
          ...sharedInputs,
        ]),
      )
    }
    function prepare({ root, sha }: ReturnType<typeof stage>) {
      deps.link(root)
      const inputsHash = recipe
        .copy()
        .update(
          execFileSync('git', [
            'ls-tree',
            '-z',
            sha,
            '--',
            ...inputs,
            ...deps.packages,
          ]),
        )
      const key = `build-${inputsHash.digest('hex')}`
      return arm(
        root,
        sha,
        workload,
        productionBuild(cache, key, root, workload, deps.packages, projects),
      )
    }
    return await run({
      harness,
      workload,
      baseline: prepare(baseline),
      candidate: prepare(candidate),
    })
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
