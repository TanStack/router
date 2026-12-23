import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { repoRoot } from './git-diff.mjs'
import { filterScenarios } from './measure.mjs'
import {
  buildPackageVariant,
  resolveVariantScenarios,
  scenarioCachePackageDirs,
  scenarioPackageDirs,
  sideEffectsMatcher,
  variantPlugin,
  workRoot,
} from './variants.mjs'

test('evaluates package.json sideEffects like bundlers do', () => {
  assert.equal(sideEffectsMatcher(false, '/pkg')('/pkg/dist/esm/a.js'), false)
  assert.equal(
    sideEffectsMatcher(undefined, '/pkg')('/pkg/dist/esm/a.js'),
    true,
  )
  const matcher = sideEffectsMatcher(['*.css', './dist/esm/setup.js'], '/pkg')
  assert.equal(matcher('/pkg/dist/esm/deep/style.css'), true)
  assert.equal(matcher('/pkg/dist/esm/setup.js'), true)
  assert.equal(matcher('/pkg/dist/esm/other.js'), false)
})

test('limits rebuilt packages to the scenario dependency closure', () => {
  const dirs = scenarioPackageDirs(filterScenarios('react-router.minimal'))
  assert.ok(dirs.has('packages/react-router'))
  assert.ok(dirs.has('packages/router-core'))
  assert.ok(dirs.has('packages/history'))
  assert.ok(!dirs.has('packages/solid-router'))
  assert.ok(!dirs.has('packages/eslint-plugin-router'))
})

test('hashes the full build-plugin closure for scenario caching', () => {
  const [routerScenario] = filterScenarios('react-router.minimal')
  const routerDirs = scenarioCachePackageDirs(routerScenario)
  assert.ok(routerDirs.has('packages/router-plugin'))
  assert.ok(routerDirs.has('packages/router-utils'))
  assert.ok(routerDirs.has('packages/router-generator'))
  assert.ok(routerDirs.has('packages/virtual-file-routes'))

  const [startScenario] = filterScenarios('react-start.minimal')
  const startDirs = scenarioCachePackageDirs(startScenario)
  assert.ok(startDirs.has('packages/start-plugin-core'))
  assert.ok(startDirs.has('packages/router-plugin'))
  assert.ok(startDirs.has('packages/router-utils'))
})

test('does not require a fresh React build for other frameworks via the plugin peer', () => {
  for (const scenario of resolveVariantScenarios(
    'solid-router.minimal,vue-start.full',
  )) {
    const dirs = scenarioCachePackageDirs(scenario)
    assert.ok(dirs.has('packages/router-plugin'))
    assert.ok(dirs.has(`packages/${scenario.framework}-router`))
    assert.ok(!dirs.has('packages/react-router'))
  }
})

test('rejects a scenario list without ids', () => {
  assert.throws(() => resolveVariantScenarios(' , '), /at least one scenario/)
})

test('keeps the requested ranking scenario first, including aliases', () => {
  assert.deepEqual(
    resolveVariantScenarios(
      ' solid-router-minimal,react-router.full,solid-router.minimal ',
    ).map((scenario) => scenario.id),
    ['solid-router.minimal', 'react-router.full'],
  )
})

/** @param {import('node:test').TestContext} t */
function workspaceFixture(t) {
  const root = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), 'bundle-variants-'),
  )
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const scripts = path.join(root, 'scripts/benchmarks/bundle-size')
  fs.cpSync(import.meta.dirname, scripts, { recursive: true })
  /**
   * @param {string} file
   * @param {string} content
   */
  function write(file, content) {
    const target = path.join(root, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
    return target
  }
  return { root, scripts, write }
}

/** @param {import('node:test').TestContext} t */
function adapterFixture(t) {
  const { root, scripts, write } = workspaceFixture(t)
  write('pnpm-lock.yaml', '')
  write('tsconfig.json', '{}')
  write('scripts/tsdown-config.js', '')
  write('benchmarks/bundle-size/tsconfig.json', '{}')
  write('benchmarks/bundle-size/scenarios/react-router-minimal/index.html', '')
  write(
    'packages/react-router/package.json',
    JSON.stringify({
      name: '@tanstack/react-router',
      dependencies: { '@tanstack/router-core': '*' },
    }),
  )
  write('packages/router-core/package.json', '{"name":"@tanstack/router-core"}')
  const source = write('packages/react-router/src/index.js', 'old')
  const dist = write('packages/react-router/dist/index.js', '')
  const replacement = path.join(root, 'replacement.js')

  // Stand in for `pnpm exec nx ...` and Vite in this isolated workspace.
  write(
    'exec',
    `if (process.argv.some(arg => arg.includes('@tanstack/react-router'))) {
      require('node:fs').copyFileSync('packages/react-router/src/index.js', 'packages/react-router/dist/index.js')
    }`,
  )
  write('node_modules/vite/package.json', '{"exports":"./index.mjs"}')
  write(
    'node_modules/vite/index.mjs',
    `import fs from 'node:fs'
    export function loadConfigFromFile() {}
    export function build({ build: { outDir, write } }) {
      const file = 'index.js'
      const dist = ${JSON.stringify(dist)}
      const replacement = ${JSON.stringify(replacement)}
      if (!write && fs.existsSync(replacement)) {
        fs.renameSync(replacement, dist)
      }
      const code = fs.readFileSync(dist, 'utf8')
      const manifest = JSON.stringify({ index: { file, isEntry: true } })
      if (write) {
        fs.mkdirSync(outDir + '/.vite', { recursive: true })
        fs.writeFileSync(outDir + '/.vite/manifest.json', manifest)
        fs.writeFileSync(outDir + '/' + file, code)
      }
      return { output: [
        { type: 'asset', fileName: '.vite/manifest.json', source: manifest },
        { type: 'chunk', fileName: file, code },
      ] }
    }`,
  )
  const probeScript = write(
    'probe.mjs',
    `import { measureScenarioVariant, resolveVariantScenarios } from './scripts/benchmarks/bundle-size/variants.mjs'
    const [scenario] = resolveVariantScenarios('react-router.minimal')
    const measure = () => measureScenarioVariant({
      scenario,
      packageOutDirs: new Map([['packages/router-core', 'core']]),
      label: 'probe-current',
    })
    console.log(JSON.stringify(await measure()))`,
  )
  const probe = () =>
    JSON.parse(
      execFileSync(process.execPath, [probeScript], {
        cwd: root,
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    )
  /** @param {string[]} args */
  const build = (...args) =>
    execFileSync(
      process.execPath,
      [
        path.join(scripts, 'measure.mjs'),
        '--measurements-only',
        '--scenario',
        'react-router.minimal',
        ...args,
      ],
      { cwd: root, env: { ...process.env, npm_execpath: process.execPath } },
    )

  return { build, probe, source, dist, replacement }
}

const staleAdapter =
  /packages\/react-router.*benchmark:bundle-size:run.*react-router\.minimal/

test('checks the unchanged adapter before reusing a warm core-only measurement', (t) => {
  const { build, probe, source, dist } = adapterFixture(t)
  build()
  assert.equal(probe().rawBytes, 3)
  assert.equal(probe().cached, true)
  fs.writeFileSync(source, 'new')
  fs.utimesSync(source, 1, 1)
  assert.throws(probe, staleAdapter)
  build('--skip-package-builds')
  assert.throws(probe, staleAdapter)
  build('--build-projects', '@tanstack/router-core')
  assert.throws(probe, staleAdapter)
  build()
  assert.equal(probe().cached, false)
  fs.writeFileSync(source, 'old')
  assert.throws(probe, staleAdapter)
  assert.equal(fs.readFileSync(dist, 'utf8'), 'new')
})

test('rejects unverified and replaced dist even with matching size and mtime', (t) => {
  const { build, probe, dist } = adapterFixture(t)
  fs.writeFileSync(dist, 'old')
  assert.throws(probe, staleAdapter)
  build()
  fs.utimesSync(dist, 1, 1)
  assert.equal(probe().cached, false)
  fs.writeFileSync(dist, 'bad')
  fs.utimesSync(dist, 1, 1)
  assert.throws(probe, staleAdapter)
  fs.writeFileSync(dist, 'old')
  assert.equal(probe().cached, true)
})

test('does not cache a measurement if dist changes during the build', (t) => {
  const { build, probe, replacement } = adapterFixture(t)
  build()
  fs.writeFileSync(replacement, 'changed')
  assert.throws(probe, staleAdapter)
  build()
  assert.equal(probe().cached, false)
})

test('resolves relative imports to the variant before stale shared dist files', async (t) => {
  fs.mkdirSync(workRoot, { recursive: true })
  const outDir = fs.mkdtempSync(path.join(workRoot, 'test-'))
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(outDir, 'source'))
  fs.writeFileSync(path.join(outDir, 'source/thing.js'), '')
  const plugin = variantPlugin(new Map([['packages/solid-router', outDir]]))
  const stale = path.join(
    repoRoot,
    'packages/solid-router/dist/source/thing.jsx',
  )
  const resolved = await plugin.resolveId.call(
    { resolve: async () => ({ id: stale }) },
    './thing',
    path.join(outDir, 'source/index.js'),
    {},
  )
  assert.equal(resolved?.id, path.join(outDir, 'source/thing.js'))
})

test('overlays files imported with a query', async () => {
  const script = path.join(
    repoRoot,
    'packages/router-core/src/ssr/tsrScript.ts',
  )
  const { outDir } = await buildPackageVariant(
    'packages/router-core',
    new Map([[script, 'self.overlayMarker = 1']]),
  )
  const output = fs
    .readdirSync(outDir, { recursive: true })
    .filter((file) => String(file).endsWith('.js'))
    .map((file) => fs.readFileSync(path.join(outDir, String(file)), 'utf8'))
    .join('\n')
  assert.match(output, /overlayMarker/)
})

test('replaces package imports in a Vite build', (t) => {
  const { root, write } = workspaceFixture(t)
  write(
    'packages/router-core/package.json',
    '{"name":"@tanstack/router-core","type":"module","exports":"./dist/index.js"}',
  )
  write('packages/router-core/dist/index.js', 'console.log("shared")')
  write('variant/index.js', 'console.log("variant")')
  write('entry.js', 'import "@tanstack/router-core"')
  fs.mkdirSync(path.join(root, 'node_modules/@tanstack'), { recursive: true })
  fs.symlinkSync(
    path.join(root, 'packages/router-core'),
    path.join(root, 'node_modules/@tanstack/router-core'),
  )
  const script = write(
    'build.mjs',
    `import { build } from ${JSON.stringify(import.meta.resolve('vite'))}
    import { variantPlugin } from './scripts/benchmarks/bundle-size/variants.mjs'
    const { output } = await build({
      configFile: false,
      logLevel: 'silent',
      plugins: [variantPlugin(new Map([['packages/router-core', import.meta.dirname + '/variant']]))],
      build: { write: false, rolldownOptions: { input: 'entry.js' } },
    })
    console.log(output[0].code)`,
  )
  const code = execFileSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
  })
  assert.match(code, /variant/)
  assert.doesNotMatch(code, /shared/)
})

test('includes overlaid default entries in Start variants', async () => {
  const defaultEntry = path.join(
    repoRoot,
    'packages/react-start/src/default-entry',
  )
  const { outDir } = await buildPackageVariant(
    'packages/react-start',
    new Map([
      [path.join(defaultEntry, 'client.tsx'), 'self.overlayMarker = 1'],
    ]),
  )
  const copied = path.join(outDir, 'plugin/default-entry')
  assert.equal(
    fs.readFileSync(path.join(copied, 'client.tsx'), 'utf8'),
    'self.overlayMarker = 1',
  )
  assert.equal(
    fs.readFileSync(path.join(copied, 'server.ts'), 'utf8'),
    fs.readFileSync(path.join(defaultEntry, 'server.ts'), 'utf8'),
  )
})
