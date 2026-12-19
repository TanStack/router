#!/usr/bin/env node

import fs from 'node:fs'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { parseArgs as parseNodeArgs } from 'node:util'
import {
  findCommit,
  historyEntries,
  parseMaybeDataJs,
} from './history-data.mjs'
import { metricKeys } from './metrics.mjs'

const DEFAULT_MARKER = '<!-- bundle-size-benchmark -->'
const INT_FORMAT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
})
const FIXED_1_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function parseArgs(argv) {
  const { values } = parseNodeArgs({
    args: argv,
    allowPositionals: false,
    strict: true,
    options: {
      current: { type: 'string' },
      baseline: { type: 'string' },
      history: { type: 'string' },
      output: { type: 'string' },
      'dashboard-url': { type: 'string' },
      'base-sha': { type: 'string' },
      'head-sha': { type: 'string' },
      marker: { type: 'string' },
      'trend-points': { type: 'string' },
    },
  })

  const args = {
    current: values.current,
    baseline: values.baseline,
    history: values.history,
    output: values.output,
    dashboardUrl: values['dashboard-url'],
    baseSha: values['base-sha'],
    headSha: values['head-sha'],
    marker: values.marker ?? DEFAULT_MARKER,
    trendPoints: values['trend-points']
      ? Number.parseInt(values['trend-points'], 10)
      : 12,
  }

  if (!Number.isFinite(args.trendPoints) || args.trendPoints < 2) {
    throw new Error(`Invalid trend points: ${values['trend-points']}`)
  }

  if (!args.current) {
    throw new Error('Missing required argument: --current')
  }

  if (!args.output) {
    throw new Error('Missing required argument: --output')
  }

  return args
}

function readJsonMaybeData(filePath) {
  return parseMaybeDataJs(fs.readFileSync(filePath, 'utf8'))
}

function readOptionalJsonMaybeData(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return undefined
  }

  const raw = fs.readFileSync(filePath, 'utf8')
  if (!raw.trim()) {
    return undefined
  }

  return parseMaybeDataJs(raw)
}

function formatBytes(bytes, opts = {}) {
  const signed = opts.signed === true

  if (!Number.isFinite(bytes)) {
    return 'n/a'
  }

  const sign = signed && bytes !== 0 ? (bytes > 0 ? '+' : '-') : ''
  const absBytes = Math.abs(bytes)

  let value
  if (absBytes < 1024) {
    value = `${INT_FORMAT.format(absBytes)}&nbsp;B`
  } else {
    const kib = absBytes / 1024
    if (kib < 1024) {
      value = `${FIXED_1_FORMAT.format(kib)}&nbsp;KiB`
    } else {
      const mib = kib / 1024
      value = `${FIXED_1_FORMAT.format(mib)}&nbsp;MiB`
    }
  }

  return `${sign}${value}`
}

function formatDelta(current, baseline) {
  if (!Number.isFinite(current) || !Number.isFinite(baseline)) {
    return 'n/a'
  }

  const delta = current - baseline
  return formatBytes(delta, { signed: true })
}

function formatMetricCell(current, baseline) {
  return Number.isFinite(current)
    ? `${formatBytes(current)} (${formatDelta(current, baseline)})`
    : 'n/a'
}

function sparkline(values) {
  const blocks = '▁▂▃▄▅▆▇█'
  const min = Math.min(...values)
  const max = Math.max(...values)

  if (max === min) {
    return '▅'.repeat(values.length)
  }

  return values
    .map((value) => {
      const normalized = (value - min) / (max - min)
      const idx = Math.min(
        blocks.length - 1,
        Math.max(0, Math.round(normalized * (blocks.length - 1))),
      )
      return blocks[idx]
    })
    .join('')
}

function rawTrend(entries, metric, key, points) {
  if (!Number.isFinite(metric[key])) {
    return 'n/a'
  }
  const values = entries
    .map((entry) => entry.metrics.get(metric.id)?.[key])
    .filter(Number.isFinite)
    .slice(1 - points)
  return values.length ? `\`${sparkline([...values, metric[key]])}\`` : 'n/a'
}

function metricsById(result) {
  return new Map((result.metrics || []).map((metric) => [metric.id, metric]))
}

function resolveBaseline(history, baseline, baseSha) {
  const requested = baseline?.sha ?? baseSha
  const snapshots = historyEntries(history, requested)
  const ids = new Set(snapshots.map((entry) => entry.commit.id).filter(Boolean))
  const sha = findCommit(ids, requested)
  const match = sha && snapshots.find((entry) => entry.commit.id === sha)
  const entry = match || (baseline || baseSha ? undefined : snapshots.at(-1))
  const metrics = baseline
    ? metricsById(baseline)
    : (entry?.metrics ?? new Map())
  // Tied commit timestamps don't establish which commit came first.
  const trend = entry
    ? snapshots.filter((point) => point.date < entry.date)
    : []
  if (entry || baseline) {
    trend.push({ metrics })
  }
  return {
    source: baseline
      ? `${baseline.source === 'history' ? 'history' : 'current'}:${formatShortSha(baseline.sha)}`
      : entry
        ? `history:${formatShortSha(entry.commit.id)}`
        : 'none',
    metrics,
    trend,
  }
}

function formatShortSha(value) {
  if (!value || typeof value !== 'string') {
    return 'unknown'
  }

  return value.slice(0, 12)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const currentPath = path.resolve(args.current)
  const outputPath = path.resolve(args.output)
  const baselinePath = args.baseline ? path.resolve(args.baseline) : undefined
  const historyPath = args.history ? path.resolve(args.history) : undefined

  const current = readJsonMaybeData(currentPath)
  const history = readOptionalJsonMaybeData(historyPath)
  const baselineCurrent = baselinePath && readJsonMaybeData(baselinePath)

  const baseline = resolveBaseline(history, baselineCurrent, args.baseSha)
  const metrics = metricsById(current)
  if (
    !current.status?.scenarioFilter &&
    current.generatedBy !== 'benchmark:bundle-size:probe'
  ) {
    for (const id of baseline.metrics.keys()) {
      if (!metrics.has(id)) {
        metrics.set(id, { id })
      }
    }
  }
  const rows = []

  for (const metric of metrics.values()) {
    const baselineMetric = baseline.metrics.get(metric.id)
    const comparable = metricKeys.every(
      (key) =>
        Number.isFinite(baselineMetric?.[key]) && Number.isFinite(metric[key]),
    )

    if (
      comparable &&
      metricKeys.every((key) => metric[key] === baselineMetric[key])
    ) {
      continue
    }

    rows.push({ metric, baselineMetric, comparable })
  }

  const lines = []
  lines.push(args.marker)
  lines.push('## Bundle Size Benchmarks')
  lines.push('')
  if (args.headSha) {
    lines.push(`- PR head: \`${formatShortSha(args.headSha)}\``)
    lines.push(
      `- Comparison: ${args.headSha === current.sha ? 'parent → head' : 'main → merge'}`,
    )
  }
  lines.push(`- Commit: \`${formatShortSha(current.sha)}\``)
  lines.push(
    `- Measured at: \`${current.measuredAt || current.generatedAt || 'unknown'}\``,
  )
  lines.push(`- Baseline source: \`${baseline.source}\``)
  if (args.dashboardUrl) {
    lines.push(`- Dashboard: [bundle-size history](${args.dashboardUrl})`)
  }
  lines.push('')

  if (metrics.size > 0 && rows.length === 0) {
    lines.push(
      'This pull request does not affect bundle size in any measured scenario.',
    )
  } else if (metrics.size === 0) {
    lines.push('No bundle-size scenarios were measured.')
  } else {
    lines.push(
      rows.some((row) => !row.comparable)
        ? 'These scenarios changed or lack baseline data or current measurements:'
        : 'The following scenarios have bundle-size changes compared with the baseline:',
    )
    lines.push('')
    lines.push('| Scenario | Graph | Raw JS | Brotli | gzip | Raw trend |')
    lines.push('| --- | --- | ---: | ---: | ---: | --- |')

    for (const { metric, baselineMetric } of rows) {
      const cell = (key) => formatMetricCell(metric[key], baselineMetric?.[key])
      lines.push(
        `| \`${metric.id}\` | Initial | ${cell('initialRawBytes')} | ${cell('initialBrotliBytes')} | ${cell('initialGzipBytes')} | ${rawTrend(baseline.trend, metric, 'initialRawBytes', args.trendPoints)} |`,
        `| | Total | ${cell('rawBytes')} | ${cell('brotliBytes')} | ${cell('gzipBytes')} | ${rawTrend(baseline.trend, metric, 'rawBytes', args.trendPoints)} |`,
      )
    }

    lines.push('')
    lines.push(
      '_Raw JS is minified code before compression. Initial covers the entry and its static imports; total includes lazy chunks. Parentheses show changes from baseline. Trends show available raw sizes ending with this PR. Brotli and gzip estimate transfer for these fixtures._',
    )
  }

  const markdown = lines.join('\n') + '\n'
  await fsp.mkdir(path.dirname(outputPath), { recursive: true })
  await fsp.writeFile(outputPath, markdown, 'utf8')

  process.stdout.write(`Wrote PR benchmark report: ${outputPath}\n`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
