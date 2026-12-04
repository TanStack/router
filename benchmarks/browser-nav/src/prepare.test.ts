import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCENARIOS, assertScenariosValid, validateScenario } from './prepare.ts'
import type { Scenario } from './protocol.ts'

// A small fixed scenario, so the validator tests do not depend on the shape
// of a real one.
const fixture: Scenario = {
  name: 'fixture',
  description: 'validator fixture',
  cpu: 1,
  primary: ['paint', 'commit'],
  chunks: true,
  routes: {
    '/prime': { kind: 'prime', groupings: [], chunks: 0 },
    '/n': { kind: 'none', groupings: [], chunks: 0 },
    '/l': { kind: 'loader', groupings: [['loader']], chunks: 1 },
  },
  steps: [
    {
      name: 'none',
      kind: 'none',
      click: 'to-n',
      expect: 'n',
      firstVisit: true,
    },
    {
      name: 'loader',
      kind: 'loader',
      click: 'to-l',
      expect: 'l',
      firstVisit: true,
    },
  ],
  plugin: {},
}

test('the fixture is valid', () => {
  assert.deepEqual(validateScenario(fixture, 'fixture'), [])
})

test('every discovered scenario is valid', () => {
  assertScenariosValid()
  assert.ok(SCENARIOS.some((scenario) => scenario.name === 'split-matrix'))
})

test('a step whose kind no route has is reported before building', () => {
  const broken = {
    ...fixture,
    steps: [
      ...fixture.steps,
      { ...fixture.steps[0]!, name: 'x', kind: 'missing' },
    ],
  }
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    'step "x" has kind "missing", which no route has',
  ])
})

test('duplicate steps, a missing /prime route and a wrong chunks flag are reported', () => {
  const { '/prime': _prime, ...routes } = fixture.routes
  const broken = {
    ...fixture,
    chunks: false,
    routes,
    steps: [fixture.steps[0]!, fixture.steps[0]!],
  }
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    'needs an unsplit "/prime" route of kind "prime"',
    'chunks is false, but some route has its own chunk',
    'duplicate step name "none"',
  ])
})

test('a split /prime route and inconsistent chunk counts per kind are reported', () => {
  const broken = {
    ...fixture,
    routes: {
      ...fixture.routes,
      '/prime': { kind: 'prime', groupings: [['component']], chunks: 1 },
      '/other-loader': { kind: 'loader', groupings: [], chunks: 0 },
    },
  } satisfies typeof fixture
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    'needs an unsplit "/prime" route of kind "prime"',
    'routes of kind "loader" declare different chunk counts',
  ])
})

test('invalid hover and interrupt fields are reported', () => {
  const [first] = fixture.steps
  const broken = {
    ...fixture,
    steps: [
      { ...first!, hoverMs: -1 },
      { ...first!, name: 'self', interrupts: first!.click },
    ],
  }
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    'step "none" needs a hoverMs ≥ 0',
    'step "self" must interrupt a link other than the one it clicks',
  ])
})

test('hovering a split route is reported', () => {
  const loader = fixture.steps.find((step) => step.kind === 'loader')!
  const broken = { ...fixture, steps: [{ ...loader, hoverMs: 100 }] }
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    `step "${loader.name}" hovers a split route`,
  ])
})

test('a step cannot both hover and interrupt', () => {
  const [none] = fixture.steps
  const broken = {
    ...fixture,
    steps: [{ ...none!, hoverMs: 100, interrupts: 'to-l' }],
  }
  assert.deepEqual(validateScenario(broken, 'fixture'), [
    'step "none" cannot both hover and interrupt; the dwell would let the interrupted navigation finish',
  ])
})
