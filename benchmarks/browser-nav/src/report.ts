import { isRate } from './analyze.ts'
import type { CellResult, MetricName, Row } from './analyze.ts'
import type { CacheState } from './protocol.ts'
import type { Comparison } from './stats.ts'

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
  const coverage = row.coverage
    ? ` (${Math.round(row.coverage.baseline * 100)}%/${Math.round(row.coverage.candidate * 100)}% of clicks)`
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
    `${options.replicas} replicas (ABBA) × ${result.net === 'none' ? `${options.laps} warm laps` : 'cold lap only'} · frame interval ${result.frameInterval.toFixed(1)} ms · \`*\` = gates --fail-on-regression (${result.net === 'none' ? 'per step' : 'aggregate'})`,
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
        label(row, isPrimary(row)),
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
  if (steps.length > 1) {
    const metrics: Array<MetricName> = ['paint', 'commit', 'loaderAfterFrame']
    const stepRows: Array<Array<string>> = []
    for (const step of steps) {
      for (const metric of metrics) {
        const cells = result.states.map((state) => {
          const row = result.perStep.find(
            (entry) =>
              entry.step === step &&
              entry.metric === metric &&
              entry.state === state,
          )
          return row
            ? `${value(metric, row.comparison.candidate)} ${delta(metric, row.comparison)} ${verdict(row.comparison)}`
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

  const notes: Array<string> = []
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
