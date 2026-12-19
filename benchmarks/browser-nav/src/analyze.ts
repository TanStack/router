import { applyHolm, compare, mean, median, summarize } from './stats.ts'
import type { CacheState, Scenario } from './protocol.ts'
import type { Arm, ArmRecord, Cell, CellRun } from './run.ts'
import type { Comparison, NoiseBand } from './stats.ts'

export const METRICS = [
  'paint',
  'commit',
  'present',
  'loaderStart',
  'chunkStart',
  'chunkEnd',
  'loaderAfterFrame',
  'staleFrame',
  'softNav',
  'clickDuration',
  'inputDelay',
  'processing',
  'presentationDelay',
  'busy',
  'workToCommit',
  'frame',
] as const
export type MetricName = (typeof METRICS)[number]

const RATES = new Set<MetricName>(['loaderAfterFrame', 'staleFrame'])

export function isRate(metric: MetricName) {
  return RATES.has(metric)
}

/** Per-step metrics that get their own verdicts. */
export const STEP_METRICS: Array<MetricName> = [
  'paint',
  'commit',
  'busy',
  'loaderAfterFrame',
  'chunkStart',
]

/** Lifecycle fields shown in the timeline table, in click order. */
export const TIMELINE = [
  'hover',
  'preloadStart',
  'preloadEnd',
  'beforeNavigate',
  'interruptedAbort',
  'interruptedEnd',
  'loaderStart',
  'chunkStart',
  'chunkEnd',
  'loaderEnd',
  'resolved',
  'commit',
  'rendered',
  'firstRaf',
  'paint',
] as const
export type TimelineField = (typeof TIMELINE)[number]

function metricValue(
  record: ArmRecord,
  metric: MetricName | TimelineField,
  timeline = false,
): number | null {
  if (metric === 'hover') {
    return record.split?.hover ?? null
  }
  if (metric === 'chunkStart' || metric === 'chunkEnd') {
    // Speculation lead time depends on earlier steps, not this click's speed.
    if (
      !record.js.length ||
      (!timeline && record.js.some((file) => file.start < 0))
    ) {
      return null
    }
    return metric === 'chunkStart'
      ? Math.min(...record.js.map((fetch) => fetch.start))
      : Math.max(...record.js.map((fetch) => fetch.end))
  }
  if (metric === 'loaderAfterFrame') {
    return record.loaderStart === null || record.firstRaf === null
      ? null
      : record.firstRaf < record.loaderStart
        ? 100
        : 0
  }
  if (metric === 'staleFrame') {
    return record.commit === null || record.firstRaf === null
      ? null
      : record.firstRaf < record.commit
        ? 100
        : 0
  }
  return record[metric] ?? null
}

/** Median per step (mean of 0/100 flags for rates). */
function stepValues(arm: Arm, state: CacheState, metric: MetricName) {
  const byStep = new Map<string, Array<number>>()
  for (const record of arm.records) {
    const value = metricValue(record, metric)
    if (record.state === state && value !== null) {
      const values = byStep.get(record.step)
      if (values) {
        values.push(value)
      } else {
        byStep.set(record.step, [value])
      }
    }
  }
  return new Map(
    [...byStep].map(([step, values]) => [
      step,
      isRate(metric) ? mean(values) : median(values),
    ]),
  )
}

export interface Row {
  state: CacheState
  metric: MetricName
  comparison: Comparison
  /** Share of all clicks used after dropping unpaired steps. */
  coverage?: {
    baseline: number
    candidate: number
    steps: number
    totalSteps: number
  }
}

export interface StepRow extends Row {
  step: string
}

export interface WithinRow {
  variant: 'baseline' | 'candidate'
  state: CacheState
  step: string
  metric: MetricName
  mean: number
  low: number
  high: number
}

export interface TimelineRow {
  state: CacheState
  step: string
  /** Median ms after the click, per field, for each variant. */
  baseline: Partial<Record<TimelineField, number>>
  candidate: Partial<Record<TimelineField, number>>
}

export interface CellResult {
  scenario: string
  cpu: number
  net: string
  primary: Array<MetricName>
  states: Array<CacheState>
  frameInterval: number
  /** Median frame interval per variant (they differ across browser modes). */
  frameIntervals: { baseline: number; candidate: number }
  /** Share of all CPU cores busy during each replica (this run included). */
  replicaBusy: Array<number>
  /** Sizes of the Holm families. */
  comparisons: { aggregate: number; gating: number; perStep: number }
  aggregate: Array<Row>
  perStep: Array<StepRow>
  withinBuild: Array<WithinRow>
  timeline: Array<TimelineRow>
  regressions: Array<string>
  issues: { baseline: Array<string>; candidate: Array<string> }
  outliers: number
  /** Wall time of the cell's measurement (set by the CLI). */
  seconds?: number
}

/**
 * Warm metrics that gate `--fail-on-regression`. With CPU throttling, `paint`
 * can flip by a whole frame near a vsync boundary, so only `commit` gates.
 */
export function primaryMetrics(cell: Cell): Array<MetricName> {
  if (cell.net !== 'none') {
    return ['paint']
  }
  return cell.cpu > 1
    ? cell.scenario.primary.filter((metric) => metric === 'commit')
    : cell.scenario.primary
}

export function statesOf(cell: Cell): Array<CacheState> {
  if (cell.net !== 'none') {
    return ['cold']
  }
  return cell.scenario.chunks ? ['warm', 'cached', 'cold'] : ['warm']
}

function expectedSteps(scenario: Scenario, state: CacheState) {
  return scenario.steps
    .filter((step) => state === 'warm' || step.firstVisit)
    .map((step) => step.name)
}

export function analyzeCell(
  cell: Cell,
  { arms, replicaBusy }: CellRun,
  replicas: number,
  band: NoiseBand,
): CellResult {
  const states = statesOf(cell)
  const variants = ['baseline', 'candidate'] as const
  const paired = Array.from({ length: replicas }, (_, replica) => {
    const pair = (variant: Arm['variant']) => {
      const group = arms.filter(
        (arm) => arm.variant === variant && arm.replica === replica,
      )
      if (group.length !== 2) {
        throw new Error(
          `Expected two ${variant} arms in replica ${replica}, got ${group.length}`,
        )
      }
      return group
    }
    return { baseline: pair('baseline'), candidate: pair('candidate') }
  })

  // Per variant: replica → step → value, averaged over the replica's two arms.
  function replicaSteps(state: CacheState, metric: MetricName) {
    return Object.fromEntries(
      variants.map((variant) => [
        variant,
        paired.map((replica) => {
          const perArm = replica[variant].map((arm) =>
            stepValues(arm, state, metric),
          )
          const merged = new Map<string, number>()
          for (const step of perArm[0]?.keys() ?? []) {
            if (perArm.every((values) => values.has(step))) {
              merged.set(step, mean(perArm.map((values) => values.get(step)!)))
            }
          }
          return merged
        }),
      ]),
    ) as Record<(typeof variants)[number], Array<Map<string, number>>>
  }

  const aggregate: Array<Row> = []
  const perStep: Array<StepRow> = []
  const withinBuild: Array<WithinRow> = []
  const noneStep = cell.scenario.steps.find((step) => step.kind === 'none')

  for (const state of states) {
    const expected = expectedSteps(cell.scenario, state)
    for (const metric of METRICS) {
      const values = replicaSteps(state, metric)
      const all = [...values.baseline, ...values.candidate]
      const steps = expected.filter((step) => all.every((map) => map.has(step)))
      if (
        (metric === 'paint' || metric === 'commit') &&
        steps.length !== expected.length
      ) {
        throw new Error(
          `${cell.scenario.name}: ${state} ${metric} is missing for some steps in some arms`,
        )
      }
      if (!steps.length) {
        continue
      }
      const metricBand = isRate(metric) ? { ms: 5, percent: 0 } : band
      const series = (
        variant: 'baseline' | 'candidate',
        subset: Array<string>,
      ) =>
        values[variant].map((map) => mean(subset.map((step) => map.get(step)!)))
      const share = (variant: Arm['variant']) => {
        const records = arms
          .filter((arm) => arm.variant === variant)
          .flatMap((arm) => arm.records)
          .filter((record) => record.state === state)
        return (
          records.filter(
            (record) =>
              steps.includes(record.step) &&
              metricValue(record, metric) !== null,
          ).length / records.length
        )
      }
      aggregate.push({
        state,
        metric,
        comparison: compare(
          series('baseline', steps),
          series('candidate', steps),
          metricBand,
        ),
        coverage: {
          baseline: share('baseline'),
          candidate: share('candidate'),
          steps: steps.length,
          totalSteps: expected.length,
        },
      })
      for (const step of STEP_METRICS.includes(metric) ? steps : []) {
        perStep.push({
          state,
          metric,
          step,
          comparison: compare(
            series('baseline', [step]),
            series('candidate', [step]),
            metricBand,
          ),
        })
      }
      if (
        noneStep &&
        steps.includes(noneStep.name) &&
        (metric === 'paint' || metric === 'commit')
      ) {
        for (const variant of variants) {
          for (const step of steps) {
            // The synthetic in-flight loader does not have the control's duration.
            if (
              step === noneStep.name ||
              cell.scenario.steps.some(
                (s) => s.name === step && s.splitPreload === 'idle-hover-fast',
              )
            ) {
              continue
            }
            withinBuild.push({
              variant,
              state,
              step,
              metric,
              ...summarize(
                values[variant].map(
                  (map) => map.get(step)! - map.get(noneStep.name)!,
                ),
              ),
            })
          }
        }
      }
    }
  }

  // Diagnostics (including --trace) must never change the regression gate.
  const primary = primaryMetrics(cell)
  const gates = (row: Row | StepRow) =>
    primary.includes(row.metric) &&
    (cell.net === 'none'
      ? 'step' in row && row.state === 'warm'
      : !('step' in row) && row.state === 'cold')
  const gating = [...aggregate, ...perStep].filter(gates)
  const aggregateDiagnostics = aggregate.filter((row) => !gates(row))
  const stepDiagnostics = perStep.filter((row) => !gates(row))
  applyHolm(aggregateDiagnostics.map((row) => row.comparison))
  applyHolm(gating.map((row) => row.comparison))
  applyHolm(stepDiagnostics.map((row) => row.comparison))

  const timeline: Array<TimelineRow> = []
  for (const state of states) {
    for (const step of expectedSteps(cell.scenario, state)) {
      const medians = (variant: string) => {
        const records = arms
          .filter((arm) => arm.variant === variant)
          .flatMap((arm) => arm.records)
          .filter((record) => record.state === state && record.step === step)
        const values: Partial<Record<TimelineField, number>> = {}
        for (const field of TIMELINE) {
          const series = records
            .map((record) => metricValue(record, field, true))
            .filter((value): value is number => value !== null)
          if (series.length) {
            values[field] = median(series)
          }
        }
        return values
      }
      timeline.push({
        state,
        step,
        baseline: medians('baseline'),
        candidate: medians('candidate'),
      })
    }
  }

  const regressions = gating
    .filter((row) => row.comparison.verdict === 'slower')
    .map((row) => {
      const target = 'step' in row ? row.step : `(${cell.net})`
      return `${cell.scenario.name} ${target}: ${row.state} ${row.metric} +${row.comparison.delta.toFixed(2)} ms`
    })

  return {
    scenario: cell.scenario.name,
    cpu: cell.cpu,
    net: cell.net,
    primary,
    states,
    frameInterval: median(arms.map((arm) => arm.frameInterval)),
    frameIntervals: {
      baseline: median(
        arms
          .filter((arm) => arm.variant === 'baseline')
          .map((arm) => arm.frameInterval),
      ),
      candidate: median(
        arms
          .filter((arm) => arm.variant === 'candidate')
          .map((arm) => arm.frameInterval),
      ),
    },
    replicaBusy,
    comparisons: {
      aggregate: aggregateDiagnostics.length,
      gating: gating.length,
      perStep: stepDiagnostics.length,
    },
    aggregate,
    perStep,
    withinBuild,
    timeline,
    regressions,
    issues: {
      baseline: arms
        .filter((arm) => arm.variant === 'baseline')
        .flatMap((arm) => arm.issues),
      candidate: arms
        .filter((arm) => arm.variant === 'candidate')
        .flatMap((arm) => arm.issues),
    },
    outliers: arms
      .flatMap((arm) => arm.records)
      .filter(
        (record) =>
          record.state === 'warm' &&
          record.paint !== null &&
          record.paint > 500,
      ).length,
  }
}
