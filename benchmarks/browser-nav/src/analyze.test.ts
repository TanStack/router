import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scenario as linksFetch } from '../scenarios/links-fetch/scenario.ts'
import { analyzeCell } from './analyze.ts'
import { validateClick } from './run.ts'
import type { Arm, ArmRecord, Cell } from './run.ts'

const band = { ms: 1, percent: 3 }

function samples(state: 'warm' | 'cold' = 'warm') {
  const arms: Array<Arm> = []
  for (let replica = 0; replica < 4; replica++) {
    for (const variant of [
      'baseline',
      'candidate',
      'candidate',
      'baseline',
    ] as const) {
      const records = linksFetch.steps.map(
        (step, i): ArmRecord => ({
          seq: i + 1,
          state,
          step: step.name,
          kind: step.kind,
          markerId: step.expect,
          clickAt: i * 100,
          commit: 10,
          paint: variant === 'baseline' ? 16 : [31, 32, 33, 32][replica]!,
          present: 40,
          firstRaf: 14,
          frame: 16,
          beforeNavigate: 1,
          resolved: 10,
          rendered: 11,
          loaderStart: 2,
          loaderEnd: 9,
          preloadStart: null,
          preloadEnd: null,
          aborted: null,
          softNav: 16,
          clickDuration: 24,
          inputDelay: 1,
          processing: 8,
          presentationDelay: 15,
          js: [],
        }),
      )
      arms.push({
        variant,
        replica,
        records,
        issues: [],
        frameInterval: 16,
        display: { devicePixelRatio: 1, visibility: 'visible', focused: true },
      })
    }
  }
  return { arms, replicaBusy: [0.2, 0.2, 0.2, 0.2] }
}

const cell: Cell = { scenario: linksFetch, cpu: 1, net: 'none' }

test('unthrottled fetch links gate on destination paint even when commit is unchanged', () => {
  const run = samples()
  assert.equal(analyzeCell(cell, run, 4, band).regressions.length, 2)
  assert.deepEqual(
    analyzeCell({ ...cell, cpu: 4 }, run, 4, band).regressions,
    [],
  )
})

test('network gating isolates the single cold paint comparison from optional diagnostics', () => {
  const run = samples('cold')
  for (const arm of run.arms) {
    for (const record of arm.records) {
      if (arm.variant === 'candidate') {
        record.paint = [18, 19, 20, 19][arm.replica]!
      }
      record.busy = 5
      record.workToCommit = 7
    }
  }
  const result = analyzeCell({ ...cell, net: 'fast4g', cpu: 4 }, run, 4, band)
  assert.deepEqual(result.primary, ['paint'])
  assert.equal(result.comparisons.gating, 1)
  assert.equal(result.regressions.length, 1)
})

test('coverage counts only paired steps that contributed to the comparison', () => {
  const run = samples()
  run.arms[0]!.records[1]!.softNav = null
  run.arms[0]!.records[0]!.loaderStart = null
  const result = analyzeCell(cell, run, 4, band)
  const nav = result.aggregate.find((row) => row.metric === 'softNav')!
  assert.equal(nav.coverage?.baseline, 0.5)
  assert.equal(nav.coverage?.candidate, 0.5)
  const rate = result.aggregate.find(
    (row) => row.metric === 'loaderAfterFrame',
  )!
  assert.equal(rate.coverage?.steps, 1)
  assert.equal(rate.coverage?.totalSteps, 2)
})

test('a single missing arm invalidates the paired comparison', () => {
  const run = samples()
  run.arms.pop()
  assert.throws(() => analyzeCell(cell, run, 4, band), /arm/i)
})

test('a destination must commit and paint in order on every click', () => {
  const record = samples().arms[0]!.records[0]!
  const step = linksFetch.steps[0]!
  validateClick(record, step)
  for (const paint of [null, 0, 9, Number.NaN, 41]) {
    assert.throws(() => validateClick({ ...record, paint }, step), /paint/)
  }
})

test('interruptions need a running loader, not just a navigation event', () => {
  const record = samples().arms[0]!.records[0]!
  const slow = {
    ...record,
    commit: null,
    markerId: null,
    paint: null,
    loaderEnd: 21,
    aborted: 20,
  }
  const step = { ...linksFetch.steps[0]!, interrupts: 'slow' }
  validateClick(slow, step, 20)
  for (const values of [
    { loaderStart: null },
    { loaderStart: 22 },
    { loaderEnd: 18 },
    { aborted: 15 },
  ]) {
    assert.throws(
      () => validateClick({ ...slow, ...values }, step, 20),
      /pending/,
    )
  }
})
