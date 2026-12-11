import assert from 'node:assert/strict'
import test from 'node:test'

import { filterScenarios } from './measure.mjs'
import { scenarioPackageDirs, sideEffectsMatcher } from './variants.mjs'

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
