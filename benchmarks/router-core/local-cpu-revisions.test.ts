import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { comparisonOptions } from '../local-cpu-compare.ts'
import { checkCpuInstallation, cpuDependencies } from '../local-cpu-deps.ts'
import { withCpuRevisions } from '../local-cpu-revisions.ts'
import { checkControls } from '../local-cpu-selftest.ts'
import type { TestContext } from 'node:test'

function write(file: string, data: string | object) {
  fs.mkdirSync(dirname(file), { recursive: true })
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data))
}

function link(file: string, target: string) {
  fs.mkdirSync(dirname(file), { recursive: true })
  fs.symlinkSync(target, file)
}

const core = 'packages/router-core'
const plugin = '@codspeed/vitest-plugin'
const store = 'node_modules/.pnpm'
const options = { suite: 'router-core', baseline: 'HEAD^', candidate: 'HEAD' }
const workspace = {
  catalog: { vite: '1', vitest: '1' },
  overrides: { vite: 'catalog:', [`${plugin}>axios`]: '1.21.1' },
}

// A tiny Git repository and pnpm graph. The stand-in CLIs exercise real Node
// resolution from the disposable workspace without running a timed workload.
function fixture(t: TestContext) {
  const original = process.cwd()
  const temp = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'cpu-revisions-')))
  const cache = join(temp, 'cache')
  const repo = join(temp, 'repo')
  fs.mkdirSync(repo)
  process.chdir(repo)
  t.after(() => {
    process.chdir(original)
    fs.rmSync(temp, { recursive: true, force: true })
  })
  const git = (...args: Array<string>) =>
    execFileSync('git', args, { encoding: 'utf8' }).trim()
  git('init', '--quiet')
  function commit() {
    git(
      'add',
      '--',
      'benchmarks',
      'packages',
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      '.nvmrc',
      '.gitignore',
    )
    git(
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.org',
      'commit',
      '--no-gpg-sign',
      '-qm',
      'fixture',
    )
    return git('rev-parse', 'HEAD')
  }
  write('.gitignore', 'node_modules\ndist\n')
  write('.nvmrc', process.versions.node)
  write('tsconfig.json', {})
  write('pnpm-workspace.yaml', workspace)
  const packageManager = 'pnpm@12.18.0'
  write('package.json', { packageManager, devDependencies: { vite: '1' } })
  write('benchmarks/local-cpu-reporter.mjs', '')
  write('benchmarks/cpu-simulation.ts', '')
  write(`${core}/package.json`, {
    name: '@tanstack/router-core',
    type: 'module',
    scripts: { build: 'vite build', postinstall: 'exit 9' },
    exports: {
      '.': './dist/esm/index.js',
      './isServer': { browser: './dist/esm/isServer/client.js' },
    },
  })
  const importers: Record<string, object> = {
    '.': { devDependencies: { vite: { version: '1', specifier: '1' } } },
    [core]: {},
  }
  const versions: Record<string, string> = {
    vite: '1',
    vitest: '1',
    [plugin]: '6.1.1',
    axios: '1.21.1',
  }
  function installed(name: string) {
    return join(repo, store, name.replace('/', '+'), 'node_modules', name)
  }
  for (const [name, version] of Object.entries(versions)) {
    write(join(installed(name), 'package.json'), {
      name,
      version,
      type: 'module',
    })
  }
  link('node_modules/vite', installed('vite'))
  link(join(installed(plugin), '../../axios'), installed('axios'))
  for (const suite of ['router-core', 'client-nav', 'ssr']) {
    const dir = `benchmarks/${suite}`
    const dependencies = {
      '@tanstack/router-core': 'workspace:*',
      vite: '1',
      vitest: 'catalog:',
      [plugin]: '6.1.1',
    }
    write(`${dir}/package.json`, { type: 'module', dependencies })
    importers[dir] = {
      dependencies: Object.fromEntries(
        Object.entries(dependencies).map(([name, specifier]) => {
          const workspace = name === '@tanstack/router-core'
          link(
            `${dir}/node_modules/${name}`,
            workspace ? join(repo, core) : installed(name),
          )
          return [
            name,
            {
              specifier,
              version: workspace ? `link:../../${core}` : versions[name],
            },
          ]
        }),
      ),
    }
    write(`${dir}/vitest.config.ts`, 'export default {}')
  }
  const lock = {
    catalogs: { default: { vitest: { specifier: '1', version: '1' } } },
    overrides: { ...workspace.overrides, vite: '1' },
    importers,
    packages: Object.fromEntries(
      Object.entries(versions).map(([name, version]) => [
        `${name}@${version}`,
        { resolution: { integrity: 'fixture' } },
      ]),
    ),
    snapshots: {
      'vite@1': {},
      'vitest@1': {},
      [`${plugin}@6.1.1`]: { dependencies: { axios: '1.21.1' } },
      'axios@1.21.1': {},
    },
  }
  write(
    'pnpm-lock.yaml',
    `---\nimporters: { .: { packageManagerDependencies: { pnpm: { version: 12.18.0 } } } }\n---\n${JSON.stringify(lock)}\n`,
  )
  write('node_modules/.modules.yaml', {
    packageManager,
    nodeLinker: 'isolated',
  })
  write(`${store}/lock.yaml`, lock)
  const vite = join(installed('vite'), 'bin/vite.js')
  write(
    vite,
    `
    import fs from 'node:fs'
    import { dirname, join } from 'node:path'
    if (process.env.NODE_ENV !== 'production') throw Error('not production')
    if (process.argv.includes('--config')) {
      const app = dirname(process.argv.at(-1))
      const mode = process.argv.includes('--mode') ? process.argv[process.argv.indexOf('--mode') + 1] : ''
      const out = join(app, 'dist', app.includes('/ssr/') ? 'server/server.js' : join(mode, 'app.js'))
      fs.mkdirSync(dirname(out), { recursive: true })
      fs.writeFileSync(out, 'built ' + process.argv.at(-1))
    } else {
      fs.mkdirSync('dist/esm/isServer', { recursive: true })
      fs.copyFileSync('src/index.js', 'dist/esm/index.js')
      fs.writeFileSync('dist/esm/isServer/client.js', 'export const isServer = false')
    }
  `,
  )
  write(
    join(installed('vitest'), 'vitest.mjs'),
    `
    import { execFileSync } from 'node:child_process'
    import { writeFileSync } from 'node:fs'
    import assert from 'node:assert/strict'
    assert.throws(() => import.meta.resolve('ambient'), { code: 'ERR_MODULE_NOT_FOUND' })
    const file = process.argv.find(arg => arg.endsWith('.bench.ts'))
    const data = execFileSync(process.execPath, ['--conditions=browser', file])
    writeFileSync(process.argv.at(-1).split('=')[1], data)
  `,
  )
  write('node_modules/ambient/package.json', {
    name: 'ambient',
    exports: './index.js',
  })
  write(join(installed(plugin), 'package.json'), {
    name: plugin,
    version: '6.1.1',
    type: 'module',
    exports: './index.js',
  })
  write(join(installed(plugin), 'index.js'), `import 'axios/index.js'`)
  write(join(installed('axios'), 'index.js'), 'export default 1')
  const file = 'benchmarks/router-core/navigation.bench.ts'
  write(file, `throw Error('historical harness')`)
  write(`${core}/src/index.js`, `export default 'before'`)
  const before = commit()
  write(
    file,
    `
    import '${plugin}'
    import revision from '@tanstack/router-core'
    import { isServer } from '@tanstack/router-core/isServer'
    console.log(revision, isServer, process.env.NODE_ENV)
  `,
  )
  write(`${core}/src/index.js`, `export default 'after'`)
  for (const project of [
    'client-nav/scenarios/links/solid',
    'client-nav/react',
    'ssr/vue',
    'ssr/react',
  ]) {
    write(`benchmarks/${project}/vite.config.ts`, 'export default {}')
    write(`benchmarks/${project}/speed.bench.ts`, '')
  }
  write('benchmarks/ssr/vitest.vue.config.ts', 'export default {}')
  const after = commit()
  return { cache, file, before, after, vite, installed, lock, git, commit }
}

test('checks committed workspace resolutions before reusing production builds', async (t) => {
  const { cache, after, commit } = fixture(t)
  const run = (baseline: string, candidate: string) =>
    withCpuRevisions(
      { ...options, baseline, candidate },
      async ({ candidate }) => candidate.build.hit,
      cache,
    )
  assert.ok(await run(after, after))
  const file = 'pnpm-workspace.yaml'
  write(file, { ...workspace, catalog: { vite: '1', vitest: '2' } })
  const staleCatalog = commit()
  await assert.rejects(run(after, after), /pnpm-workspace.yaml.*vitest/)

  write(file, { ...workspace, catalog: { vite: '2', vitest: '1' } })
  const staleOverride = commit()
  write(file, { ...workspace, overrides: { vite: 'catalog:' } })
  const removedOverride = commit()
  write(
    file,
    `# harmless comment\nverifyDepsBeforeRun: error\ncatalog: { vitest: '1', vite: '1' }\noverrides: { '${plugin}>axios': '1.21.1', vite: 'catalog:' }\n`,
  )
  const compatible = commit()
  write(file, 'catalog: {}')
  assert.ok(await run(after, compatible))
  await assert.rejects(run(staleCatalog, after), /pnpm-workspace.yaml.*vitest/)
  await assert.rejects(run(after, staleOverride), /pnpm-workspace.yaml.*vite/)
  await assert.rejects(
    run(removedOverride, after),
    /pnpm-workspace.yaml.*override/,
  )
})

test('installation diagnostics check working files without staging dependencies', (t) => {
  const { installed, git } = fixture(t)
  const check = () =>
    checkCpuInstallation(process.cwd(), [
      'benchmarks/router-core',
      'benchmarks/ssr',
    ])
  const status = git('status', '--porcelain')
  assert.equal(check().get(installed('axios')), 'axios@1.21.1')
  assert.equal(git('status', '--porcelain'), status)
  assert.equal(fs.existsSync('../vendor'), false)
  write('pnpm-workspace.yaml', { ...workspace, catalog: { vite: '1' } })
  assert.throws(check, /pnpm-workspace.yaml.*vitest/)
  write('pnpm-workspace.yaml', workspace)
  write(`${core}/package.json`, { dependencies: { missing: '^1.0.0' } })
  assert.throws(check, /packages\/router-core missing/)
})

test('both revisions run the committed harness against their own production packages', async (t) => {
  const { cache, file, before, after, git, commit } = fixture(t)
  write(file, `throw Error('dirty harness')`)
  write(`${core}/src/index.js`, `throw Error('dirty package')`)
  write(`${core}/dist/esm/index.js`, `throw Error('stale dist')`)
  write('benchmarks/router-core/other.bench.ts', 'untracked')
  const status = git('status', '--porcelain')
  const selection = { ...options, file, testNamePattern: 'run (one)' }
  await withCpuRevisions(
    selection,
    async ({ baseline, candidate, harness }) => {
      assert.deepEqual(
        [baseline.sha, candidate.sha, harness],
        [before, after, after],
      )
      assert.notEqual(baseline.build.key, candidate.build.key)
      const reports = new Set<string>()
      for (const arm of [baseline, candidate, baseline]) {
        const job = arm.measurement()
        assert.ok(job.args.includes('--testNamePattern=run (one)'))
        execFileSync(job.command, job.args, { cwd: job.cwd, env: job.env })
        reports.add(job.outputFile)
        assert.equal(
          fs.readFileSync(job.outputFile, 'utf8'),
          `${arm === baseline ? 'before' : 'after'} false production\n`,
        )
      }
      assert.equal(reports.size, 3)
    },
    cache,
  )
  assert.equal(git('status', '--porcelain'), status)
  assert.equal(
    fs.readFileSync(`${core}/dist/esm/index.js`, 'utf8'),
    `throw Error('stale dist')`,
  )
  write(file, 'export {}')
  commit()
  await withCpuRevisions(
    { ...selection, baseline: before, candidate: after },
    async ({ baseline, candidate }) => {
      assert.ok(baseline.build.hit && candidate.build.hit)
    },
    cache,
  )
})

test('same revision reuses a completed build, not an arm or its writable caches', async (t) => {
  const { cache, installed } = fixture(t)
  const pair = { ...options, baseline: 'HEAD' }
  const key = await withCpuRevisions(
    pair,
    async ({ baseline, candidate }) => {
      assert.ok(!baseline.build.hit && candidate.build.hit)
      const a = baseline.measurement()
      const b = candidate.measurement()
      write(join(a.cwd, 'node_modules/.vite/cache'), 'private')
      assert.equal(
        fs.existsSync(join(b.cwd, 'node_modules/.vite/cache')),
        false,
      )
      assert.notEqual(
        fs.realpathSync(join(a.cwd, 'node_modules/@tanstack/router-core')),
        fs.realpathSync(join(b.cwd, 'node_modules/@tanstack/router-core')),
      )
      return candidate.build.key
    },
    cache,
  )
  write(join(installed('axios'), 'index.js'), 'export default 2')
  await withCpuRevisions(
    pair,
    async ({ baseline }) => {
      assert.notEqual(baseline.build.key, key)
    },
    cache,
  )
  write(join(installed('axios'), 'index.js'), 'export default 1')
  write(join(cache, key, 'dist.tar'), 'truncated')
  await assert.rejects(
    withCpuRevisions(pair, async () => {}, cache),
    /Invalid CPU benchmark cache/,
  )
  write(join(cache, '../node_modules/ambient/package.json'), {})
  await assert.rejects(
    withCpuRevisions(pair, async () => {}, cache),
    /ambient .*node_modules/,
  )
})

test('calibration uses the committed private harness and leaves a reusable build', async (t) => {
  const { cache, commit, git } = fixture(t)
  const file = 'benchmarks/router-core/calibration.ts'
  write(file, 'export {}')
  commit()
  write(file, 'dirty')
  const status = git('status', '--porcelain')
  const { selection } = comparisonOptions(['router-core', '--selftest'])
  await withCpuRevisions(
    selection,
    async (prepared) => {
      for (const arm of [prepared.baseline, prepared.candidate]) {
        const job = arm.measurement()
        const path = join(job.cwd, 'calibration.bench.ts')
        assert.ok(job.args.includes(path))
        assert.equal(fs.readFileSync(path, 'utf8'), 'export {}')
      }
      await checkControls(prepared, cache)
    },
    cache,
  )
  await withCpuRevisions(
    selection,
    async ({ baseline }) => {
      assert.ok(baseline.build.hit)
    },
    cache,
  )
  assert.equal(git('status', '--porcelain'), status)
  assert.equal(fs.readFileSync(file, 'utf8'), 'dirty')
})

test('direct doctor reports independent failures without running tools or changing the lock', (t) => {
  const { cache } = fixture(t)
  fs.unlinkSync('node_modules/.modules.yaml')
  const lock = join(cache, '.cache/tanstack-router/benchmark.lock/owner')
  write(lock, { pid: process.pid, started: Date.now(), workload: 'build' })
  const bin = join(cache, 'bin')
  for (const name of ['git', 'tar', 'pnpm']) {
    const tool = join(bin, name)
    write(tool, '#!/bin/sh\n: > ran-tool\n')
    fs.chmodSync(tool, 0o755)
  }
  write(join(cache, 'package.json'), { name: 'pnpm', version: '1.0.0' })
  const before = fs.readdirSync(join(cache, '..'), { recursive: true })
  const result = spawnSync(
    process.execPath,
    [join(import.meta.dirname, '../local-cpu-doctor.ts'), '--json'],
    { env: { HOME: cache, PATH: bin }, encoding: 'utf8' },
  )
  assert.equal(result.status, 1, result.stderr)
  const checks: Array<{ name: string; ok: boolean; detail: string }> =
    JSON.parse(result.stdout)
  const errors = checks
    .filter((check) => !check.ok)
    .map((check) => check.detail)
    .join('\n')
  assert.match(errors, /missing pnpm installation metadata/)
  assert.match(errors, /pnpm@1\.0\.0/)
  assert.match(errors, /vitest/)
  assert.match(errors, /playwright install chromium/)
  assert.match(errors, /build, .*CPU busy/)
  assert.deepEqual(
    fs.readdirSync(join(cache, '..'), { recursive: true }),
    before,
  )
})

test('rejects incomplete builds, unsafe refs and stale direct or transitive inputs', async (t) => {
  const { cache, vite, installed, lock } = fixture(t)
  const run = () => withCpuRevisions(options, async () => {}, cache)
  await assert.rejects(
    withCpuRevisions(
      { ...options, candidate: '--help' },
      async () => {},
      cache,
    ),
    /git rev-parse/,
  )
  write(vite, 'process.exit(7)')
  await assert.rejects(run(), /Command failed/)
  assert.deepEqual(fs.readdirSync(cache), [])
  write(vite, '')
  await assert.rejects(run(), /Incomplete production build/)
  write(join(installed(plugin), 'package.json'), {
    name: plugin,
    version: '6.0.1',
  })
  await assert.rejects(run(), /6.0.1.*expected .*6.1.1/)
  write(join(installed(plugin), 'package.json'), {
    name: plugin,
    version: '6.1.1',
  })
  write(join(installed('axios'), 'package.json'), {
    name: 'axios',
    version: '1.0.0',
  })
  await assert.rejects(run(), /expected axios@1.21.1/)
  delete lock.importers['benchmarks/router-core']
  write(`${store}/lock.yaml`, lock)
  await assert.rejects(run(), /missing importer benchmarks\/router-core/)
})

test('client file and SSR framework selections only build their requested apps', async (t) => {
  const { cache } = fixture(t)
  const file = 'scenarios/links/solid/speed.bench.ts'
  await withCpuRevisions(
    { ...options, suite: 'client-nav', file },
    async ({ candidate }) => {
      const { cwd, args } = candidate.measurement()
      assert.ok(args.includes(join(cwd, dirname(file), 'vite.config.ts')))
      assert.ok(fs.existsSync(join(cwd, dirname(file), 'dist/app.js')))
      assert.equal(fs.existsSync(join(cwd, 'react/dist')), false)
    },
    cache,
  )
  await withCpuRevisions(
    { ...options, suite: 'ssr', framework: 'vue' },
    async ({ baseline }) => {
      const { cwd, args } = baseline.measurement()
      assert.ok(args.includes('vitest.vue.config.ts'))
      assert.ok(fs.existsSync(join(cwd, 'vue/dist/server/server.js')))
      assert.equal(fs.existsSync(join(cwd, 'react/dist')), false)
    },
    cache,
  )
})

test('SSR Link comparisons pin the shared client fixture in both builds and their cache key', async (t) => {
  const { cache, commit } = fixture(t)
  const file = 'scenarios/links/react/speed.bench.ts'
  write(`benchmarks/ssr/${file}`, '')
  write(`benchmarks/ssr/${dirname(file)}/vite.config.ts`, 'export default {}')
  const source = 'benchmarks/client-nav/link-performance/cases.ts'
  const run = (value: string) => {
    write(source, value)
    commit()
    return withCpuRevisions(
      { ...options, suite: 'ssr', file },
      async ({ baseline, candidate }) => {
        for (const arm of [baseline, candidate]) {
          const dir = join(arm.measurement().cwd, '../client-nav')
          assert.equal(
            fs.readFileSync(join(dir, 'link-performance/cases.ts'), 'utf8'),
            value,
          )
          assert.ok(fs.existsSync(join(dir, 'node_modules/vite')))
        }
        return baseline.build.hit
      },
      cache,
    )
  }
  assert.equal(await run('first'), false)
  assert.equal(await run('second'), false)
})

test('paired React Link builds keep the legacy, plain and active apps distinct', async (t) => {
  const { cache, commit } = fixture(t)
  const project = 'scenarios/links/react'
  write(`benchmarks/client-nav/${project}/vite.config.ts`, 'export default {}')
  for (const name of [
    'speed',
    'speed-future-intent',
    'speed-future-active-intent',
  ]) {
    write(`benchmarks/client-nav/${project}/${name}.bench.ts`, '')
  }
  commit()
  for (const [name, testNamePattern, expected] of [
    ['speed', undefined, []],
    ['speed-future-intent', undefined, ['plain']],
    ['speed-future-active-intent', undefined, ['active']],
    [undefined, '^client-links$', []],
    [undefined, '^client-links future active-intent$', ['active']],
    [undefined, undefined, ['plain', 'active']],
  ] as const) {
    const file = name && `${project}/${name}.bench.ts`
    await withCpuRevisions(
      {
        ...options,
        suite: 'client-nav',
        framework: 'react',
        file,
        testNamePattern,
      },
      ({ candidate }) => {
        const dir = join(candidate.measurement().cwd, project, 'dist')
        assert.ok(fs.existsSync(join(dir, 'app.js')))
        assert.deepEqual(
          ['plain', 'active'].filter((mode) =>
            fs.existsSync(join(dir, mode, 'app.js')),
          ),
          expected,
        )
        return Promise.resolve()
      },
      cache,
    )
  }
})

test('SSR framework selection excludes other frameworks router-ssr-query wrappers', (t) => {
  const { lock } = fixture(t)
  const ssrPkg = JSON.parse(
    fs.readFileSync('benchmarks/ssr/package.json', 'utf8'),
  )
  const ssrImporter = lock.importers['benchmarks/ssr'] as {
    dependencies: Record<string, { specifier: string; version: string }>
  }
  for (const fw of ['react', 'solid', 'vue'] as const) {
    const routerPkg = `packages/${fw}-router`
    const queryPkg = `packages/${fw}-router-ssr-query`
    const routerName = `@tanstack/${fw}-router`
    const queryName = `@tanstack/${fw}-router-ssr-query`
    write(`${routerPkg}/package.json`, { name: routerName, type: 'module' })
    write(`${queryPkg}/package.json`, {
      name: queryName,
      type: 'module',
      devDependencies: { [routerName]: 'workspace:*' },
    })
    link(
      `${queryPkg}/node_modules/${routerName}`,
      join(process.cwd(), routerPkg),
    )
    link(
      `benchmarks/ssr/node_modules/${routerName}`,
      join(process.cwd(), routerPkg),
    )
    link(
      `benchmarks/ssr/node_modules/${queryName}`,
      join(process.cwd(), queryPkg),
    )
    lock.importers[routerPkg] = {}
    lock.importers[queryPkg] = {
      devDependencies: {
        [routerName]: {
          specifier: 'workspace:*',
          version: `link:../${fw}-router`,
        },
      },
    }
    ssrPkg.dependencies[routerName] = 'workspace:*'
    ssrPkg.dependencies[queryName] = 'workspace:*'
    ssrImporter.dependencies[routerName] = {
      specifier: 'workspace:*',
      version: `link:../../${routerPkg}`,
    }
    ssrImporter.dependencies[queryName] = {
      specifier: 'workspace:*',
      version: `link:../../${queryPkg}`,
    }
  }
  write('benchmarks/ssr/package.json', ssrPkg)
  write(
    'pnpm-lock.yaml',
    `---\nimporters: { .: { packageManagerDependencies: { pnpm: { version: 12.18.0 } } } }\n---\n${JSON.stringify(lock)}\n`,
  )
  write(`${store}/lock.yaml`, lock)

  const vueOnly = cpuDependencies(
    process.cwd(),
    process.cwd(),
    ['benchmarks/ssr'],
    'vue',
  )
  assert.deepEqual(vueOnly.packages.sort(), [
    'packages/router-core',
    'packages/vue-router',
    'packages/vue-router-ssr-query',
  ])

  const all = cpuDependencies(process.cwd(), process.cwd(), ['benchmarks/ssr'])
  assert.deepEqual(all.packages.sort(), [
    'packages/react-router',
    'packages/react-router-ssr-query',
    'packages/router-core',
    'packages/solid-router',
    'packages/solid-router-ssr-query',
    'packages/vue-router',
    'packages/vue-router-ssr-query',
  ])
})
