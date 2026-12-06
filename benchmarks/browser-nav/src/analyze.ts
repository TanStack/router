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
  'inp',
  'inputDelay',
  'processing',
  'presentationDelay',
  'busy',
  'workToCommit',
  'frame',
] as const
export type MetricName = (typeof METRICS)[number]

const RATES = new Set<MetricName>(['loaderAfterFrame', 'staleFrame'])
/** Metrics only some clicks have; their coverage is reported. */
const PARTIAL = new Set<MetricName>([
  'softNav',
  'inp',
  'inputDelay',
  'processing',
  'presentationDelay',
])

export function isRate(metric: MetricName) {
  return RATES.has(metric)
}

/** Per-step metrics that get their own verdicts (one Holm family per cell). */
const STEP_METRICS: Array<MetricName> = [
  'paint',
  'commit',
  'loaderAfterFrame',
  'chunkStart',
]

/** Lifecycle fields shown in the timeline table, in click order. */
export const TIMELINE = [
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
): number | null {
  if (metric === 'chunkStart') {
    return record.js.length
      ? Math.min(...record.js.map((fetch) => fetch.start))
      : null
  }
  if (metric === 'chunkEnd') {
    return record.js.length
      ? Math.max(...record.js.map((fetch) => fetch.end))
      : null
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
  /** Share of clicks with a value, per variant (partial metrics only). */
  coverage?: { baseline: number; candidate: number }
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
  /** Size of each Holm family that verdicts were adjusted over. */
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
  const armsOf = (variant: string, replica: number) =>
    arms.filter((arm) => arm.variant === variant && arm.replica === replica)

  // Per variant: replica → step → value, averaged over the replica's two arms.
  function replicaSteps(state: CacheState, metric: MetricName) {
    return Object.fromEntries(
      variants.map((variant) => [
        variant,
        Array.from({ length: replicas }, (_, replica) => {
          const perArm = armsOf(variant, replica).map((arm) =>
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
      let coverage: Row['coverage']
      if (PARTIAL.has(metric)) {
        const share = (variant: string) => {
          const records = arms
            .filter((arm) => arm.variant === variant)
            .flatMap((arm) => arm.records)
            .filter(
              (record) =>
                record.state === state && expected.includes(record.step),
            )
          return (
            records.filter((record) => metricValue(record, metric) !== null)
              .length / records.length
          )
        }
        coverage = {
          baseline: share('baseline'),
          candidate: share('candidate'),
        }
      }
      aggregate.push({
        state,
        metric,
        comparison: compare(
          series('baseline', steps),
          series('candidate', steps),
          metricBand,
        ),
        coverage,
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
            if (step === noneStep.name) {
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

  // Separate Holm families, so diagnostic rows do not cost the gating rows
  // (warm primary metrics per step) their power.
  const gates = (row: StepRow) =>
    row.state === 'warm' && primaryMetrics(cell).includes(row.metric)
  const gating = perStep.filter(gates)
  applyHolm(aggregate.map((row) => row.comparison))
  applyHolm(gating.map((row) => row.comparison))
  applyHolm(perStep.filter((row) => !gates(row)).map((row) => row.comparison))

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
            .map((record) => metricValue(record, field))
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

  const regressions: Array<string> = []
  if (cell.net === 'none') {
    for (const row of gating) {
      if (row.comparison.verdict === 'slower') {
        regressions.push(
          `${cell.scenario.name} ${row.step}: warm ${row.metric} +${row.comparison.delta.toFixed(2)} ms`,
        )
      }
    }
  } else {
    const row = aggregate.find(
      (entry) => entry.state === 'cold' && entry.metric === 'paint',
    )
    if (row?.comparison.verdict === 'slower') {
      regressions.push(
        `${cell.scenario.name} (${cell.net}): cold paint +${row.comparison.delta.toFixed(2)} ms`,
      )
    }
  }

  return {
    scenario: cell.scenario.name,
    cpu: cell.cpu,
    net: cell.net,
    primary: primaryMetrics(cell),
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
      aggregate: aggregate.length,
      gating: gating.length,
      perStep: perStep.length - gating.length,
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
