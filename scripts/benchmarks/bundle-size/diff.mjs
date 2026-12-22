#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { compareMetrics, formatComparison } from './metrics.mjs'

const { values } = parseArgs({
  allowPositionals: false,
  options: {
    baseline: { type: 'string' },
    current: {
      type: 'string',
      default: 'benchmarks/bundle-size/results/current.json',
    },
    id: { type: 'string' },
    'current-only': { type: 'boolean' },
    json: { type: 'boolean' },
  },
})

if (!values.baseline) {
  throw new Error('Missing required argument: --baseline')
}

function readCurrent(filePath) {
  return JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'))
}

function byId(current) {
  return new Map((current.metrics || []).map((metric) => [metric.id, metric]))
}

const baselineById = byId(readCurrent(values.baseline))
const currentById = byId(readCurrent(values.current))
const ids = values.id
  ? [values.id]
  : values['current-only']
    ? [...currentById.keys()].sort()
    : [...new Set([...baselineById.keys(), ...currentById.keys()])].sort()

const rows = ids.map((id) =>
  compareMetrics(id, baselineById.get(id), currentById.get(id)),
)

if (values.json) {
  process.stdout.write(JSON.stringify(rows, null, 2) + '\n')
} else {
  for (const row of rows) {
    process.stdout.write(`${formatComparison(row)}\n`)
  }
}
