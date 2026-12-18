import assert from 'node:assert/strict'
import fs from 'node:fs'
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
