import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCENARIOS, assertScenariosValid, validateScenario } from './prepare.ts'

const splitMatrix = SCENARIOS.find(
  (scenario) => scenario.name === 'split-matrix',
)!

test('every discovered scenario is valid', () => {
  assertScenariosValid()
  assert.ok(SCENARIOS.some((scenario) => scenario.name === 'split-matrix'))
})

test('a step whose kind no route has is reported before building', () => {
  const broken = {
    ...splitMatrix,
    steps: [
      ...splitMatrix.steps,
      { ...splitMatrix.steps[0]!, name: 'x', kind: 'missing' },
    ],
  }
  assert.deepEqual(validateScenario(broken, 'split-matrix'), [
    'step "x" has kind "missing", which no route has',
  ])
})

test('duplicate steps, a missing /prime route and a wrong chunks flag are reported', () => {
  const { '/prime': _prime, ...routes } = splitMatrix.routes
  const broken = {
    ...splitMatrix,
    chunks: false,
    routes,
    steps: [splitMatrix.steps[0]!, splitMatrix.steps[0]!],
  }
  assert.deepEqual(validateScenario(broken, 'split-matrix'), [
    'needs an unsplit "/prime" route of kind "prime"',
    'chunks is false, but some route has its own chunk',
    'duplicate step name "none"',
  ])
})

test('a split /prime route and inconsistent chunk counts per kind are reported', () => {
  const broken = {
    ...splitMatrix,
    routes: {
      ...splitMatrix.routes,
      '/prime': { kind: 'prime', groupings: [['component']], chunks: 1 },
      '/other-loader': { kind: 'loader', groupings: [], chunks: 0 },
    },
  } satisfies typeof splitMatrix
  assert.deepEqual(validateScenario(broken, 'split-matrix'), [
    'needs an unsplit "/prime" route of kind "prime"',
    'routes of kind "loader" declare different chunk counts',
  ])
})

test('invalid hover and interrupt fields are reported', () => {
  const [first] = splitMatrix.steps
  const broken = {
    ...splitMatrix,
    steps: [
      { ...first!, hoverMs: -1 },
      { ...first!, name: 'self', interrupts: first!.click },
    ],
  }
  assert.deepEqual(validateScenario(broken, 'split-matrix'), [
    'step "none" needs a hoverMs ≥ 0',
    'step "self" must interrupt a link other than the one it clicks',
  ])
})

test('hovering a split route is reported', () => {
  const loader = splitMatrix.steps.find((step) => step.kind === 'loader')!
  const broken = { ...splitMatrix, steps: [{ ...loader, hoverMs: 100 }] }
  assert.deepEqual(validateScenario(broken, 'split-matrix'), [
    `step "${loader.name}" hovers a split route`,
  ])
})
