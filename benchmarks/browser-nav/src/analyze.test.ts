import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scenario as linksFetch } from '../scenarios/links-fetch/scenario.ts'
import { scenario as triggers } from '../scenarios/preload-triggers/scenario.ts'
import { splitRequests } from '../scenarios/shared/split-requests.ts'
import { analyzeCell } from './analyze.ts'
import { summarizeRun } from './report.ts'
import { validateClick } from './run.ts'
import type { BrowserInfo } from './browser.ts'
import type { Prepared } from './prepare.ts'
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

function report() {
  const run = samples()
  run.arms[0]!.records[1]!.softNav = null
  const result = analyzeCell(cell, run, 4, band)
  const variants: Prepared['variants'] = {
    baseline: {
      label: 'baseline',
      spec: 'main',
      id: 'ref-123456789abc',
      description: 'main: 1234567 baseline',
      root: '/cache/tree',
      worktree: false,
    },
    candidate: {
      label: 'candidate',
      spec: 'worktree',
      id: 'worktree',
      description: 'worktree (HEAD 7654321 candidate)',
      root: '/checkout',
      worktree: true,
    },
  }
  const baseline: BrowserInfo = {
    mode: 'headless',
    version: '159.0.1',
    commandLine: 'chrome --headless',
    gpu: { devices: [], featureStatus: {} },
  }
  const candidate: BrowserInfo = {
    ...baseline,
    mode: 'headed',
    version: '159.0.2',
  }
  return {
    variants,
    builds: {
      [result.scenario]: {
        baseline: { dir: '/build/a', jsBytes: 123, jsHash: 'a'.repeat(64) },
        candidate: { dir: '/build/b', jsBytes: 456, jsHash: 'b'.repeat(64) },
      },
    },
    environment: { browsers: { baseline, candidate } },
    regressions: result.regressions,
    cells: [{ ...result, arms: run.arms }],
  }
}

test('run --json identifies both builds and browsers alongside the paired comparisons', () => {
  const full = report()
  const summary = summarizeRun('/custom output/result.json', full)
  assert.equal(summary.resultDir, '/custom output')
  assert.equal(summary.resultJson, '/custom output/result.json')
  assert.deepEqual(summary.browsers, {
    baseline: { mode: 'headless', version: '159.0.1' },
    candidate: { mode: 'headed', version: '159.0.2' },
  })
  for (const arm of ['baseline', 'candidate'] as const) {
    const { id, spec, description } = full.variants[arm]
    assert.deepEqual(summary.variants[arm], { id, spec, description })
    assert.deepEqual(summary.builds[linksFetch.name]![arm], {
      jsHash: full.builds[linksFetch.name]![arm].jsHash,
    })
  }
  assert.deepEqual(summary.regressions, full.regressions)
  const [result] = summary.cells
  assert.ok(result && !('arms' in result))
  const nav = result.aggregate.find((row) => row.metric === 'warm.softNav')
  assert.equal(nav?.coverage?.steps, 1)
  const paint = result.perStep.find((row) => row.metric === 'warm.paint')
  assert.ok(paint)
  assert.equal(paint.replicas, 4)
  assert.ok(paint.low < paint.delta && paint.delta < paint.high)
  assert.ok(!('stoppedEarly' in JSON.parse(JSON.stringify(summary))))
})

test('run --json keeps only finished cells when the load gate stops a run', () => {
  const full = report()
  const stoppedEarly = 'Machine too busy before replica 2'
  for (const cells of [[], full.cells]) {
    const regressions = cells.flatMap((cell) => cell.regressions)
    const summary = summarizeRun('/run/result.json', {
      ...full,
      stoppedEarly,
      cells,
      regressions,
    })
    assert.equal(summary.stoppedEarly, stoppedEarly)
    assert.equal(summary.resultJson, '/run/result.json')
    assert.equal(summary.cells.length, cells.length)
    assert.deepEqual(summary.regressions, regressions)
    assert.equal(summary.variants.baseline.id, full.variants.baseline.id)
    assert.equal(summary.browsers.candidate.mode, 'headed')
    assert.ok(summary.builds[linksFetch.name])
  }
})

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

test('split requests exclude startup, keep duplicates, and reject unrelated imports even during prime', () => {
  const boot = { name: 'https://bench/app.js', startTime: 1 }
  const idle = { name: 'https://bench/c.js', startTime: 25 }
  const click = { name: 'https://bench/a.js', startTime: 80 }
  const duplicate = { ...idle, startTime: 180 }
  const chunks = [undefined, click.name, idle.name, idle.name]
  assert.deepEqual(splitRequests([boot, idle, click, duplicate], 20, chunks), [
    [],
    [click],
    [idle, duplicate],
    [],
  ])
  assert.throws(
    () => splitRequests([{ ...boot, startTime: 21 }], 20, chunks),
    /Unexpected JS request.*app\.js/,
  )
})

test('speculation lead time appears on the timeline but not in chunk speed comparisons', () => {
  const run = samples('cold')
  for (const arm of run.arms) {
    arm.records[0]!.js = [
      { name: '/a.js', start: 2, end: 4, transferSize: 100, wait: 1 },
    ]
    arm.records[1]!.js = [
      { name: '/c.js', start: -80, end: -50, transferSize: 100, wait: 1 },
    ]
  }
  const result = analyzeCell({ ...cell, net: 'fast4g' }, run, 4, band)
  assert.equal(result.timeline[1]!.baseline.chunkStart, -80)
  assert.equal(result.timeline[1]!.baseline.chunkEnd, -50)
  for (const metric of ['chunkStart', 'chunkEnd']) {
    assert.equal(
      result.aggregate.find((row) => row.metric === metric)?.coverage?.steps,
      1,
    )
  }
  assert.deepEqual(
    result.perStep
      .filter((row) => row.metric === 'chunkStart')
      .map((row) => row.step),
    [linksFetch.steps[0]!.name],
  )
})

test('idle code must arrive before hover; fast clicks must reuse one pending preload', () => {
  const step = triggers.steps.find((s) => s.splitPreload === 'idle-hover-fast')!
  const chunk = {
    name: '/d.js',
    start: -80,
    end: -60,
    wait: 1,
    transferSize: 100,
  }
  const record: ArmRecord = {
    ...samples().arms[0]!.records[0]!,
    markerId: step.expect,
    loaderStart: null,
    loaderEnd: null,
    preloadStart: -15,
    preloadEnd: 8,
    split: { hover: -20, calls: 1, source: 'hover' },
    js: [chunk],
  }
  validateClick(record, step)
  for (const change of [
    { js: [{ ...chunk, end: -19 }] },
    { split: { ...record.split!, calls: 2 } },
    { preloadStart: -30 },
    { preloadEnd: -5 },
    { loaderStart: 1 },
  ]) {
    assert.throws(
      () => validateClick({ ...record, ...change }, step),
      /idle-hover-fast/,
    )
  }
})

test('an intent preload cannot count an idle import or a late loader as a completed hover', () => {
  const step = triggers.steps.find((s) => s.splitPreload === 'intent')!
  const chunk = {
    name: '/b.js',
    start: -190,
    end: -180,
    wait: 1,
    transferSize: 100,
  }
  const record: ArmRecord = {
    ...samples().arms[0]!.records[0]!,
    markerId: step.expect,
    loaderStart: null,
    loaderEnd: null,
    preloadStart: -170,
    preloadEnd: -30,
    split: { hover: -200, calls: 1, source: 'intent' },
    js: [chunk],
  }
  validateClick(record, step)
  assert.throws(
    () => validateClick({ ...record, js: [{ ...chunk, start: -220 }] }, step),
    /chunk/,
  )
  assert.throws(
    () => validateClick({ ...record, preloadEnd: 5 }, step),
    /completed/,
  )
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
