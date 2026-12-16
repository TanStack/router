import path from 'node:path'
import { STEP_METRICS, TIMELINE, isRate } from './analyze.ts'
import type { CellResult, MetricName, Row } from './analyze.ts'
import type { BrowserInfo } from './browser.ts'
import type { Prepared } from './prepare.ts'
import type { CacheState } from './protocol.ts'
import type { Comparison } from './stats.ts'
import type { Variant } from './variants.ts'

/** A replica with more busy CPU than this ran under contention. */
export const HOT_REPLICA = 0.75

/** Compact machine-readable summary for `run --json` (result.json has everything). */
export function summarizeRun(
  resultJson: string,
  report: Pick<Prepared, 'variants' | 'builds'> & {
    environment: { browsers: Record<Variant['label'], BrowserInfo> }
    stoppedEarly?: string
    regressions: Array<string>
    cells: Array<CellResult>
  },
) {
  const variant = ({ id, spec, description }: Variant) => ({
    id,
    spec,
    description,
  })
  const browser = ({ mode, version }: BrowserInfo) => ({ mode, version })
  const { browsers } = report.environment
  return {
    resultDir: path.dirname(resultJson),
    resultJson,
    stoppedEarly: report.stoppedEarly,
    variants: {
      baseline: variant(report.variants.baseline),
      candidate: variant(report.variants.candidate),
    },
    builds: Object.fromEntries(
      Object.entries(report.builds).map(([scenario, build]) => [
        scenario,
        {
          baseline: { jsHash: build.baseline.jsHash },
          candidate: { jsHash: build.candidate.jsHash },
        },
      ]),
    ),
    browsers: {
      baseline: browser(browsers.baseline),
      candidate: browser(browsers.candidate),
    },
    regressions: report.regressions,
    cells: report.cells.map(summarizeCell),
  }
}

function summarizeCell(result: CellResult) {
  return {
    scenario: result.scenario,
    cpu: result.cpu,
    net: result.net,
    primary: result.primary,
    regressions: result.regressions,
    aggregate: result.aggregate.map((row) => ({
      metric: `${row.state}.${row.metric}`,
      ...row.comparison,
      coverage: row.coverage,
    })),
    perStep: result.perStep.map((row) => ({
      step: row.step,
      metric: `${row.state}.${row.metric}`,
      ...row.comparison,
    })),
    withinBuild: result.withinBuild,
    timeline: result.timeline,
    replicaBusy: result.replicaBusy,
    comparisons: result.comparisons,
    issues: result.issues,
    outliers: result.outliers,
  }
}

function frames({ frameIntervals: { baseline, candidate } }: CellResult) {
  return Math.abs(baseline - candidate) < 0.5
    ? `${baseline.toFixed(1)} ms`
    : `${baseline.toFixed(1)} → ${candidate.toFixed(1)} ms`
}

function busyRange(values: Array<number>) {
  if (!values.length) {
    return 'n/a'
  }
  const percent = (value: number) => Math.round(value * 100)
  return `${percent(Math.min(...values))}–${percent(Math.max(...values))}%`
}

/** Markdown table with padded columns, readable in a terminal too. */
export function table(header: Array<string>, rows: Array<Array<string>>) {
  const widths = header.map((cell, i) =>
    Math.max(cell.length, ...rows.map((row) => row[i]!.length)),
  )
  const line = (cells: Array<string>) =>
    `| ${cells.map((cell, i) => cell.padEnd(widths[i]!)).join(' | ')} |`
  return [
    line(header),
    `| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`,
    ...rows.map(line),
  ].join('\n')
}

function value(metric: MetricName, number: number) {
  return isRate(metric) ? `${number.toFixed(0)}%` : `${number.toFixed(1)} ms`
}

function signed(number: number, digits: number) {
  return `${number >= 0 ? '+' : ''}${number.toFixed(digits)}`
}

function delta(
  metric: MetricName,
  comparison: { delta: number; low: number; high: number },
) {
  const digits = isRate(metric) ? 0 : 2
  const unit = isRate(metric) ? ' pp' : ''
  return `${signed(comparison.delta, digits)}${unit} [${signed(comparison.low, digits)}, ${signed(comparison.high, digits)}]`
}

function verdict(comparison: Comparison) {
  return comparison.verdict === 'same'
    ? 'same'
    : comparison.verdict.toUpperCase()
}

function label(row: Row, primary: boolean) {
  const coverage =
    row.coverage && (row.coverage.baseline < 1 || row.coverage.candidate < 1)
      ? ` (${Math.round(row.coverage.baseline * 100)}%/${Math.round(row.coverage.candidate * 100)}% of clicks, ${row.coverage.steps}/${row.coverage.totalSteps} steps)`
      : ''
  return `${row.state}.${row.metric}${primary ? ' *' : ''}${coverage}`
}

export function formatCell(
  result: CellResult,
  options: { replicas: number; laps: number },
) {
  const lines: Array<string> = []
  lines.push(
    `### ${result.scenario} · CPU ${result.cpu}x · network ${result.net}`,
    '',
    `${options.replicas} replicas (ABBA) × ${result.net === 'none' ? `${options.laps} warm laps` : 'cold lap only'} · frame interval ${frames(result)} · CPU busy per replica ${busyRange(result.replicaBusy)} · \`*\` = gates --fail-on-regression (${result.net === 'none' ? 'per step' : 'aggregate'})`,
    '',
    `FASTER/SLOWER verdicts are Holm-adjusted within each family of this section: ${result.comparisons.gating} gating (\`*\`), ${result.comparisons.aggregate} other aggregate and ${result.comparisons.perStep} other per-step comparisons.`,
    '',
  )
  const isPrimary = (row: Row) =>
    result.net === 'none'
      ? row.state === 'warm' && result.primary.includes(row.metric)
      : row.state === 'cold' && row.metric === 'paint'
  const rows = [...result.aggregate].sort(
    (a, b) => Number(isPrimary(b)) - Number(isPrimary(a)),
  )
  lines.push(
    table(
      [
        'metric (mean over steps)',
        'baseline',
        'candidate',
        'Δ [95% CI]',
        'Δ%',
        'verdict',
      ],
      rows.map((row) => [
        // Warm runs gate per step; only network runs gate on an aggregate row.
        label(row, result.net !== 'none' && isPrimary(row)),
        value(row.metric, row.comparison.baseline),
        value(row.metric, row.comparison.candidate),
        delta(row.metric, row.comparison),
        row.comparison.percent === null || isRate(row.metric)
          ? 'N/A'
          : `${signed(row.comparison.percent, 1)}%`,
        verdict(row.comparison),
      ]),
    ),
  )

  const steps = [...new Set(result.perStep.map((row) => row.step))]
  if (steps.length) {
    const stepRows: Array<Array<string>> = []
    for (const step of steps) {
      for (const metric of STEP_METRICS) {
        const cells = result.states.map((state) => {
          const row = result.perStep.find(
            (entry) =>
              entry.step === step &&
              entry.metric === metric &&
              entry.state === state,
          )
          const gates = state === 'warm' && result.primary.includes(metric)
          return row
            ? `${gates ? '* ' : ''}${value(metric, row.comparison.candidate)} ${delta(metric, row.comparison)} ${verdict(row.comparison)}`
            : ''
        })
        if (cells.some(Boolean)) {
          stepRows.push([step, metric, ...cells])
        }
      }
    }
    lines.push(
      '',
      'Per step (candidate value, Δ vs baseline [95% CI], verdict):',
      '',
      table(['step', 'metric', ...result.states], stepRows),
    )
  }

  if (result.withinBuild.length) {
    const withinRows: Array<Array<string>> = []
    const within = (
      variant: string,
      state: CacheState,
      step: string,
      metric: MetricName,
    ) => {
      const row = result.withinBuild.find(
        (entry) =>
          entry.variant === variant &&
          entry.state === state &&
          entry.step === step &&
          entry.metric === metric,
      )
      return row
        ? delta(metric, { delta: row.mean, low: row.low, high: row.high })
        : ''
    }
    for (const step of steps) {
      for (const state of result.states) {
        const cells = (['paint', 'commit'] as const).flatMap((metric) => [
          within('baseline', state, step, metric),
          within('candidate', state, step, metric),
        ])
        if (cells.some(Boolean)) {
          withinRows.push([step, state, ...cells])
        }
      }
    }
    lines.push(
      '',
      'Within build: step − none, ms [95% CI]:',
      '',
      table(
        [
          'step',
          'state',
          'paint: baseline',
          'paint: candidate',
          'commit: baseline',
          'commit: candidate',
        ],
        withinRows,
      ),
    )
  }

  if (result.timeline.length) {
    const short: Record<string, string> = {
      hover: 'hover',
      preloadStart: 'preload',
      preloadEnd: 'preload end',
      beforeNavigate: 'navigate',
      interruptedAbort: 'prev abort',
      interruptedEnd: 'prev end',
      loaderStart: 'loader',
      chunkStart: 'chunk req',
      chunkEnd: 'chunk end',
      loaderEnd: 'loader end',
      resolved: 'resolved',
      commit: 'commit',
      rendered: 'rendered',
      firstRaf: '1st frame',
      paint: 'paint',
    }
    const fields = TIMELINE.filter((field) =>
      result.timeline.some(
        (row) =>
          row.baseline[field] !== undefined ||
          row.candidate[field] !== undefined,
      ),
    )
    const cell = (value: number | undefined) =>
      value === undefined ? '–' : value.toFixed(1)
    lines.push(
      '',
      'Timeline: median ms after the click, baseline → candidate:',
      '',
      table(
        ['step', 'state', ...fields.map((field) => short[field]!)],
        result.timeline.map((row) => [
          row.step,
          row.state,
          ...fields.map(
            (field) =>
              `${cell(row.baseline[field])} → ${cell(row.candidate[field])}`,
          ),
        ]),
      ),
    )
  }

  const notes: Array<string> = []
  const { baseline, candidate } = result.frameIntervals
  if (Math.abs(baseline - candidate) >= 0.5) {
    notes.push(
      `- The arms ran at different frame intervals (${baseline.toFixed(1)} vs ${candidate.toFixed(1)} ms), so frame-quantized metrics (paint, softNav, frame, loader-after-frame commits) differ by that alone`,
    )
  }
  const hot = result.replicaBusy
    .map((busy, replica) => ({ busy, replica }))
    .filter(({ busy }) => busy > HOT_REPLICA)
  if (hot.length) {
    notes.push(
      `- ${hot.length} replica(s) ran while the CPUs were more than ${Math.round(HOT_REPLICA * 100)}% busy (${hot.map(({ busy, replica }) => `#${replica + 1}: ${Math.round(busy * 100)}%`).join(', ')}); treat their contribution with care`,
    )
  }
  for (const variant of ['baseline', 'candidate'] as const) {
    const issues = [...new Set(result.issues[variant])]
    if (issues.length) {
      notes.push(
        `- ${variant} fetch invariant violations (reported only): ${issues.slice(0, 5).join('; ')}${issues.length > 5 ? ' …' : ''}`,
      )
    }
  }
  if (result.outliers) {
    notes.push(
      `- ${result.outliers} warm clicks painted after more than 500 ms`,
    )
  }
  if (result.regressions.length) {
    notes.push(...result.regressions.map((entry) => `- REGRESSION: ${entry}`))
  }
  if (notes.length) {
    lines.push('', ...notes)
  }
  return lines.join('\n')
}
