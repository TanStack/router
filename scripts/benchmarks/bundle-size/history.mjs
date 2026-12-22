#!/usr/bin/env node

import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { historyEntries, parseMaybeDataJs } from './history-data.mjs'
import { compareMetrics, formatComparison, metricKeys } from './metrics.mjs'

const HISTORY_PATH = 'benchmarks/bundle-size/data.js'

const { values } = parseArgs({
  allowPositionals: false,
  options: {
    history: { type: 'string' },
    id: { type: 'string' },
    'top-deltas': { type: 'string', default: '20' },
    json: { type: 'boolean' },
  },
})

function readHistoryFromGit() {
  for (const ref of ['origin/gh-pages', 'gh-pages']) {
    try {
      return execFileSync('git', ['show', `${ref}:${HISTORY_PATH}`], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      })
    } catch {}
  }

  throw new Error(
    `Could not read ${HISTORY_PATH} from origin/gh-pages or gh-pages. Run: git fetch origin gh-pages`,
  )
}

const raw = values.history
  ? fs.readFileSync(values.history, 'utf8')
  : readHistoryFromGit()
const entries = historyEntries(parseMaybeDataJs(raw))
const previous = new Map()
const deltas = []

for (const entry of entries) {
  for (const metric of entry.metrics.values()) {
    if (values.id && metric.id !== values.id) {
      continue
    }

    const prior = previous.get(metric.id)
    if (
      prior &&
      metricKeys.some(
        (key) =>
          Number.isFinite(prior[key]) &&
          Number.isFinite(metric[key]) &&
          prior[key] !== metric[key],
      )
    ) {
      deltas.push({
        ...compareMetrics(metric.id, prior, metric),
        value: metric.gzipBytes,
        sha: entry.commit?.id,
        message: String(entry.commit?.message || '').split('\n')[0],
        timestamp: entry.commit?.timestamp,
      })
    }

    previous.set(metric.id, metric)
  }
}

const rank = [
  'initialRawDelta',
  'rawDelta',
  'initialBrotliDelta',
  'brotliDelta',
  'initialDelta',
  'delta',
]
deltas.sort((a, b) => {
  for (const key of rank) {
    const difference = Math.abs(b[key] ?? 0) - Math.abs(a[key] ?? 0)
    if (difference) {
      return difference
    }
  }
  return 0
})
const rows = deltas.slice(0, Number.parseInt(values['top-deltas'], 10))

if (values.json) {
  process.stdout.write(JSON.stringify(rows, null, 2) + '\n')
} else {
  for (const row of rows) {
    process.stdout.write(
      `${formatComparison(row)} => ${row.value ?? 'n/a'} ${row.sha?.slice(0, 12) ?? 'unknown'} ${row.message}\n`,
    )
  }
}
